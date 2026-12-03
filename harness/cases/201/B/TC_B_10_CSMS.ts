/**
 * TC_B_10_CSMS — Set Variables - multiple values
 * OCPP 2.0.1 Edition 4 Part 6, printed page 641. Use case B05. Requirements B05.FR.01, .02, .03.
 * The official "Before" is N/a; the station is Booted first.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getVariableValue } from '../../../src/station/model.ts'

type Entry = { attributeType?: string; attributeValue?: string; component?: { name?: string }; variable?: { name?: string } }

const find = (request: Record<string, unknown>, component: string, variable: string) =>
  (request.setVariableData as Entry[]).find((entry) => entry.component?.name === component && entry.variable?.name === variable)

export default defineCase({
  id: 'TC_B_10_CSMS',
  title: 'Set Variables - multiple values',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'SetVariables',
      trigger: () =>
        t.csms.setVariables([
          { component: 'OCPPCommCtrlr', variable: 'OfflineThreshold', value: '123' },
          { component: 'AuthCtrlr', variable: 'AuthorizeRemoteStart', value: 'false' },
        ]),
      match: (request) => Boolean(find(request, 'OCPPCommCtrlr', 'OfflineThreshold')) && Boolean(find(request, 'AuthCtrlr', 'AuthorizeRemoteStart')),
      validate: (request) => {
        const offline = find(request, 'OCPPCommCtrlr', 'OfflineThreshold')
        const authorize = find(request, 'AuthCtrlr', 'AuthorizeRemoteStart')
        t.assert(offline, 'setVariableData must contain OCPPCommCtrlr.OfflineThreshold', { received: request.setVariableData })
        t.assert(authorize, 'setVariableData must contain AuthCtrlr.AuthorizeRemoteStart', { received: request.setVariableData })
        t.equal(offline?.variable?.name, 'OfflineThreshold', 'setVariableData[OfflineThreshold].variable.name')
        t.equal(offline?.component?.name, 'OCPPCommCtrlr', 'setVariableData[OfflineThreshold].component.name')
        t.equal(offline?.attributeValue, '123', 'setVariableData[OfflineThreshold].attributeValue')
        t.oneOf(offline?.attributeType, [undefined, 'Actual'], 'setVariableData[OfflineThreshold].attributeType')
        t.equal(authorize?.variable?.name, 'AuthorizeRemoteStart', 'setVariableData[AuthorizeRemoteStart].variable.name')
        t.equal(authorize?.component?.name, 'AuthCtrlr', 'setVariableData[AuthorizeRemoteStart].component.name')
        t.equal(authorize?.attributeValue, 'false', 'setVariableData[AuthorizeRemoteStart].attributeValue')
        t.oneOf(authorize?.attributeType, [undefined, 'Actual'], 'setVariableData[AuthorizeRemoteStart].attributeType')
      },
    })

    await t.manualValidation('CSMS has correctly set the requested variables', async () => {
      t.equal(getVariableValue(t.station.model, 'OCPPCommCtrlr', 'OfflineThreshold'), '123', 'OfflineThreshold held by the station after the SetVariablesRequest')
      t.equal(getVariableValue(t.station.model, 'AuthCtrlr', 'AuthorizeRemoteStart'), 'false', 'AuthorizeRemoteStart held by the station after the SetVariablesRequest')
      const messageId = call.command?.messageId
      t.assert(messageId, 'The operator endpoint did not return the id of the command it queued')
      const attempt = await t.csms.waitCommandAttempt(messageId as string)
      t.assert(attempt, 'The CSMS has no record of the SetVariables command it sent', { expected: 'a stored command result', received: attempt })
      const sent = (call.response?.setVariableResult ?? []) as Array<{ attributeStatus: string }>
      const stored = (t.get(attempt, 'response_payload.setVariableResult') ?? []) as Array<{ attributeStatus: string }>
      t.equal(stored.map((r) => r.attributeStatus), sent.map((r) => r.attributeStatus), 'attributeStatus values stored by the CSMS')
    })
  },
})
