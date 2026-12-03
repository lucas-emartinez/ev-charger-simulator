/**
 * TC_A_09_CSMS — Update Charging Station Password for HTTP Basic Authentication - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 620. Use case A01. Requirements A01.FR.02, A01.FR.03.
 * Prerequisite: the CSMS supports security profile 1 and/or 2.
 * Official "Before": none, but step 1 is a CSMS request, so the station is connected and booted first.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { newPassword, requestPasswordChange } from './passwordRotation.ts'

export default defineCase({
  id: 'TC_A_09_CSMS',
  title: 'Update Charging Station Password for HTTP Basic Authentication - Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const password = newPassword()
    await t.csmsCall({
      step: '1-2',
      action: 'SetVariables',
      match: (request) => JSON.stringify(request).includes('BasicAuthPassword'),
      trigger: () => requestPasswordChange(t, password),
      validate: (request) => {
        const data = t.get(request, 'setVariableData[0]')
        t.equal(t.get(data, 'variable.name'), 'BasicAuthPassword', 'SetVariablesRequest.setVariableData[0].variable.name')
        t.equal(t.get(data, 'component.name'), 'SecurityCtrlr', 'SetVariablesRequest.setVariableData[0].component.name')
        t.secretEqual(t.get(data, 'attributeValue'), password, 'SetVariablesRequest.setVariableData[0].attributeValue (<NewPassword>)')
      },
      respond: (payload) => ({
        setVariableResult: (payload.setVariableData as Array<Record<string, unknown>>).map((item) => ({
          attributeStatus: 'Accepted',
          component: item.component,
          variable: item.variable,
          ...(item.attributeType ? { attributeType: item.attributeType } : {}),
        })),
      }),
    })
    await t.step('3-4', 'HTTP upgrade request with the NEW BasicAuthPassword; CSMS validates the credentials and upgrades the connection', async () => {
      await t.station.disconnect()
      const result = await t.station.connect({ password })
      t.assert(result.ok, 'The CSMS must accept the connection with the new BasicAuthPassword', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('5-6', 'BootNotificationRequest; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('7-8', 'Test System notifies the current state of all connectors; CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
