/**
 * TC_E_31_CSMS — Check Transaction status - Transaction with id ended - with message in queue
 * OCPP 2.0.1 Edition 4 Part 6, printed page 708. Use case E14.
 * Before: State is EnergyTransferStarted.
 *
 * The script has no manual action: the reference CSMS never sends GetTransactionStatusRequest on its
 * own, so the operator protocol control (`sendAction`) triggers it at step 7; the request is
 * validated as scripted. The "Tool validations" label it "Step 5" but it is the request of
 * step 7 (the only GetTransactionStatusRequest in the script).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_31_CSMS',
  title: 'Check Transaction status - Transaction with id ended - with message in queue',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable state EnergyTransferStarted did not start a transaction')
    await t.step(1, 'The Test System closes the WebSocket connection', () => t.station.disconnect())
    await t.step(2, 'The Test System waits <Configured Transaction duration> seconds, then reconnects', async () => {
      await t.sleep(t.cfg.transactionDurationMs)
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must accept the reconnection of the station', { expected: 'HTTP 101', received: result.httpStatus ?? result.error })
    })
    await t.step('3-4', 'StatusNotificationRequest Available for the configured evse/connector; StatusNotificationResponse', () =>
      t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Available'),
    )
    // "seqNo <Skips two sequence number values>": the two skipped values are sent afterwards (steps 9 and 11).
    const firstSkipped = transaction.seqNo
    const secondSkipped = transaction.seqNo + 1
    transaction.seqNo += 2
    await t.step('5-6', 'TransactionEventRequest Ended / EVCommunicationLost / Idle / offline true, skipping two seqNo values; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Ended',
        triggerReason: 'EVCommunicationLost',
        chargingState: 'Idle',
        offline: true,
        transactionId: transaction.id,
      })
    })
    await t.csmsCall({
      step: '7-8',
      action: 'GetTransactionStatus',
      trigger: () => t.csms.sendAction('GetTransactionStatus', { transactionId: transaction.id }),
      match: (request) => request.transactionId === transaction.id,
      validate: (request) => {
        t.equal(request.transactionId, transaction.id, 'GetTransactionStatusRequest.transactionId (the transactionId generated in the before state)')
      },
      respond: { ongoingIndicator: false, messagesInQueue: true },
    })
    await t.step('9-10', 'TransactionEventRequest Updated / StopAuthorized / offline true with the first skipped seqNo; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Updated',
        triggerReason: 'StopAuthorized',
        offline: true,
        transactionId: transaction.id,
        extra: { seqNo: firstSkipped },
      })
    })
    await t.step('11-12', 'TransactionEventRequest Updated / ChargingStateChanged / EVConnected / offline true with the second skipped seqNo; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Updated',
        triggerReason: 'ChargingStateChanged',
        chargingState: 'EVConnected',
        offline: true,
        transactionId: transaction.id,
        extra: { seqNo: secondSkipped },
      })
    })
  },
})
