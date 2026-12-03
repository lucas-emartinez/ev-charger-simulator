/**
 * TC_B_09_CSMS — Set Variables - single value
 * OCPP 2.0.1 Edition 4 Part 6, printed page 640. Use case B05.
 * Requirements B05.FR.01, .02, .03, .10, .12.
 * The official "Before" is N/a; the station is Booted first. The script's tool validation fixes the
 * value ("123"), so the manual action requests OCPPCommCtrlr.OfflineThreshold = 123.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getVariableValue } from '../../../src/station/model.ts'

type Entry = { attributeType?: string; attributeValue?: string; component?: { name?: string }; variable?: { name?: string } }

const find = (request: Record<string, unknown>, component: string, variable: string) =>
  (request.setVariableData as Entry[]).find((entry) => entry.component?.name === component && entry.variable?.name === variable)

export default defineCase({
  id: 'TC_B_09_CSMS',
  title: 'Set Variables - single value',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'SetVariables',
      trigger: () => t.csms.setVariables([{ component: 'OCPPCommCtrlr', variable: 'OfflineThreshold', value: '123' }]),
      match: (request) => Boolean(find(request, 'OCPPCommCtrlr', 'OfflineThreshold')),
      validate: (request) => {
        const entry = find(request, 'OCPPCommCtrlr', 'OfflineThreshold')
        t.assert(entry, 'setVariableData must contain OCPPCommCtrlr.OfflineThreshold', { received: request.setVariableData })
        t.equal(entry?.variable?.name, 'OfflineThreshold', 'setVariableData.variable.name')
        t.equal(entry?.component?.name, 'OCPPCommCtrlr', 'setVariableData.component.name')
        t.equal(entry?.attributeValue, '123', 'setVariableData.attributeValue')
        t.oneOf(entry?.attributeType, [undefined, 'Actual'], 'setVariableData.attributeType')
      },
    })

    await t.manualValidation('CSMS has correctly set the requested variable', async () => {
      t.equal(getVariableValue(t.station.model, 'OCPPCommCtrlr', 'OfflineThreshold'), '123', 'OfflineThreshold held by the station after the SetVariablesRequest')
      const messageId = call.command?.messageId
      t.assert(messageId, 'The operator endpoint did not return the id of the command it queued')
      const attempt = await t.csms.waitCommandAttempt(messageId as string)
      t.assert(attempt, 'The CSMS has no record of the SetVariables command it sent', { expected: 'a stored command result', received: attempt })
      const sent = t.get(call.response, 'setVariableResult[0].attributeStatus')
      t.equal(t.get(attempt, 'response_payload.setVariableResult[0].attributeStatus'), sent, 'attributeStatus stored by the CSMS')
    })
  },
})
