// ---------------------------------------------------------------------------
// OCPP 2.1 Protocol Handler
// ---------------------------------------------------------------------------
// Extends V201ProtocolHandler with v2.1-specific features:
//  - costDetails / preconditioningStatus in TransactionEvent
//  - V2.1 incoming commands (tariffs, DER, battery swap, priority)
// ---------------------------------------------------------------------------

import type { OcppVersion, OcppSubprotocol } from '@/types/ocpp'
import type { ChargerConfig } from '@/types/charger'
import type { EvseStatus, EvseMetrics } from '@/types/evse'
import type { OcppProtocolHandler, IncomingCallResult, ProtocolContext } from '../base'

import * as outgoing from './outgoing'
import { handleV21IncomingCall } from './incoming'

export class V21ProtocolHandler implements OcppProtocolHandler {
  readonly version: OcppVersion = '2.1'
  readonly subprotocol: OcppSubprotocol = 'ocpp2.1'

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
    _errorCode?: string,
  ): Record<string, unknown> {
    return outgoing.buildStatusNotification(evseId, connectorId, status)
  }

  buildAuthorize(idTag: string): Record<string, unknown> {
    return outgoing.buildAuthorize(idTag, 'ISO14443')
  }

  buildStartTransaction(
    evseId: number,
    connectorId: number,
    idTag: string,
    _meterStartWh: number,
  ): Record<string, unknown> {
    const transactionId = `TXN-${Date.now()}`
    return outgoing.buildTransactionEvent(
      'Started',
      'Authorized',
      0,
      transactionId,
      {
        evseId,
        connectorId,
        chargingState: 'Charging',
        idTag,
        idTokenType: 'ISO14443',
      },
    )
  }

  buildStopTransaction(
    transactionId: string | number,
    _meterStopWh: number,
    reason: string,
    _idTag?: string,
  ): Record<string, unknown> {
    const txId = String(transactionId)

    const triggerMap: Record<string, outgoing.TriggerReason> = {
      Local: 'StopAuthorized',
      Remote: 'RemoteStop',
      EVDisconnected: 'EVDeparted',
      PowerLoss: 'AbnormalCondition',
      Reboot: 'ResetCommand',
      DeAuthorized: 'Deauthorized',
    }
    const triggerReason: outgoing.TriggerReason =
      triggerMap[reason] ?? 'StopAuthorized'

    return outgoing.buildTransactionEvent('Ended', triggerReason, 99, txId, {
      chargingState: 'Idle',
      stoppedReason: reason,
    })
  }

  buildMeterValues(
    evseId: number,
    _connectorId: number,
    metrics: EvseMetrics,
    _transactionId?: string | number,
  ): Record<string, unknown> {
    return outgoing.buildMeterValues(evseId, metrics)
  }

  buildTransactionEventUpdated(
    evseId: number,
    connectorId: number,
    metrics: EvseMetrics,
    transactionId: string,
    seqNo: number,
  ): Record<string, unknown> {
    const meterValues = outgoing.buildMeterValueArray(metrics)
    return outgoing.buildTransactionEvent('Updated', 'MeterValuePeriodic', seqNo, transactionId, {
      evseId,
      connectorId,
      chargingState: 'Charging',
      meterValues,
    })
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
    return handleV21IncomingCall(action, payload, this.context)
  }

  // -- Helpers --------------------------------------------------------------

  getActionName(baseAction: string): string {
    const actionMap: Record<string, string> = {
      StartTransaction: 'TransactionEvent',
      StopTransaction: 'TransactionEvent',
      RemoteStartTransaction: 'RequestStartTransaction',
      RemoteStopTransaction: 'RequestStopTransaction',
      GetConfiguration: 'GetVariables',
      ChangeConfiguration: 'SetVariables',
    }
    return actionMap[baseAction] ?? baseAction
  }
}
