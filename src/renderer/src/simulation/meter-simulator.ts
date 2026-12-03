// ---------------------------------------------------------------------------
// Meter Value Simulator
// ---------------------------------------------------------------------------
// Drives a realistic charging session by combining the power curve,
// temperature model, and energy accumulation into a single tick-based
// simulation engine. Each EVSE with an active session gets its own
// MeterSimulator instance.
// ---------------------------------------------------------------------------

import type { EvseMetrics } from '@/types/evse'
import { chargingPower } from './power-curve'
import { simulateTemperature } from './temperature'
import { deliverablePowerKw } from './power-limit'

// -- DC voltage simulation --------------------------------------------------

/** DC bus voltage range during charging (V) */
const DC_VOLTAGE_MIN = 300
const DC_VOLTAGE_MAX = 500

/** AC grid voltage per phase, line to neutral (V) */
const AC_VOLTAGE_NOMINAL = 230

/** Grid frequency (Hz) */
const GRID_FREQUENCY = 50

// -- Class ------------------------------------------------------------------

export interface MeterSimulatorConfig {
  /** Rated power of the connector (never exceeded) */
  ratedPowerKw: number
  /** Maximum power the EV accepts; null/undefined = no EV-side limit */
  evMaxPowerKw?: number | null
  batteryCapacityKwh: number
  isAC: boolean
  /** AC phases the connector uses (1 or 3); ignored for DC. Default 1. */
  phases?: number
  initialSoc?: number
  nominalVoltage?: number
  /** Active charging profile limit in kW, read on every tick; null = none */
  profileLimitKw?: () => number | null
}

export class MeterSimulator {
  /** min(rated, EV limit): the most the power curve may ask for */
  private maxPowerKw: number
  private ratedPowerKw: number
  private evMaxPowerKw: number | null
  private batteryCapacityKwh: number
  private isAC: boolean
  private phases: number
  private profileLimitKw: () => number | null

  // Internal state
  private soc: number
  private energyWh: number
  private temperature: number
  private voltage: number
  private nominalVoltage: number

  constructor(config: MeterSimulatorConfig) {
    this.ratedPowerKw = config.ratedPowerKw
    this.evMaxPowerKw = config.evMaxPowerKw ?? null
    this.maxPowerKw = deliverablePowerKw({ ratedKw: config.ratedPowerKw, evMaxKw: this.evMaxPowerKw })
    this.batteryCapacityKwh = config.batteryCapacityKwh
    this.isAC = config.isAC
    this.phases = config.phases === 3 ? 3 : 1
    this.profileLimitKw = config.profileLimitKw ?? (() => null)
    this.soc = config.initialSoc ?? Math.floor(Math.random() * 40) + 15 // 15-55%
    this.energyWh = 0
    this.temperature = 25
    this.nominalVoltage = config.nominalVoltage ?? (config.isAC ? AC_VOLTAGE_NOMINAL : 400)

    // AC reports the line-to-neutral voltage of each phase; DC the bus voltage
    this.voltage = config.isAC ? AC_VOLTAGE_NOMINAL : this.calculateDcVoltage(this.soc)
  }

  /**
   * DC voltage varies with SOC: lower SOC = lower voltage, higher SOC = higher voltage.
   * This simulates real battery pack voltage behavior.
   */
  private calculateDcVoltage(soc: number): number {
    const socFraction = soc / 100
    // Voltage rises roughly linearly with SOC within the battery's range
    const voltageRange = DC_VOLTAGE_MAX - DC_VOLTAGE_MIN
    const baseVoltage = DC_VOLTAGE_MIN + voltageRange * socFraction

    // Add small noise
    const noise = (Math.random() - 0.5) * 4
    return Math.max(DC_VOLTAGE_MIN, Math.min(DC_VOLTAGE_MAX, baseVoltage + noise))
  }

  /**
   * Advance the simulation by `deltaSeconds` and return updated metrics.
   *
   * Call this every tick interval (typically every 1-5 seconds) while
   * a charging session is active.
   */
  tick(deltaSeconds: number): EvseMetrics {
    // If fully charged, deliver zero power
    if (this.soc >= 100) {
      return this.buildMetrics(0)
    }

    // 1. Calculate power based on SOC and temperature (EV charging curve)
    const rawPowerKw = chargingPower(this.isAC, this.soc, this.maxPowerKw, this.temperature)

    // 2. Never deliver more than min(rated, charging profile limit, EV limit)
    const powerKw = Math.min(rawPowerKw, this.currentLimitKw())

    // 2. Accumulate energy (Wh)
    const energyAddedWh = (powerKw * 1000 * deltaSeconds) / 3600
    this.energyWh += energyAddedWh

    // 3. Update SOC based on energy added
    const batteryCapacityWh = this.batteryCapacityKwh * 1000
    const socIncrease = (energyAddedWh / batteryCapacityWh) * 100
    this.soc = Math.min(100, this.soc + socIncrease)

    // 4. Update voltage
    if (!this.isAC) {
      this.voltage = this.calculateDcVoltage(this.soc)
    }

    // 5. Update temperature
    this.temperature = simulateTemperature(
      this.temperature,
      powerKw,
      this.maxPowerKw,
      deltaSeconds
    )

    return this.buildMetrics(powerKw)
  }

  /** min(rated power, active charging profile limit, EV limit) right now */
  currentLimitKw(): number {
    return deliverablePowerKw({
      ratedKw: this.ratedPowerKw,
      profileLimitKw: this.profileLimitKw(),
      evMaxKw: this.evMaxPowerKw,
    })
  }

  /** Build the EvseMetrics snapshot */
  private buildMetrics(powerKw: number): EvseMetrics {
    // Current.Import without a phase is the current per phase: on AC the
    // power is shared by the phases, each at the line-to-neutral voltage.
    const conductors = this.isAC ? this.phases : 1
    const current = this.voltage > 0 ? (powerKw * 1000) / (this.voltage * conductors) : 0

    return {
      // Round down so rounding can never report more than the limit
      powerKw: Math.floor(powerKw * 100) / 100,
      energyWh: Math.round(this.energyWh),
      soc: Math.round(this.soc * 10) / 10,
      voltage: Math.round(this.voltage * 10) / 10,
      current: Math.round(current * 100) / 100,
      temperature: Math.round(this.temperature * 10) / 10,
      frequency: GRID_FREQUENCY,
    }
  }

  /** min(rated power, EV limit): the most this session could take without profiles */
  ceilingKw(): number {
    return this.maxPowerKw
  }

  /** Voltage last reported (DC bus voltage, or AC line-to-neutral) */
  getVoltage(): number {
    return this.voltage
  }

  /** Get the current SOC without advancing the simulation */
  getSoc(): number {
    return this.soc
  }

  /** Get cumulative energy delivered in Wh */
  getEnergyWh(): number {
    return this.energyWh
  }

  /** Check if charging is complete (SOC >= 100%) */
  isComplete(): boolean {
    return this.soc >= 100
  }

  /** Set SOC externally (e.g. when loading a saved session) */
  setSoc(soc: number): void {
    this.soc = Math.max(0, Math.min(100, soc))
  }

  /** Set cumulative energy externally */
  setEnergyWh(wh: number): void {
    this.energyWh = Math.max(0, wh)
  }
}
