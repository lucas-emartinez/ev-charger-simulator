/**
 * TC_D_04_CSMS — Send Local Authorization List - Full with empy list
 * OCPP 2.0.1 Edition 4 Part 6, printed page 677. Use case D01. Requirements D01_FR_01, D01_FR_06, D01_FR_18.
 * Manual Action: request the CSMS to send a Full list without AuthorizationData elements (POST /local-auth/{id}/list with no entries).
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { bootAndSettleLocalList, localListEntries } from './_support.ts'

export default defineCase({
  id: 'TC_D_04_CSMS',
  title: 'Send Local Authorization List - Full with empy list',
  profile: 'Local Authorization List Management',
  versions: ['2.0.1'],
  async run(t) {
    await bootAndSettleLocalList(t)
    await t.csmsCall({
      step: '1-2',
      action: 'SendLocalList',
      match: (request) => request.updateType === 'Full' && localListEntries(request).length === 0,
      trigger: async () => {
        const response = await t.csms.rest('POST', `/api/v1/local-auth/${t.csms.station.chargerId}/list`, { entries: [] })
        if (!response.ok) t.fail('The CSMS refused to send an empty Full Local Authorization List', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
      },
      validate: (request) => {
        t.equal(request.updateType, 'Full', 'SendLocalListRequest.updateType')
        t.assert(localListEntries(request).length === 0, 'SendLocalListRequest.localAuthorizationList must be empty', { expected: 'empty', received: request.localAuthorizationList })
      },
      respond: { status: 'Accepted' },
    })
  },
})
