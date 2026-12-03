// ---------------------------------------------------------------------------
// Charging Power Curve Simulation
// ---------------------------------------------------------------------------
// Realistic power delivery models for DC fast charging and AC charging.
// The DC curve implements a 5-phase SOC-dependent taper derived from real
// charger behavior, with thermal throttling and small noise injection.
// ---------------------------------------------------------------------------

// -- Noise and thermal constants --------------------------------------------

/** Peak-to-peak noise as a fraction of computed power (3%) */
const NOISE_AMPLITUDE = 0.03
/** Temperature threshold at which thermal throttling kicks in (Celsius) */
const THERMAL_THROTTLE_THRESHOLD = 45
/** Maximum temperature before power is hard-capped at 50% (Celsius) */
const THERMAL_THROTTLE_MAX = 65

// -- DC charging curve phases -----------------------------------------------
//
// Phase 1 (0-5%):   Preconditioning   - battery warming up,      30-50% power
// Phase 2 (5-20%):  Ramp-up           - increasing to max power, 50-100% power
// Phase 3 (20-50%): Bulk charging     - near max power,          95-100% power
// Phase 4 (50-80%): Mid-taper         - gradual reduction,       70-95% power
// Phase 5 (80-100%): Final taper      - significant reduction,   20-70% power
// ---------------------------------------------------------------------------

/**
 * Calculate the SOC-based power factor for DC fast charging.
 * Returns a value between 0 and 1 representing the fraction of max power.
 */
function dcSocFactor(soc: number): number {
  if (soc < 5) {
    // Phase 1: Preconditioning
    return 0.3 + (soc / 5) * 0.2
  }
  if (soc < 20) {
    // Phase 2: Ramp-up
    return 0.5 + ((soc - 5) / 15) * 0.5
  }
  if (soc < 50) {
    // Phase 3: Bulk charging
    return 1.0 - ((soc - 20) / 30) * 0.05
  }
  if (soc < 80) {
    // Phase 4: Mid-taper
    return 0.95 - ((soc - 50) / 30) * 0.25
  }
  // Phase 5: Final taper
  return 0.7 - ((soc - 80) / 20) * 0.5
}

/**
 * Calculate thermal throttling factor.
 * Returns 1.0 when temperature is below threshold, linearly decreasing
 * to 0.5 at THERMAL_THROTTLE_MAX.
 */
function thermalFactor(temperature: number): number {
  if (temperature <= THERMAL_THROTTLE_THRESHOLD) {
    return 1.0
  }
  if (temperature >= THERMAL_THROTTLE_MAX) {
    return 0.5
  }
  const range = THERMAL_THROTTLE_MAX - THERMAL_THROTTLE_THRESHOLD
  const overshoot = temperature - THERMAL_THROTTLE_THRESHOLD
  return 1.0 - (overshoot / range) * 0.5
}

/**
 * Apply +/- noise to a power value.
 * Returns the noisy value, always clamped to [0, maxPowerKw].
 */
function applyNoise(powerKw: number, maxPowerKw: number): number {
  const noise = 1.0 - NOISE_AMPLITUDE + Math.random() * NOISE_AMPLITUDE * 2
  return Math.max(0, Math.min(maxPowerKw, powerKw * noise))
}

// -- Public API -------------------------------------------------------------

/**
 * Calculate instantaneous DC charging power based on SOC, max power,
 * and temperature.
 *
 * @param soc          Current state of charge (0-100)
 * @param maxPowerKw   Maximum power the charger can deliver (kW)
 * @param temperature  Current connector/battery temperature (Celsius)
 * @returns            Power in kW
 */
export function dcChargingPower(
  soc: number,
  maxPowerKw: number,
  temperature: number
): number {
  const clampedSoc = Math.max(0, Math.min(100, soc))
  const socPower = maxPowerKw * dcSocFactor(clampedSoc)
  const throttled = socPower * thermalFactor(temperature)
  return applyNoise(throttled, maxPowerKw)
}

/**
 * Calculate instantaneous AC charging power.
 * AC charging is constant power until SOC reaches ~95%, then tapers
 * to roughly 30% of max power for battery balancing.
 *
 * @param soc          Current state of charge (0-100)
 * @param maxPowerKw   Maximum power the charger can deliver (kW)
 * @param temperature  Current connector temperature (Celsius)
 * @returns            Power in kW
 */
export function acChargingPower(
  soc: number,
  maxPowerKw: number,
  temperature: number
): number {
  const clampedSoc = Math.max(0, Math.min(100, soc))

  let factor: number
  if (clampedSoc < 95) {
    // Constant power delivery (AC does not taper until very late)
    factor = 1.0
  } else {
    // Final balancing phase: 100% -> 30% over last 5%
    factor = 1.0 - ((clampedSoc - 95) / 5) * 0.7
  }

  const throttled = maxPowerKw * factor * thermalFactor(temperature)
  return applyNoise(throttled, maxPowerKw)
}

/**
 * Convenience function that dispatches to the correct curve based on
 * whether the connector is AC or DC.
 *
 * @param isAC         Whether this is an AC connector
 * @param soc          Current state of charge (0-100)
 * @param maxPowerKw   Maximum power the charger can deliver (kW)
 * @param temperature  Current temperature (Celsius)
 * @returns            Power in kW
 */
export function chargingPower(
  isAC: boolean,
  soc: number,
  maxPowerKw: number,
  temperature: number
): number {
  return isAC
    ? acChargingPower(soc, maxPowerKw, temperature)
    : dcChargingPower(soc, maxPowerKw, temperature)
}

/**
 * Get the human-readable name of the current DC charging phase.
 */
export function getDcPhase(soc: number): string {
  if (soc < 5) return 'Preconditioning'
  if (soc < 20) return 'Ramp-up'
  if (soc < 50) return 'Bulk'
  if (soc < 80) return 'Mid-taper'
  return 'Final taper'
}
