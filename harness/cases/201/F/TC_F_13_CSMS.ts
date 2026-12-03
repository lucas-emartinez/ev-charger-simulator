/**
 * TC_F_13_CSMS — Trigger message - TransactionEvent - Specific EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 718. Use case F06. Requirement(s): F06.FR.01,F06.FR.02.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_13_CSMS',
  title: 'Trigger message - TransactionEvent - Specific EVSE',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('TransactionEvent', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.requestedMessage, 'TransactionEvent', 'TriggerMessageRequest.requestedMessage')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'TriggerMessageRequest.evse.id')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest evse.id, triggerReason Trigger, chargingState Charging, meterValue context Trigger; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Updated',
        triggerReason: 'Trigger',
        chargingState: 'Charging',
        evseId: t.cfg.evseId,
        meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Trigger')],
      })
    })
  },
})
