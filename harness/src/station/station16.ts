/**
 * Headless OCPP 1.6 Charge Point (OCPP-J 1.6, subprotocol `ocpp1.6`): the version-agnostic
 * StationEngine (framing, RPC, schema validation, expectations) with the 1.6 model and the 1.6
 * station-initiated messages. Transactions are numbered by the Central System
 * (StartTransaction.conf.transactionId); StopTransaction and MeterValues carry that number.
 */
import { FailError } from '../dsl/verdict.ts'
import { StationEngine, type SendOptions, type StationConfig } from './station.ts'
import type { StationOps16 } from './handlers16.ts'
import {
  applyScheduledAvailability16,
  createStationModel16,
  findConnector16,
  ongoingTransaction16,
  reportedStatus16,
  type ChargePointStatus,
  type StationModel16,
  type StationOptions16,
  type Transaction16,
} from './model16.ts'

type Json = Record<string, unknown>

export interface StartTransactionInput {
  connectorId?: number
  idTag: string
  reservationId?: number
  /** Defaults to the connector's energy register. */
  meterStart?: number
  /** When the transaction started; defaults to now (an offline transaction keeps its own time). */
  timestamp?: string
}

export interface StopTransactionInput {
  /** Defaults to the single ongoing transaction (or the one on `connectorId`). */
  transactionId?: number
  connectorId?: number
  /** StopTransaction.req.reason; omitted means "Local" per the specification. */
  reason?: string
  idTag?: string
  /** Defaults to the connector's energy register. */
  meterStop?: number
  transactionData?: Json[]
  /** When the transaction stopped; defaults to now (an offline transaction keeps its own time). */
  timestamp?: string
}

export class Station16 extends StationEngine<StationModel16, StationOptions16> implements StationOps16 {
  constructor(config: StationConfig<StationOptions16>) {
    if (config.version !== '1.6') throw new Error(`Station16 speaks OCPP 1.6, not ${config.version}`)
    super(config, createStationModel16(config.station))
  }

  // ── Station-initiated messages ────────────────────────────────────────────

  /** BootNotification.req with the configured vendor/model; records status and interval. */
  async boot(options: SendOptions = {}): Promise<Json> {
    const identity = this.model.identity
    const response = await this.send(
      'BootNotification',
      {
        chargePointVendor: identity.vendorName,
        chargePointModel: identity.model,
        chargePointSerialNumber: identity.serialNumber,
        firmwareVersion: identity.firmwareVersion,
      },
      options,
    )
    this.model.bootAccepted = response.status === 'Accepted'
    if (typeof response.interval === 'number' && response.interval > 0) this.model.heartbeatIntervalS = response.interval
    return response
  }

  heartbeat(options: SendOptions = {}): Promise<Json> {
    return this.send('Heartbeat', {}, options)
  }

  authorize(idTag: string, options: SendOptions = {}): Promise<Json> {
    return this.send('Authorize', { idTag }, options)
  }

  /** StatusNotification.req; `connectorId` 0 is the Charge Point itself. */
  async statusNotification(connectorId: number, status: ChargePointStatus, extra: { errorCode?: string; info?: string; vendorErrorCode?: string } = {}, options: SendOptions = {}): Promise<void> {
    if (connectorId !== 0) {
      const connector = findConnector16(this.model, connectorId)
      if (!connector) throw new Error(`No connector ${connectorId}`)
      connector.status = status
    }
    await this.send(
      'StatusNotification',
      {
        connectorId,
        errorCode: extra.errorCode ?? 'NoError',
        status,
        timestamp: this.now(),
        ...(extra.info ? { info: extra.info } : {}),
        ...(extra.vendorErrorCode ? { vendorErrorCode: extra.vendorErrorCode } : {}),
      },
      options,
    )
  }

  /** "Send a StatusNotification per connector and connectorId=0" (boot sequence). */
  async notifyAllConnectors(options: SendOptions = {}): Promise<void> {
    for (const id of [0, ...this.model.connectors.map((connector) => connector.id)]) {
      await this.statusNotification(id, reportedStatus16(this.model, id), {}, options)
    }
  }

  /**
   * StartTransaction.req. When the Central System answers with a transactionId the transaction
   * is recorded on the connector whatever idTagInfo.status says (a real Charge Point then stops
   * it; the script decides what happens next).
   */
  async startTransaction(input: StartTransactionInput, options: SendOptions = {}): Promise<Json> {
    const connectorId = input.connectorId ?? 1
    const connector = findConnector16(this.model, connectorId)
    if (!connector) throw new Error(`No connector ${connectorId}`)
    if (connector.transactionId !== undefined) throw new Error(`Connector ${connectorId} already has transaction ${connector.transactionId}`)
    const meterStart = input.meterStart ?? this.model.meterWh.get(connectorId) ?? 0
    const timestamp = input.timestamp ?? this.now()
    const response = await this.send(
      'StartTransaction',
      { connectorId, idTag: input.idTag, meterStart, ...(input.reservationId !== undefined ? { reservationId: input.reservationId } : {}), timestamp },
      options,
    )
    if (this.model.pendingRemoteStart && (this.model.pendingRemoteStart.connectorId ?? connectorId) === connectorId) this.model.pendingRemoteStart = undefined
    if (typeof response.transactionId === 'number') {
      const transaction: Transaction16 = {
        transactionId: response.transactionId,
        connectorId,
        idTag: input.idTag,
        meterStartWh: meterStart,
        startedAt: timestamp,
        ended: false,
        ...(input.reservationId !== undefined ? { reservationId: input.reservationId } : {}),
      }
      this.model.transactions.set(transaction.transactionId, transaction)
      connector.transactionId = transaction.transactionId
      if (input.reservationId !== undefined) this.model.reservations.delete(input.reservationId)
    }
    return response
  }

  /** StopTransaction.req for the ongoing transaction; closes it in the model. */
  async stopTransaction(input: StopTransactionInput = {}, options: SendOptions = {}): Promise<Json> {
    const transaction = input.transactionId !== undefined ? this.model.transactions.get(input.transactionId) : this.ongoingTransaction(input.connectorId)
    if (!transaction) throw new Error('No ongoing transaction to stop')
    const meterStop = input.meterStop ?? this.model.meterWh.get(transaction.connectorId) ?? 0
    const payload: Json = {
      transactionId: transaction.transactionId,
      meterStop,
      timestamp: input.timestamp ?? this.now(),
      ...(input.idTag ? { idTag: input.idTag } : {}),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.transactionData ? { transactionData: input.transactionData } : {}),
    }
    transaction.ended = true
    const connector = findConnector16(this.model, transaction.connectorId)
    if (connector?.transactionId === transaction.transactionId) connector.transactionId = undefined
    applyScheduledAvailability16(this.model)
    return this.send('StopTransaction', payload, options)
  }

  /** MeterValues.req; `transactionId` defaults to the transaction ongoing on the connector. */
  meterValues(input: { connectorId: number; transactionId?: number; meterValue: Json[] }, options: SendOptions = {}): Promise<Json> {
    const transactionId = input.transactionId ?? ongoingTransaction16(this.model, input.connectorId)?.transactionId
    return this.send('MeterValues', { connectorId: input.connectorId, ...(transactionId !== undefined ? { transactionId } : {}), meterValue: input.meterValue }, options)
  }

  /** One MeterValue element: the connector's energy register in Wh, with `context`. */
  sampledMeterValue(connectorId: number, context: string): Json {
    return {
      timestamp: this.now(),
      sampledValue: [{ value: String(this.model.meterWh.get(connectorId) ?? 0), context, measurand: 'Energy.Active.Import.Register', unit: 'Wh' }],
    }
  }

  async sampledMeterValues(connectorId: number, context: string): Promise<void> {
    await this.meterValues({ connectorId, meterValue: [this.sampledMeterValue(connectorId, context)] })
  }

  /** Adds energy to the connector register (what a real meter would have counted). */
  addEnergy(connectorId: number, wattHours: number): void {
    this.model.meterWh.set(connectorId, (this.model.meterWh.get(connectorId) ?? 0) + wattHours)
  }

  ongoingTransaction(connectorId?: number): Transaction16 | undefined {
    return ongoingTransaction16(this.model, connectorId)
  }

  /** Reset: stop ongoing transactions with `reason`, reconnect, boot, report every connector. */
  async reboot(reason: 'HardReset' | 'SoftReset'): Promise<void> {
    for (const transaction of [...this.model.transactions.values()].filter((candidate) => !candidate.ended)) {
      await this.stopTransaction({ transactionId: transaction.transactionId, reason })
    }
    for (const connector of this.model.connectors) {
      if (connector.status !== 'Faulted' && connector.status !== 'Reserved') connector.status = 'Available'
    }
    await this.disconnect()
    const result = await this.connect()
    if (!result.ok) throw new FailError({ message: `Reconnect after reset was refused: ${result.error}` })
    await this.boot()
    await this.notifyAllConnectors()
  }
}
