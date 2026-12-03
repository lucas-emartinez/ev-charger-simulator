/**
 * TC_F_11_CSMS — Trigger message - MeterValues - Specific EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 716. Use case F06. Requirement(s): F06.FR.01,F06.FR.02.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_11_CSMS',
  title: 'Trigger message - MeterValues - Specific EVSE',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      // The operator addresses the configured connector: the request then carries evse.id (no EVSE-only form exists).
      trigger: () => t.csms.triggerMessage('MeterValues', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.requestedMessage, 'MeterValues', 'TriggerMessageRequest.requestedMessage')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'TriggerMessageRequest.evse.id')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'MeterValuesRequest for the configured evseId, sampledValue context Trigger; MeterValuesResponse', async () => {
      await t.station.send('MeterValues', { evseId: t.cfg.evseId, meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Trigger')] })
    })
  },
})
