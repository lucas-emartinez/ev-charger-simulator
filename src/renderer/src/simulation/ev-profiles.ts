// ---------------------------------------------------------------------------
// EV Battery Profiles
// ---------------------------------------------------------------------------
// Predefined electric vehicle battery configurations for realistic
// simulation. Each profile defines the battery capacity, maximum charge
// power acceptance, and nominal voltage of a real-world EV model.
// ---------------------------------------------------------------------------

export interface EvProfile {
  /** Display name (vehicle model) */
  name: string
  /** Total usable battery capacity in kWh */
  batteryCapacityKwh: number
  /** Maximum DC charging power the EV can accept in kW */
  maxChargePowerKw: number
  /** Nominal battery pack voltage in V */
  nominalVoltage: number
}

export const EV_PROFILES: EvProfile[] = [
  {
    name: 'Tesla Model 3 LR',
    batteryCapacityKwh: 75,
    maxChargePowerKw: 250,
    nominalVoltage: 400,
  },
  {
    name: 'Tesla Model Y',
    batteryCapacityKwh: 75,
    maxChargePowerKw: 250,
    nominalVoltage: 400,
  },
  {
    name: 'Nissan Leaf (40kWh)',
    batteryCapacityKwh: 40,
    maxChargePowerKw: 50,
    nominalVoltage: 360,
  },
  {
    name: 'Nissan Leaf (62kWh)',
    batteryCapacityKwh: 62,
    maxChargePowerKw: 100,
    nominalVoltage: 360,
  },
  {
    name: 'BMW i4',
    batteryCapacityKwh: 83.9,
    maxChargePowerKw: 200,
    nominalVoltage: 400,
  },
  {
    name: 'Hyundai Ioniq 5',
    batteryCapacityKwh: 77.4,
    maxChargePowerKw: 350,
    nominalVoltage: 800,
  },
  {
    name: 'VW ID.4',
    batteryCapacityKwh: 77,
    maxChargePowerKw: 135,
    nominalVoltage: 400,
  },
  {
    name: 'Porsche Taycan',
    batteryCapacityKwh: 93.4,
    maxChargePowerKw: 270,
    nominalVoltage: 800,
  },
  {
    name: 'Chevrolet Bolt EV',
    batteryCapacityKwh: 65,
    maxChargePowerKw: 55,
    nominalVoltage: 350,
  },
  {
    name: 'Ford Mustang Mach-E',
    batteryCapacityKwh: 91,
    maxChargePowerKw: 150,
    nominalVoltage: 400,
  },
  {
    name: 'Generic AC (7kW)',
    batteryCapacityKwh: 50,
    maxChargePowerKw: 7,
    nominalVoltage: 230,
  },
  {
    name: 'Generic AC (22kW)',
    batteryCapacityKwh: 50,
    maxChargePowerKw: 22,
    nominalVoltage: 400,
  },
]
