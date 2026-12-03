/**
 * TC_D_09_CSMS — Get Local List Version - No list available
 * OCPP 2.0.1 Edition 4 Part 6, printed page 679. Use case D02.
 * Manual Action: request the CSMS to get the Local Authorization List version (GET /local-auth/{id}/version).
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it. The script dictates versionNumber 0.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_D_09_CSMS',
  title: 'Get Local List Version - No list available',
  profile: 'Local Authorization List Management',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetLocalListVersion',
      trigger: async () => {
        const response = await t.csms.rest('GET', `/api/v1/local-auth/${t.csms.station.chargerId}/version`)
        if (!response.ok) t.fail('The CSMS refused to request the Local Authorization List version', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
      },
      respond: { versionNumber: 0 },
    })
  },
})
