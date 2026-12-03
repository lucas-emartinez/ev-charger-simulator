/**
 * TC_055_CSMS — Trigger Message - Rejected
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.18.2, Table 172, printed pages 148-149.
 * Feature profile: RemoteTrigger. Prerequisite: the Central System supports the Remote Trigger
 * feature profile. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The scenario has no manual action line; the TriggerMessage.req is asked for through the
 * operator trigger endpoint (the way an operator makes the product send it), with
 * `<Configured ConnectorId>` as in TC_054. The Charge Point answers Rejected and sends nothing. The
 * expected result ("processes the response") is checked on the CSMS's record of the command
 * (cases/16/_commandRecord.ts), which must hold the Rejected answer.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { expectProcessed } from '../_commandRecord.ts'

export default defineCase16({
  id: 'TC_055_CSMS',
  title: 'Trigger Message - Rejected',
  profile: 'RemoteTrigger',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      match: (request) => request.requestedMessage === 'MeterValues',
      trigger: () => t.csms.triggerMessage('MeterValues', t.cfg.connectorId),
      validate: (request) => t.equal(request.requestedMessage, 'MeterValues', 'TriggerMessage.req requestedMessage'),
      respond: { status: 'Rejected' },
    })
    await expectProcessed(t, call, 'TriggerMessage', 'Rejected', 'The Central System processes the response from the Charge Point')
  },
})
