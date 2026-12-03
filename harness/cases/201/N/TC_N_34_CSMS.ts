/**
 * TC_N_34_CSMS — Retrieve Log Information - Rejected
 * OCPP 2.0.1 Edition 4 Part 6, printed page 868. Use case N01. Requirements N/a.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the GetLog request is provoked through the operator endpoint
 * (command get_diagnostics, which produces logType DiagnosticsLog).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { operatorGetLog } from './n-common.ts'

export default defineCase({
  id: 'TC_N_34_CSMS',
  title: 'Retrieve Log Information - Rejected',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetLog',
      trigger: () => operatorGetLog(t),
      respond: { status: 'Rejected' },
    })
  },
})
