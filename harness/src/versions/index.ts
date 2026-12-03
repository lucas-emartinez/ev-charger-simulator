/**
 * Protocol version adapters. The engine (Station, RPC, validation, DSL, runner) is version
 * agnostic; everything that differs between OCPP versions is behind this interface, so a version
 * is added by registering one more adapter, not by forking the engine. 2.0.1 and 1.6 exist;
 * the station class of each version (Station, Station16) adds its model and messages.
 */
import { CSMS_INITIATED_16, handlers16 } from '../station/handlers16.ts'
import { CSMS_INITIATED_201, handlers201 } from '../station/handlers201.ts'
import type { RpcErrorCode } from '../ocppj/frame.ts'

export type OcppVersion = '1.6' | '2.0.1' | '2.1'

/**
 * A default handler of some version: (that version's station model, request) -> response and
 * optional follow-up. Typed with `never` parameters so every version's concrete handler fits;
 * the station of that version is the only caller.
 */
export type AnyHandler = (model: never, request: Record<string, unknown>) => {
  response: Record<string, unknown>
  followUp?: (station: never) => Promise<void>
}

export interface ProtocolAdapter {
  version: OcppVersion
  /** WebSocket subprotocol offered in the handshake. */
  subprotocol: 'ocpp1.6' | 'ocpp2.0.1' | 'ocpp2.1'
  /** Actions the CSMS may initiate towards a station in this version. */
  csmsInitiated: readonly string[]
  /** Default conformant behaviour for each CSMS-initiated action. */
  handlers: Record<string, AnyHandler>
  /** Spelling of an RPC error code on the wire in this version (CALLERROR the station sends). */
  rpcErrorCode: (code: RpcErrorCode) => string
}

/**
 * OCPP-J 1.6 §4.2.3: "FormationViolation" and "OccurenceConstraintViolation" (sic), and no
 * RpcFrameworkError / MessageTypeNotSupported: a frame that cannot be parsed is a
 * FormationViolation, an unknown MessageTypeId a ProtocolError.
 */
const RPC_ERROR_CODES_16: Partial<Record<RpcErrorCode, string>> = {
  FormatViolation: 'FormationViolation',
  OccurrenceConstraintViolation: 'OccurenceConstraintViolation',
  RpcFrameworkError: 'FormationViolation',
  MessageTypeNotSupported: 'ProtocolError',
}

const adapters = new Map<OcppVersion, ProtocolAdapter>([
  [
    '1.6',
    {
      version: '1.6',
      subprotocol: 'ocpp1.6',
      csmsInitiated: CSMS_INITIATED_16,
      handlers: handlers16,
      rpcErrorCode: (code) => RPC_ERROR_CODES_16[code] ?? code,
    },
  ],
  [
    '2.0.1',
    {
      version: '2.0.1',
      subprotocol: 'ocpp2.0.1',
      csmsInitiated: CSMS_INITIATED_201,
      handlers: handlers201,
      rpcErrorCode: (code) => code,
    },
  ],
])

export function adapterFor(version: OcppVersion): ProtocolAdapter {
  const adapter = adapters.get(version)
  if (!adapter) {
    throw new Error(
      `No protocol adapter for OCPP ${version} yet. Implement src/versions for it (schemas, handlers, reusable states) and register it here.`,
    )
  }
  return adapter
}

export function supportedVersions(): OcppVersion[] {
  return [...adapters.keys()]
}

const ALIASES: Record<string, OcppVersion> = { '16': '1.6', '1.6': '1.6', '201': '2.0.1', '2.0.1': '2.0.1', '21': '2.1', '2.1': '2.1' }

/** `--version` value: 1.6 / 16, 2.0.1 / 201, 2.1 / 21. Default 2.0.1. */
export function parseVersion(text: string | undefined): OcppVersion {
  if (text === undefined) return '2.0.1'
  const version = ALIASES[text.trim()]
  if (!version) throw new Error(`Unknown OCPP version ${text} (use 1.6 or 16, 2.0.1 or 201, 2.1 or 21)`)
  return version
}
