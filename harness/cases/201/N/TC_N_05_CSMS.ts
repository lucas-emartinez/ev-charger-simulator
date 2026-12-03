/**
 * TC_N_05_CSMS — Set Monitoring Base - success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 851. Use case N03. Requirements N03.FR.03, .04, .05.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_05_CSMS',
  title: 'Set Monitoring Base - success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    for (const [step, base] of [
      ['1-2', 'All'],
      ['3-4', 'FactoryDefault'],
      ['5-6', 'HardWiredOnly'],
    ] as const) {
      await t.csmsCall({
        step,
        action: 'SetMonitoringBase',
        // Manual action: "Instruct CSMS to set a monitoring base of <base>".
        trigger: () => t.csms.sendAction('SetMonitoringBase', { monitoringBase: base }),
        validate: (request) => t.equal(request.monitoringBase, base, 'SetMonitoringBaseRequest.monitoringBase'),
        respond: { status: 'Accepted' },
      })
    }
  },
})
