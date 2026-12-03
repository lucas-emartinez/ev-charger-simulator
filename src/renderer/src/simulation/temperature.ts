// ---------------------------------------------------------------------------
// Temperature Simulation Model
// ---------------------------------------------------------------------------
// Simulates the thermal behavior of a charging connector/EVSE. Temperature
// rises proportionally to power output and cools toward ambient when idle.
// A small random noise component adds realism.
// ---------------------------------------------------------------------------

/** Ambient temperature the connector cools toward (Celsius) */
const AMBIENT_TEMPERATURE = 25

/** Maximum allowed temperature (Celsius) */
const MAX_TEMPERATURE = 75

/** How fast the connector heats up (degrees per second per kW-fraction) */
const HEATING_RATE = 0.15

/** How fast the connector cools toward ambient (fraction per second) */
const COOLING_RATE = 0.02

/** Random noise amplitude (peak-to-peak, degrees Celsius) */
const NOISE_AMPLITUDE = 0.3

/**
 * Advance the temperature simulation by `deltaSeconds`.
 *
 * When power is being delivered, temperature rises proportionally to the
 * power fraction (powerKw / maxPowerKw). When idle, temperature decays
 * exponentially toward ambient.
 *
 * @param currentTemp   Current temperature in Celsius
 * @param powerKw       Current power output in kW
 * @param maxPowerKw    Maximum power capacity in kW (used for normalization)
 * @param deltaSeconds  Time step in seconds
 * @returns             Updated temperature in Celsius
 */
export function simulateTemperature(
  currentTemp: number,
  powerKw: number,
  maxPowerKw: number,
  deltaSeconds: number
): number {
  const powerFraction = maxPowerKw > 0 ? powerKw / maxPowerKw : 0

  // Heating: proportional to power fraction
  const heating = HEATING_RATE * powerFraction * deltaSeconds

  // Cooling: exponential decay toward ambient
  const tempDelta = currentTemp - AMBIENT_TEMPERATURE
  const cooling = COOLING_RATE * tempDelta * deltaSeconds

  // Net temperature change
  let newTemp = currentTemp + heating - cooling

  // Small random noise for realism
  const noise = (Math.random() - 0.5) * NOISE_AMPLITUDE
  newTemp += noise

  // Clamp to valid range
  return Math.max(AMBIENT_TEMPERATURE - 5, Math.min(MAX_TEMPERATURE, newTemp))
}
