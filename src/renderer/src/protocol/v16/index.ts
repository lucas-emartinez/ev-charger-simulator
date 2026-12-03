// ---------------------------------------------------------------------------
// OCPP 1.6 Protocol Handler
// ---------------------------------------------------------------------------

import type { OcppVersion, OcppSubprotocol } from '@/types/ocpp'
import type { ChargerConfig } from '@/types/charger'
import type { EvseStatus, EvseMetrics } from '@/types/evse'
import type { OcppProtocolHandler, IncomingCallResult, ProtocolContext } from '../base'

import * as outgoing from './outgoing'
import { handleV16IncomingCall } from './incoming'

/**
 * OCPP 1.6 has no EVSE level: connectors are numbered 1..N across the whole
 * charge point. The simulator models each EVSE with its own connector list
 * (every EVSE's first connector has id 1), so on the wire EVSE n is
 * connector n. Id 0 stays the charge point itself.
 */
export function v16WireConnectorId(evseId: number, connectorId: number): number {
  return evseId >= 1 ? evseId : connectorId
}

export class V16ProtocolHandler implements OcppProtocolHandler {
  readonly version: OcppVersion = '1.6'
  readonly subprotocol: OcppSubprotocol = 'ocpp1.6'

  constructor(private readonly context: ProtocolContext) {}

  // -- Outgoing -------------------------------------------------------------

  buildBootNotification(config: ChargerConfig): Record<string, unknown> {
    return outgoing.buildBootNotification(config)
  }

  buildHeartbeat(): Record<string, unknown> {
    return outgoing.buildHeartbeat()
  }

  buildStatusNotification(
    evseId: number,
    connectorId: number,
    status: EvseStatus,
    errorCode?: string,
  ): Record<string, unknown> {
    // connectorId 0 = charge point, 1+ = connectors (EVSE n = connector n).
    return outgoing.buildStatusNotification(
      v16WireConnectorId(evseId, connectorId),
      status,
      errorCode ?? 'NoError',
    )
  }

  buildAuthorize(idTag: string): Record<string, unknown> {
    return outgoing.buildAuthorize(idTag)
  }

  buildStartTransaction(
    evseId: number,
    connectorId: number,
    idTag: string,
    meterStartWh: number,
  ): Record<string, unknown> {
    return outgoing.buildStartTransaction(v16WireConnectorId(evseId, connectorId), idTag, meterStartWh)
  }

  buildStopTransaction(
    transactionId: string | number,
    meterStopWh: number,
    reason: string,
    idTag?: string,
  ): Record<string, unknown> {
    // v1.6 transactionId is always a number
    const txId =
      typeof transactionId === 'string'
        ? parseInt(transactionId, 10)
        : transactionId
    return outgoing.buildStopTransaction(txId, meterStopWh, reason, idTag)
  }

  buildMeterValues(
    evseId: number,
    connectorId: number,
    metrics: EvseMetrics,
    transactionId?: string | number,
  ): Record<string, unknown> {
    const txId =
      transactionId !== undefined
        ? typeof transactionId === 'string'
          ? parseInt(transactionId, 10)
          : transactionId
        : undefined
    return outgoing.buildMeterValues(v16WireConnectorId(evseId, connectorId), metrics, txId)
  }

  buildTransactionEventUpdated(
    evseId: number,
    connectorId: number,
    metrics: EvseMetrics,
    _transactionId: string,
    _seqNo: number,
  ): Record<string, unknown> {
    // v1.6 doesn't have TransactionEvent — fall back to MeterValues
    return outgoing.buildMeterValues(v16WireConnectorId(evseId, connectorId), metrics)
  }

  buildDataTransfer(
    vendorId: string,
    messageId?: string,
    data?: string,
  ): Record<string, unknown> {
    return outgoing.buildDataTransfer(vendorId, messageId, data)
  }

  // -- Incoming -------------------------------------------------------------

  handleIncomingCall(
    action: string,
    payload: Record<string, unknown>,
  ): IncomingCallResult {
    return handleV16IncomingCall(action, payload, this.context)
  }

  // -- Helpers --------------------------------------------------------------

  getActionName(baseAction: string): string {
    // v1.6 action names are used directly
    return baseAction
  }
}
