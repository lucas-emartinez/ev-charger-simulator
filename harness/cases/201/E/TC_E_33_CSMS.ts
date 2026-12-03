/**
 * TC_E_33_CSMS — Check Transaction status - Without transactionId - with message in queue
 * OCPP 2.0.1 Edition 4 Part 6, printed page 710. Use case E14.
 * Before: State is EnergyTransferStarted.
 *
 * The script has no manual action: the reference CSMS never sends GetTransactionStatusRequest on its
 * own, so the operator protocol control (`sendAction`, no transactionId) triggers it; the
 * request is validated as scripted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_33_CSMS',
  title: 'Check Transaction status - Without transactionId - with message in queue',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step(1, 'The Test System closes the WebSocket connection', () => t.station.disconnect())
    await t.step(2, 'The Test System waits <Configured Transaction Duration> seconds, then reconnects', async () => {
      await t.sleep(t.cfg.transactionDurationMs)
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must accept the reconnection of the station', { expected: 'HTTP 101', received: result.httpStatus ?? result.error })
    })
    await t.csmsCall({
      step: '3-4',
      action: 'GetTransactionStatus',
      trigger: () => t.csms.sendAction('GetTransactionStatus', {}),
      validate: (request) => {
        t.absent(request.transactionId, 'GetTransactionStatusRequest.transactionId')
      },
      // ongoingIndicator omitted, messagesInQueue true.
      respond: { messagesInQueue: true },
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
