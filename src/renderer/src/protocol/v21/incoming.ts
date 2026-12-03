// ---------------------------------------------------------------------------
// OCPP 2.1 Incoming Message Handlers (CSMS -> CS)
// ---------------------------------------------------------------------------
// Extends v2.0.1 handlers with v2.1-specific CSMS commands:
//  - SetDefaultTariff, GetTariffs
//  - UsePriorityCharging, RequestBatterySwap
//  - ClearDERControl
// Falls back to v2.0.1 for shared commands.
// ---------------------------------------------------------------------------

import type { IncomingCallResult, ProtocolContext } from '../base'
import { handleV201IncomingCall } from '../v201/incoming'

/**
 * Dispatch an incoming CALL from the CSMS.
 * Handles v2.1-specific actions first, then delegates to v2.0.1.
 */
export function handleV21IncomingCall(
  action: string,
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  switch (action) {
    case 'SetDefaultTariff':
      return handleSetDefaultTariff(payload)
    case 'GetTariffs':
      return handleGetTariffs(payload)
    case 'UsePriorityCharging':
      return handleUsePriorityCharging(payload)
    case 'RequestBatterySwap':
      return handleRequestBatterySwap(payload)
    case 'ClearDERControl':
      return handleClearDERControl(payload)
    default:
      // Delegate all v2.0.1 shared commands
      return handleV201IncomingCall(action, payload, context)
  }
}

// ---------------------------------------------------------------------------
// V2.1-specific Handlers
// ---------------------------------------------------------------------------

function handleSetDefaultTariff(
  payload: Record<string, unknown>,
): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'SET_DEFAULT_TARIFF',
        data: {
          tariff: payload.tariff,
          evseId: payload.evseId,
        },
      },
    ],
  }
}

function handleGetTariffs(
  payload: Record<string, unknown>,
): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'GET_TARIFFS',
        data: {
          evseId: payload.evseId,
        },
      },
    ],
  }
}

function handleUsePriorityCharging(
  payload: Record<string, unknown>,
): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'USE_PRIORITY_CHARGING',
        data: {
          transactionId: payload.transactionId,
          activate: payload.activate,
        },
      },
    ],
  }
}

function handleRequestBatterySwap(
  payload: Record<string, unknown>,
): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'REQUEST_BATTERY_SWAP',
        data: {
          evseId: payload.evseId,
        },
      },
    ],
  }
}

function handleClearDERControl(
  payload: Record<string, unknown>,
): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'CLEAR_DER_CONTROL',
        data: {
          controlId: payload.controlId,
        },
      },
    ],
  }
}
