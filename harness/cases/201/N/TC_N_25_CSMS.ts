/**
 * TC_N_25_CSMS — Retrieve Log Information - Diagnostics Log - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 859. Use case N01. Requirements N/a.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the GetLog request is provoked through the operator endpoint
 * (command get_diagnostics, which produces logType DiagnosticsLog).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { operatorGetLog } from './n-common.ts'

export default defineCase({
  id: 'TC_N_25_CSMS',
  title: 'Retrieve Log Information - Diagnostics Log - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetLog',
      trigger: () => operatorGetLog(t),
      validate: (request) => t.equal(request.logType, 'DiagnosticsLog', 'GetLogRequest.logType'),
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId as number
    await t.step('3-4', 'LogStatusNotificationRequest Uploading (same requestId); CSMS responds with LogStatusNotificationResponse', () =>
      t.station.send('LogStatusNotification', { status: 'Uploading', requestId }),
    )
    await t.step('5-6', 'LogStatusNotificationRequest Uploaded (same requestId); CSMS responds with LogStatusNotificationResponse', () =>
      t.station.send('LogStatusNotification', { status: 'Uploaded', requestId }),
    )
  },
})
