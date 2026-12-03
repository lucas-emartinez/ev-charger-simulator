// ---------------------------------------------------------------------------
// OCPP-J Message Framing Utilities
// ---------------------------------------------------------------------------
// Low-level functions for building and parsing the JSON-array wire format
// defined by the OCPP-J specification.  Version-agnostic.
// ---------------------------------------------------------------------------

import { CALL, CALL_RESULT, CALL_ERROR } from '@/types/ocpp'
import type { OcppCall, OcppCallResult, OcppCallError } from '@/types/ocpp'

/**
 * Generate a unique message ID using the browser crypto API.
 */
export function generateMessageId(): string {
  return crypto.randomUUID()
}

/**
 * Build a CALL message (request from charger to CSMS).
 *
 * @returns The raw JSON string and the generated messageId so the caller
 *          can track the pending request.
 */
export function buildCall(
  action: string,
  payload: Record<string, unknown>,
): { raw: string; messageId: string } {
  const messageId = generateMessageId()
  const message: OcppCall = [CALL, messageId, action, payload]
  return { raw: JSON.stringify(message), messageId }
}

/**
 * Build a CALL_RESULT message (response to a CSMS request).
 */
export function buildCallResult(
  messageId: string,
  payload: Record<string, unknown>,
): string {
  const message: OcppCallResult = [CALL_RESULT, messageId, payload]
  return JSON.stringify(message)
}

/**
 * Build a CALL_ERROR message.
 */
export function buildCallError(
  messageId: string,
  errorCode: string,
  errorDescription: string,
  errorDetails?: Record<string, unknown>,
): string {
  const message: OcppCallError = [
    CALL_ERROR,
    messageId,
    errorCode,
    errorDescription,
    errorDetails ?? {},
  ]
  return JSON.stringify(message)
}

/**
 * Parse a raw OCPP-J message string into its structural components.
 *
 * @throws {SyntaxError} When `raw` is not valid JSON.
 */
export function parseMessage(raw: string): {
  type: number
  messageId: string
  data: unknown[]
} {
  const parsed = JSON.parse(raw) as unknown[]
  const type = parsed[0] as number
  const messageId = parsed[1] as string
  return { type, messageId, data: parsed }
}
