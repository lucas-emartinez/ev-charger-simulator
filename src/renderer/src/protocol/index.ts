// ---------------------------------------------------------------------------
// Protocol Factory
// ---------------------------------------------------------------------------
// Single entry point: hand it an OcppVersion, get back the correct
// OcppProtocolHandler implementation.
// ---------------------------------------------------------------------------

import type { OcppVersion } from '@/types/ocpp'
import type { OcppProtocolHandler, ProtocolContext } from './base'
import { V16ProtocolHandler } from './v16'
import { V201ProtocolHandler } from './v201'
import { V21ProtocolHandler } from './v21'

/**
 * Create a protocol handler for the given OCPP version.
 */
export function createProtocolHandler(
  version: OcppVersion,
  context: ProtocolContext,
): OcppProtocolHandler {
  switch (version) {
    case '1.6':
      return new V16ProtocolHandler(context)
    case '2.0.1':
      return new V201ProtocolHandler(context)
    case '2.1':
      return new V21ProtocolHandler(context)
  }
}

export type { OcppProtocolHandler } from './base'
export type { SideEffect, IncomingCallResult, ProtocolContext } from './base'
export {
  generateMessageId,
  buildCall,
  buildCallResult,
  buildCallError,
  parseMessage,
} from './message-builder'
