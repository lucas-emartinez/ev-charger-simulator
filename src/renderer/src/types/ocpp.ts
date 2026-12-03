// ---------------------------------------------------------------------------
// OCPP-J Protocol Core Types
// ---------------------------------------------------------------------------
// Covers OCPP-J framing (CALL / CALL_RESULT / CALL_ERROR), version
// identifiers, subprotocol negotiation values, pending-request tracking,
// and the standard OCPP error code set.
// ---------------------------------------------------------------------------

/** Supported OCPP protocol versions */
export type OcppVersion = '1.6' | '2.0.1' | '2.1'

/** WebSocket subprotocol strings used during connection negotiation */
export type OcppSubprotocol = 'ocpp1.6' | 'ocpp2.0.1' | 'ocpp2.1'

// -- OCPP-J message type IDs ------------------------------------------------

export const CALL = 2 as const
export const CALL_RESULT = 3 as const
export const CALL_ERROR = 4 as const

// -- OCPP-J message tuple shapes --------------------------------------------

/** [2, messageId, action, payload] */
export type OcppCall = [typeof CALL, string, string, Record<string, unknown>]

/** [3, messageId, payload] */
export type OcppCallResult = [typeof CALL_RESULT, string, Record<string, unknown>]

/** [4, messageId, errorCode, errorDescription, errorDetails] */
export type OcppCallError = [
  typeof CALL_ERROR,
  string,
  string,
  string,
  Record<string, unknown>,
]

export type OcppMessage = OcppCall | OcppCallResult | OcppCallError

// -- Error codes defined by OCPP-J ------------------------------------------

export type OcppErrorCode =
  | 'NotImplemented'
  | 'NotSupported'
  | 'InternalError'
  | 'ProtocolError'
  | 'SecurityError'
  | 'FormationViolation'
  | 'PropertyConstraintViolation'
  | 'OccurenceConstraintViolation'
  | 'TypeConstraintViolation'
  | 'GenericError'

// -- Pending request tracker ------------------------------------------------

export interface PendingRequest {
  messageId: string
  action: string
  sentAt: number
  resolve: (payload: Record<string, unknown>) => void
  reject: (error: { code: string; description: string }) => void
  timeout: ReturnType<typeof setTimeout>
}

// -- Version <-> Subprotocol mapping ----------------------------------------

export const VERSION_SUBPROTOCOL: Record<OcppVersion, OcppSubprotocol> = {
  '1.6': 'ocpp1.6',
  '2.0.1': 'ocpp2.0.1',
  '2.1': 'ocpp2.1',
}
