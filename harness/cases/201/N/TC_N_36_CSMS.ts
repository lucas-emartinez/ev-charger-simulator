/**
 * TC_N_36_CSMS — Retrieve Log Information - Second Request
 * OCPP 2.0.1 Edition 4 Part 6, printed page 870. Use case N01. Requirements N/a.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action lines: both GetLog requests (steps 1 and 5) are provoked through the
 * operator endpoint (command get_diagnostics, which produces logType DiagnosticsLog).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { operatorGetLog } from './n-common.ts'

export default defineCase({
  id: 'TC_N_36_CSMS',
  title: 'Retrieve Log Information - Second Request',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const first = await t.csmsCall({
      step: '1-2',
      action: 'GetLog',
      trigger: () => operatorGetLog(t),
      respond: { status: 'Accepted' },
    })
    const firstId = first.payload.requestId as number
    await t.step('3-4', 'LogStatusNotificationRequest Uploading (requestId of step 1); CSMS responds', () =>
      t.station.send('LogStatusNotification', { status: 'Uploading', requestId: firstId }),
    )
    const second = await t.csmsCall({
      step: '5-6',
      action: 'GetLog',
      trigger: () => operatorGetLog(t),
      respond: { status: 'AcceptedCanceled' },
    })
    const secondId = second.payload.requestId as number
    await t.step('7-8', 'LogStatusNotificationRequest AcceptedCanceled (requestId of step 1); CSMS responds', () =>
      t.station.send('LogStatusNotification', { status: 'AcceptedCanceled', requestId: firstId }),
    )
    await t.step('9-10', 'LogStatusNotificationRequest Uploading (requestId of step 5); CSMS responds', () =>
      t.station.send('LogStatusNotification', { status: 'Uploading', requestId: secondId }),
    )
    await t.step('11-12', 'LogStatusNotificationRequest Uploaded (requestId of step 5); CSMS responds', () =>
      t.station.send('LogStatusNotification', { status: 'Uploaded', requestId: secondId }),
    )
  },
})
