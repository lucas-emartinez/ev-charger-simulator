/**
 * OCPP WebSocket Authentication
 *
 * Handles Basic Auth encoding for OCPP connections.
 * OCPP 1.6J uses a special 40-char hex AuthorizationKey that maps to
 * 20 raw bytes per spec section 6.2.2.
 * OCPP 2.0.1/2.1 use standard UTF-8 password encoding.
 */

/**
 * Encode credentials into a Basic Authorization header value.
 *
 * @param username - The charger identity or username
 * @param password - Either a UTF-8 password or a 40-char hex AuthorizationKey
 * @param isAuthKeyHex - When true, treats password as OCPP 1.6J hex key (40 hex chars -> 20 raw bytes)
 * @returns Full header value: "Basic <base64>"
 */
export function encodeBasicAuth(
  username: string,
  password: string,
  isAuthKeyHex: boolean = false
): string {
  let credentials: string

  if (isAuthKeyHex && /^[0-9A-Fa-f]{40}$/.test(password)) {
    // OCPP 1.6J AuthorizationKey: 40 hex chars -> 20 raw bytes
    // Per spec section 6.2.2: Authorization: Basic base64(username:raw_20_bytes)
    const usernameBuffer = Buffer.from(username)
    const colonBuffer = Buffer.from(':')
    const passwordBuffer = Buffer.from(password, 'hex') // 40 hex -> 20 bytes
    credentials = Buffer.concat([usernameBuffer, colonBuffer, passwordBuffer]).toString('base64')
  } else {
    // Standard UTF-8 password (OCPP 2.0.1/2.1 or legacy plain-text)
    credentials = Buffer.from(`${username}:${password}`).toString('base64')
  }

  return `Basic ${credentials}`
}
