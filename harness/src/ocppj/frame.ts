/**
 * OCPP-J RPC framing (OCPP 2.0.1 Part 4, chapter 4). Pure, no I/O.
 */

export const CALL = 2
export const CALLRESULT = 3
export const CALLERROR = 4

/** RPC error codes of OCPP-J 2.0.1 (Part 4, table "RPC Framework Error Codes"). */
export type RpcErrorCode =
  | 'FormatViolation'
  | 'GenericError'
  | 'InternalError'
  | 'MessageTypeNotSupported'
  | 'NotImplemented'
  | 'NotSupported'
  | 'OccurrenceConstraintViolation'
  | 'PropertyConstraintViolation'
  | 'ProtocolError'
  | 'RpcFrameworkError'
  | 'SecurityError'
  | 'TypeConstraintViolation'

export const RPC_ERROR_CODES: readonly RpcErrorCode[] = [
  'FormatViolation',
  'GenericError',
  'InternalError',
  'MessageTypeNotSupported',
  'NotImplemented',
  'NotSupported',
  'OccurrenceConstraintViolation',
  'PropertyConstraintViolation',
  'ProtocolError',
  'RpcFrameworkError',
  'SecurityError',
  'TypeConstraintViolation',
]

export interface CallFrame {
  type: typeof CALL
  id: string
  action: string
  payload: Record<string, unknown>
}
export interface CallResultFrame {
  type: typeof CALLRESULT
  id: string
  payload: Record<string, unknown>
}
export interface CallErrorFrame {
  type: typeof CALLERROR
  id: string
  errorCode: string
  errorDescription: string
  errorDetails: Record<string, unknown>
}
export type Frame = CallFrame | CallResultFrame | CallErrorFrame

export class FrameError extends Error {
  /** Unique id of the offending message when it could be recovered, else "-1" (Part 4 §4.2.3). */
  readonly messageId: string
  readonly code: RpcErrorCode
  constructor(code: RpcErrorCode, message: string, messageId = '-1') {
    super(message)
    this.name = 'FrameError'
    this.code = code
    this.messageId = messageId
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseFrame(raw: string): Frame {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new FrameError('RpcFrameworkError', 'Message is not valid JSON')
  }
  if (!Array.isArray(parsed)) throw new FrameError('RpcFrameworkError', 'Message is not a JSON array')
  const [type, id] = parsed as unknown[]
  const messageId = typeof id === 'string' ? id : '-1'
  if (typeof id !== 'string' || id.length === 0 || id.length > 36) {
    throw new FrameError('RpcFrameworkError', 'MessageId must be a string of 1 to 36 characters', messageId)
  }
  if (type === CALL) {
    if (parsed.length !== 4) throw new FrameError('RpcFrameworkError', 'CALL must have 4 elements', messageId)
    const [, , action, payload] = parsed as unknown[]
    if (typeof action !== 'string' || action.length === 0) {
      throw new FrameError('RpcFrameworkError', 'CALL action must be a string', messageId)
    }
    if (!isObject(payload)) throw new FrameError('RpcFrameworkError', 'CALL payload must be a JSON object', messageId)
    return { type: CALL, id, action, payload }
  }
  if (type === CALLRESULT) {
    if (parsed.length !== 3) throw new FrameError('RpcFrameworkError', 'CALLRESULT must have 3 elements', messageId)
    const payload = (parsed as unknown[])[2]
    if (!isObject(payload)) throw new FrameError('RpcFrameworkError', 'CALLRESULT payload must be a JSON object', messageId)
    return { type: CALLRESULT, id, payload }
  }
  if (type === CALLERROR) {
    if (parsed.length !== 5) throw new FrameError('RpcFrameworkError', 'CALLERROR must have 5 elements', messageId)
    const [, , errorCode, errorDescription, errorDetails] = parsed as unknown[]
    if (typeof errorCode !== 'string' || typeof errorDescription !== 'string' || !isObject(errorDetails)) {
      throw new FrameError('RpcFrameworkError', 'CALLERROR has malformed fields', messageId)
    }
    return { type: CALLERROR, id, errorCode, errorDescription, errorDetails }
  }
  throw new FrameError('MessageTypeNotSupported', `Unknown MessageTypeId ${JSON.stringify(type)}`, messageId)
}

export function encodeCall(id: string, action: string, payload: unknown): string {
  return JSON.stringify([CALL, id, action, payload])
}
export function encodeResult(id: string, payload: unknown): string {
  return JSON.stringify([CALLRESULT, id, payload])
}
export function encodeError(id: string, code: string, description = '', details: Record<string, unknown> = {}): string {
  return JSON.stringify([CALLERROR, id, code, description, details])
}
