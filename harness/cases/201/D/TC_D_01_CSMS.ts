/**
 * TC_D_01_CSMS — Send Local Authorization List - Full
 * OCPP 2.0.1 Edition 4 Part 6, printed page 674. Use case D01. Requirements D01_FR_01, D01_FR_06, D01_FR_18.
 * No manual action and no Before in the script: the CSMS sends the list on its own. The expectation for
 * the SendLocalListRequest is registered before the station boots (the CSMS sends it right after BootNotification).
 * Step 1-2 (GetLocalListVersion) is optional: if the CSMS sends it, the engine answers with the station's list version.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_D_01_CSMS',
  title: 'Send Local Authorization List - Full',
  profile: 'Local Authorization List Management',
  versions: ['2.0.1'],
  async run(t) {
    const pending = t.station.expectCall('SendLocalList', {
      step: 3,
      match: (request) => request.updateType === 'Full',
      validate: (request) => {
        t.equal(request.updateType, 'Full', 'SendLocalListRequest.updateType')
        t.assert(typeof request.versionNumber === 'number' && request.versionNumber > 0, 'SendLocalListRequest.versionNumber must be bigger than 0', { expected: '> 0', received: request.versionNumber })
        const list = request.localAuthorizationList as Array<Record<string, unknown>> | undefined
        t.assert(Array.isArray(list) && list.length > 0, 'SendLocalListRequest.localAuthorizationList must not be empty', { expected: 'not empty', received: list })
        list?.forEach((entry, n) => {
          t.assert(entry.idTokenInfo !== undefined && Object.keys(entry.idTokenInfo as object).length > 0, `SendLocalListRequest.localAuthorizationList[${n}].idTokenInfo must not be empty`, { expected: 'not empty', received: entry.idTokenInfo })
        })
      },
      respond: { status: 'Accepted' }, // step 4
    })
    // The station powers up; this is how the CSMS learns it is there and starts sending.
    await t.state.booted()
    await t.step('3-4', 'CSMS sends SendLocalListRequest (Full); Test System responds Accepted', async () => {
      await pending
    })
  },
})
