/**
 * TC_F_12_CSMS — Trigger message - MeterValues - All EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 717. Use case F06. Requirement(s): F06.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Step 3 says "evseId omitted" but MeterValuesRequest.evseId is required by the OCPP 2.0.1 JSON schema
 * (the harness refuses to build an invalid request); the Note says the step runs for every EVSE, so
 * one MeterValuesRequest per EVSE is sent, each with its evseId.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_12_CSMS',
  title: 'Trigger message - MeterValues - All EVSE',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('MeterValues'),
      validate: (request) => {
        t.equal(request.requestedMessage, 'MeterValues', 'TriggerMessageRequest.requestedMessage')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'MeterValuesRequest for every EVSE, sampledValue context Trigger; MeterValuesResponse', async () => {
      for (const evse of t.station.model.evses) {
        await t.station.send('MeterValues', { evseId: evse.id, meterValue: [t.station.sampledMeterValue(evse.id, 'Trigger')] })
      }
    })
  },
})
