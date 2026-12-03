/**
 * TC_N_18_CSMS — Clear Monitoring - Too many elements
 * OCPP 2.0.1 Edition 4 Part 6, printed page 856. Use case N06. Requirement N06.FR.04.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * Step 3 manual action: "Instruct CSMS to clear more monitors than allowed in ItemsPerMessage". The only
 * operator route to ClearVariableMonitoring is the protocol-control endpoint, which takes the OCPP payload;
 * the case gives it ItemsPerMessage + 1 ids and expects the CSMS to split them over two or more requests,
 * none of them above ItemsPerMessageClearVariableMonitoring (tool validation of step 1).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_18_CSMS',
  title: 'Clear Monitoring - Too many elements',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const isItemsPerMessage = (request: Record<string, unknown>) =>
      (request.getVariableData as Array<{ component?: { name?: string }; variable?: { name?: string; instance?: string } }>).some(
        (entry) => entry.component?.name === 'MonitoringCtrlr' && entry.variable?.name === 'ItemsPerMessage',
      )
    const read = await t.csmsCall({
      step: '1-2',
      action: 'GetVariables',
      // Manual action: "Instruct CSMS to send GetVariablesRequest MonitoringCtrlr.ItemsPerMessage instance ClearVariableMonitoring".
      trigger: () => t.csms.getVariables([{ component: 'MonitoringCtrlr', variable: 'ItemsPerMessage', instance: 'ClearVariableMonitoring' }]),
      // The CSMS also reads variables on its own after boot; only this one is the step.
      match: isItemsPerMessage,
      validate: (request) => {
        const entry = (request.getVariableData as Array<Record<string, any>>).find((item) => item.variable?.name === 'ItemsPerMessage')
        t.equal(entry?.component?.name, 'MonitoringCtrlr', 'getVariableData.component.name')
        t.equal(entry?.variable?.name, 'ItemsPerMessage', 'getVariableData.variable.name')
        t.equal(entry?.variable?.instance, 'ClearVariableMonitoring', 'getVariableData.variable.instance')
      },
    })
    const limit = Number(t.get(read.response, 'getVariableResult[0].attributeValue'))
    t.assert(Number.isInteger(limit) && limit > 0, 'The Test System must report a positive ItemsPerMessage for ClearVariableMonitoring', { received: limit })
    t.note(`ItemsPerMessage(ClearVariableMonitoring) reported by the Test System: ${limit}`)

    const ids = Array.from({ length: limit + 1 }, (_, index) => index + 1)
    const validate = (request: Record<string, unknown>) => {
      t.assert(
        (request.id as number[]).length <= limit,
        `ClearVariableMonitoringRequest carries ${(request.id as number[]).length} ids, more than ItemsPerMessage (${limit})`,
        { expected: `at most ${limit} ids per request`, received: request.id },
      )
    }
    const respond = (request: Record<string, unknown>) => ({
      clearMonitoringResult: (request.id as number[]).map((id) => ({ id, status: 'NotFound' })),
    })
    // Two or more requests are expected. csmsCall registers the first expectation and fires the manual
    // action synchronously; the second expectation is registered right after, before the CSMS can answer.
    const first = t.csmsCall({
      step: '3-4',
      action: 'ClearVariableMonitoring',
      // Manual action: "clear more monitors than allowed in ItemsPerMessage" (ids need not exist).
      trigger: () => t.csms.sendAction('ClearVariableMonitoring', { id: ids }),
      validate,
      respond,
    })
    const second = t.station.expectCall('ClearVariableMonitoring', { step: '3-4', timeoutMs: 5000, validate, respond })
    first.catch(() => undefined)
    second.catch(() => undefined)
    await first
    t.note('First ClearVariableMonitoringRequest received; waiting for the second one (two or more are required).')
    await second
  },
})
