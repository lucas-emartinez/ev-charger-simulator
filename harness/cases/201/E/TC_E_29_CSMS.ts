/**
 * TC_E_29_CSMS — Check Transaction status - Transaction with id ongoing - with message in queue
 * OCPP 2.0.1 Edition 4 Part 6, printed page 706. Use case E14.
 * Before: State is EnergyTransferStarted.
 *
 * The script has no manual action: the CSMS is expected to send GetTransactionStatusRequest on
 * its own once the station is back. The reference CSMS never sends it spontaneously on reconnection
 * (only the orphan-session cleanup job does, 30 minutes later), so the operator protocol
 * control (`sendAction`) is used as the trigger; the request itself is validated as scripted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_29_CSMS',
  title: 'Check Transaction status - Transaction with id ongoing - with message in queue',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable state EnergyTransferStarted did not start a transaction')
    await t.step(1, 'The Test System closes the WebSocket connection', () => t.station.disconnect())
    await t.step(2, 'The Test System waits <Configured Transaction Duration> seconds, then reconnects', async () => {
      await t.sleep(t.cfg.transactionDurationMs)
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must accept the reconnection of the station', { expected: 'HTTP 101', received: result.httpStatus ?? result.error })
    })
    await t.csmsCall({
      step: '3-4',
      action: 'GetTransactionStatus',
      trigger: () => t.csms.sendAction('GetTransactionStatus', { transactionId: transaction.id }),
      match: (request) => request.transactionId === transaction.id,
      validate: (request) => {
        t.equal(request.transactionId, transaction.id, 'GetTransactionStatusRequest.transactionId (the transactionId generated in the before state)')
      },
      respond: { ongoingIndicator: true, messagesInQueue: true },
    })
    await t.step('5-6', 'TransactionEventRequest Updated with meterValue and offline true; TransactionEventResponse', async () => {
      t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
      await t.station.transactionEvent({
        eventType: 'Updated',
        triggerReason: 'MeterValuePeriodic',
        offline: true,
        meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Sample.Periodic')],
      })
    })
  },
})
