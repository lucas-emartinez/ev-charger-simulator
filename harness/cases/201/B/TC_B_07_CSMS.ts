/**
 * TC_B_07_CSMS — Get Variables - multiple values
 * OCPP 2.0.1 Edition 4 Part 6, printed page 638. Use case B06. Requirements B06.FR.01, .02, .03.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 */
import { defineCase } from '../../../src/dsl/define.ts'

type Entry = { attributeType?: string; component?: { name?: string }; variable?: { name?: string } }

const find = (request: Record<string, unknown>, component: string, variable: string) =>
  (request.getVariableData as Entry[]).find((entry) => entry.component?.name === component && entry.variable?.name === variable)

export default defineCase({
  id: 'TC_B_07_CSMS',
  title: 'Get Variables - multiple values',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetVariables',
      trigger: () =>
        t.csms.getVariables([
          { component: 'OCPPCommCtrlr', variable: 'OfflineThreshold' },
          { component: 'AuthCtrlr', variable: 'AuthorizeRemoteStart' },
        ]),
      match: (request) => Boolean(find(request, 'OCPPCommCtrlr', 'OfflineThreshold')) && Boolean(find(request, 'AuthCtrlr', 'AuthorizeRemoteStart')),
      validate: (request) => {
        const data = request.getVariableData as Entry[]
        const offline = find(request, 'OCPPCommCtrlr', 'OfflineThreshold')
        const authorize = find(request, 'AuthCtrlr', 'AuthorizeRemoteStart')
        t.assert(offline, 'getVariableData must contain OCPPCommCtrlr.OfflineThreshold', { received: data })
        t.assert(authorize, 'getVariableData must contain AuthCtrlr.AuthorizeRemoteStart', { received: data })
        const allowed = [undefined, 'Actual', 'Target', 'MinSet', 'MaxSet']
        t.oneOf(offline?.attributeType, allowed, 'getVariableData[OfflineThreshold].attributeType')
        t.equal(offline?.variable?.name, 'OfflineThreshold', 'getVariableData[OfflineThreshold].variable.name')
        t.equal(offline?.component?.name, 'OCPPCommCtrlr', 'getVariableData[OfflineThreshold].component.name')
        t.oneOf(authorize?.attributeType, allowed, 'getVariableData[AuthorizeRemoteStart].attributeType')
        t.equal(authorize?.variable?.name, 'AuthorizeRemoteStart', 'getVariableData[AuthorizeRemoteStart].variable.name')
        t.equal(authorize?.component?.name, 'AuthCtrlr', 'getVariableData[AuthorizeRemoteStart].component.name')
      },
    })
    const reported = (call.response?.getVariableResult ?? []) as Array<{ attributeValue?: string; component: { name: string }; variable: { name: string } }>

    await t.manualValidation('CSMS has correctly read the requested variables', async () => {
      const messageId = call.command?.messageId
      t.assert(messageId, 'The operator endpoint did not return the id of the command it queued')
      const attempt = await t.csms.waitCommandAttempt(messageId as string)
      t.assert(attempt, 'The CSMS has no record of the GetVariables command it sent', { expected: 'a stored command result', received: attempt })
      const stored = (t.get(attempt, 'response_payload.getVariableResult') ?? []) as typeof reported
      for (const name of ['OfflineThreshold', 'AuthorizeRemoteStart']) {
        const sent = reported.find((r) => r.variable.name === name)?.attributeValue
        const kept = stored.find((r) => r.variable.name === name)?.attributeValue
        t.equal(kept, sent, `value stored by the CSMS for ${name}`)
      }
    })
  },
})
