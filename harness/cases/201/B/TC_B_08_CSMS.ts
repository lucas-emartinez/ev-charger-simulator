/**
 * TC_B_08_CSMS — Get Variables - limit to maximum number of values
 * OCPP 2.0.1 Edition 4 Part 6, printed page 639. Use case B06. Requirement B06.FR.05.
 * The official "Before" is N/a; the station is Booted first. Configuration State: the station
 * reports DeviceDataCtrlr.ItemsPerMessage[GetVariables] = 4 (the engine's device model default,
 * checked below before the manual action).
 * "The station reports" the limit: before the manual action the case waits (up to 10 s, no
 * assertion) until the CSMS device model holds that reported value, i.e. until the CSMS has
 * processed the FullInventory report it requests by itself after the boot. Otherwise the manual
 * action would race the report on a freshly booted station, which the official script does
 * not intend. The tool validations are unchanged.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getVariableValue } from '../../../src/station/model.ts'

type Entry = { attributeType?: string; component?: { name?: string }; variable?: { name?: string; instance?: string } }

const LIMIT = 4
const WANTED = [
  'DeviceDataCtrlr.ItemsPerMessage[GetReport]',
  'DeviceDataCtrlr.ItemsPerMessage[GetVariables]',
  'DeviceDataCtrlr.BytesPerMessage[GetReport]',
  'DeviceDataCtrlr.BytesPerMessage[GetVariables]',
  'AuthCtrlr.AuthorizeRemoteStart',
]
const key = (entry: Entry) => `${entry.component?.name}.${entry.variable?.name}${entry.variable?.instance ? `[${entry.variable.instance}]` : ''}`
const isOurs = (request: Record<string, unknown>) => (request.getVariableData as Entry[]).some((entry) => WANTED.includes(key(entry)))

export default defineCase({
  id: 'TC_B_08_CSMS',
  title: 'Get Variables - limit to maximum number of values',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    t.equal(getVariableValue(t.station.model, 'DeviceDataCtrlr', 'ItemsPerMessage', 'GetVariables'), String(LIMIT), 'Configuration State: DeviceDataCtrlr.ItemsPerMessage[GetVariables]')
    const reported = async () => {
      const model = (await t.csms.deviceModel()) as { variables?: Array<Record<string, unknown>> } | undefined
      return (model?.variables ?? []).some(
        (v) => String(v.component_name).toLowerCase() === 'devicedatactrlr' && v.variable_name === 'ItemsPerMessage' && v.variable_instance === 'GetVariables' && v.attribute_type === 'Actual',
      )
    }
    const deadline = Date.now() + 10_000
    while (!(await reported()) && Date.now() < deadline) await t.sleep(200)
    t.note((await reported())
      ? 'Configuration State: the CSMS device model holds the reported DeviceDataCtrlr.ItemsPerMessage[GetVariables].'
      : 'Configuration State: after 10 s the CSMS device model still lacks DeviceDataCtrlr.ItemsPerMessage[GetVariables].')

    const validateOne = (request: Record<string, unknown>) => {
      const data = request.getVariableData as Entry[]
      t.assert(data.length <= LIMIT, `A GetVariablesRequest must carry at most ${LIMIT} variables (ItemsPerMessage[GetVariables])`, {
        expected: `<= ${LIMIT} items`,
        received: `${data.length} items: ${data.map(key).join(', ')}`,
      })
      for (const entry of data) {
        t.assert(WANTED.includes(key(entry)), `Unexpected variable ${key(entry)} in the GetVariablesRequest`, { expected: WANTED, received: key(entry) })
      }
    }

    // Both requests may arrive back to back: the second expectation is registered right after the
    // first one (inside the trigger, before the REST call), so they are served in order.
    let second: Promise<{ payload: Record<string, unknown> }> | undefined
    let first
    try {
      first = await t.csmsCall({
        step: '1-2',
        action: 'GetVariables',
        trigger: () => {
          second = t.station.expectCall('GetVariables', { step: '1-2', match: isOurs, validate: validateOne })
          return t.csms.getVariables([
            { component: 'DeviceDataCtrlr', variable: 'ItemsPerMessage', instance: 'GetReport' },
            { component: 'DeviceDataCtrlr', variable: 'ItemsPerMessage', instance: 'GetVariables' },
            { component: 'DeviceDataCtrlr', variable: 'BytesPerMessage', instance: 'GetReport' },
            { component: 'DeviceDataCtrlr', variable: 'BytesPerMessage', instance: 'GetVariables' },
            { component: 'AuthCtrlr', variable: 'AuthorizeRemoteStart' },
          ])
        },
        match: isOurs,
        validate: validateOne,
      })
    } catch (error) {
      t.station.cancelExpectation('GetVariables')
      throw error
    }
    const other = await (second as Promise<{ payload: Record<string, unknown> }>)
    const sizes = [first.payload, other.payload].map((request) => (request.getVariableData as Entry[]).length).sort()
    t.equal(sizes, [1, 4], 'sizes of the two GetVariablesRequest messages (4 variables and 1 variable)')
    const requested = [...(first.payload.getVariableData as Entry[]), ...(other.payload.getVariableData as Entry[])].map(key).sort()
    t.equal(requested, [...WANTED].sort(), 'union of the variables requested')
  },
})
