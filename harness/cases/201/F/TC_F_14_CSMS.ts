/**
 * TC_F_14_CSMS — Trigger message - TransactionEvent - All EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 719. Use case F06. Requirement(s): F06.FR.01.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_14_CSMS',
  title: 'Trigger message - TransactionEvent - All EVSE',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('TransactionEvent'),
      validate: (request) => {
        t.equal(request.requestedMessage, 'TransactionEvent', 'TriggerMessageRequest.requestedMessage')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest (evse.id omitted) for every ongoing transaction, triggerReason Trigger, chargingState Charging, meterValue context Trigger; TransactionEventResponse', async () => {
      for (const evse of t.station.model.evses) {
        const transaction = t.station.ongoingTransaction(evse.id)
        if (!transaction) continue
        await t.station.transactionEvent({
          eventType: 'Updated',
          triggerReason: 'Trigger',
          chargingState: 'Charging',
          transactionId: transaction.id,
          meterValue: [t.station.sampledMeterValue(evse.id, 'Trigger')],
        })
      }
    })
  },
})
