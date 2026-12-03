/**
 * TC_079_CSMS — Get Security Log
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.2, Table 186, printed pages 161-162.
 * Feature profile: Security. Prerequisite: the Central System supports a security profile.
 * Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The GetLog.req is asked for through the operator get_log command with logType SecurityLog and
 * `<Configured log location>`; the Central System chooses the requestId, which the
 * LogStatusNotification.req messages carry.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

const LOG_LOCATION = 'https://logs.harness.csms.test/upload'

export default defineCase16({
  id: 'TC_079_CSMS',
  title: 'Get Security Log',
  profile: 'Security',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetLog',
      trigger: () => t.csms.getLog('SecurityLog', LOG_LOCATION),
      validate: (request) => {
        t.equal(t.get(request, 'log.remoteLocation'), LOG_LOCATION, 'GetLog.req log.remoteLocation (<Configured log location>)')
        t.equal(request.logType, 'SecurityLog', 'GetLog.req logType')
      },
      respond: (request) => ({ status: 'Accepted', filename: `securitylog-${request.requestId}.log` }),
    })
    const requestId = call.payload.requestId as number
    await t.step('3-4', '[The Charge Point starts uploading the security log] LogStatusNotification.req Uploading; LogStatusNotification.conf', () =>
      t.station.send('LogStatusNotification', { status: 'Uploading', requestId }),
    )
    await t.step('5-6', '[The Charge Point has finished uploading the security log] LogStatusNotification.req Uploaded; LogStatusNotification.conf', () =>
      t.station.send('LogStatusNotification', { status: 'Uploaded', requestId }),
    )
  },
})
