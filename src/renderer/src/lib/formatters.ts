// ---------------------------------------------------------------------------
// Formatting Utilities
// ---------------------------------------------------------------------------
// Pure functions for displaying power, energy, duration, timestamps, and
// currency values in human-readable form throughout the simulator UI.
// ---------------------------------------------------------------------------

/**
 * Format a power value in kW.
 * Values below 1 kW are shown in Watts.
 *
 * @example formatPower(45.3)  // "45.3 kW"
 * @example formatPower(0.23)  // "230 W"
 */
export function formatPower(kw: number): string {
  if (kw < 1) {
    return `${Math.round(kw * 1000)} W`
  }
  return `${kw.toFixed(1)} kW`
}

/**
 * Format an energy value given in Wh.
 * Values >= 1000 Wh are shown in kWh.
 *
 * @example formatEnergy(12450) // "12.45 kWh"
 * @example formatEnergy(345)   // "345 Wh"
 */
export function formatEnergy(wh: number): string {
  if (wh < 1000) {
    return `${Math.round(wh)} Wh`
  }
  return `${(wh / 1000).toFixed(2)} kWh`
}

/**
 * Format a duration given in milliseconds to a human-readable string.
 *
 * @example formatDuration(5_025_000) // "1h 23m 45s"
 * @example formatDuration(312_000)   // "5m 12s"
 * @example formatDuration(45_000)    // "45s"
 */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`
  }
  return `${seconds}s`
}

/**
 * Format a Date (or the current time) as an ISO 8601 string.
 *
 * @example formatTimestamp()               // "2026-02-07T12:34:56.789Z"
 * @example formatTimestamp(new Date(0))    // "1970-01-01T00:00:00.000Z"
 */
export function formatTimestamp(date?: Date): string {
  return (date ?? new Date()).toISOString()
}

/**
 * Format a numeric amount as USD currency.
 *
 * @example formatCurrency(12.3)  // "$12.30"
 * @example formatCurrency(0)     // "$0.00"
 */
export function formatCurrency(amount: number): string {
  return `$${amount.toFixed(2)}`
}
