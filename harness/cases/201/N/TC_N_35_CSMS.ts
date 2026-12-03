/**
 * TC_N_35_CSMS — Retrieve Log Information - Security Log - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 869. Use case N01. Requirements N/a.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * Memory State: "Charging Station has log information available" (the station answers Accepted and uploads).
 * Manual action through the operator command get_log with logType SecurityLog; the CSMS chooses the requestId.
 * Script note: step 6 says "The Test System responds with a LogStatusNotificationResponse" (typo); it is the CSMS
 * that responds, and it is what the case waits for.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_35_CSMS',
  title: 'Retrieve Log Information - Security Log - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetLog',
      trigger: () => t.csms.getLog('SecurityLog'),
      validate: (request) => t.equal(request.logType, 'SecurityLog', 'GetLogRequest.logType'),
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
