/**
 * TC_B_06_CSMS — Get Variables - single value
 * OCPP 2.0.1 Edition 4 Part 6, printed page 635. Use case B06.
 * Requirements B06.FR.01, .02, .03, .04, .10, .11.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 */
import { defineCase } from '../../../src/dsl/define.ts'

type Entry = { attributeType?: string; component?: { name?: string }; variable?: { name?: string } }

const isOfflineThreshold = (entry: Entry) =>
  entry.component?.name === 'OCPPCommCtrlr' && entry.variable?.name === 'OfflineThreshold'

export default defineCase({
  id: 'TC_B_06_CSMS',
  title: 'Get Variables - single value',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetVariables',
      // Manual action: "Manually request CSMS to get data for OCPPCommCtrlr.OfflineThreshold".
      trigger: () => t.csms.getVariables([{ component: 'OCPPCommCtrlr', variable: 'OfflineThreshold' }]),
      // The CSMS also reads variables on its own after boot; only the requested one is this step.
      match: (request) => (request.getVariableData as Entry[]).some(isOfflineThreshold),
      validate: (request) => {
        const entry = (request.getVariableData as Entry[]).find(isOfflineThreshold) as Entry
        t.oneOf(entry.attributeType, [undefined, 'Actual', 'Target', 'MinSet', 'MaxSet'], 'getVariableData[0].attributeType')
        t.equal(entry.variable?.name, 'OfflineThreshold', 'getVariableData[0].variable.name')
        t.equal(entry.component?.name, 'OCPPCommCtrlr', 'getVariableData[0].component.name')
      },
      // Step 2: the Test System responds with a GetVariablesResponse (the station's actual value).
    })
    const reported = t.get(call.response, 'getVariableResult[0].attributeValue')

    await t.manualValidation('CSMS has correctly read the requested variable', async () => {
      const messageId = call.command?.messageId
      t.assert(messageId, 'The operator endpoint did not return the id of the command it queued')
      const attempt = await t.csms.waitCommandAttempt(messageId as string)
      t.assert(attempt, 'The CSMS has no record of the GetVariables command it sent', { expected: 'a stored command result', received: attempt })
      const stored = t.get(attempt, 'response_payload.getVariableResult[0].attributeValue')
      t.equal(stored, reported, 'value stored by the CSMS for OCPPCommCtrlr.OfflineThreshold')
    })
  },
})
