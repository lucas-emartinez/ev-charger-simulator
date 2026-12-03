/**
 * TC_D_02_CSMS — Send Local Authorization List - Differential Update
 * OCPP 2.0.1 Edition 4 Part 6, printed page 675. Use case D01. Requirements D01_FR_01, D01_FR_06, D01_FR_18.
 * Manual Action: request the CSMS to send a Differential list with some idTokens (POST /local-auth/{id}/add).
 * The official "Before" is N/a although the CSMS must address a connected station: the station is Booted first.
 * Step 1-2 (GetLocalListVersion) is optional and not part of the validations; the engine answers it if the CSMS sends it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { bootAndSettleLocalList, differentialWhenSynced, localListEntries } from './_support.ts'

export default defineCase({
  id: 'TC_D_02_CSMS',
  title: 'Send Local Authorization List - Differential Update',
  profile: 'Local Authorization List Management',
  versions: ['2.0.1'],
  async run(t) {
    await bootAndSettleLocalList(t)
    const configuredVersion = t.station.model.localList.version
    const token = { idToken: `D${t.cfg.validIdToken.idToken.slice(1)}`, type: 'ISO14443' }
    await t.csmsCall({
      step: '3-4',
      action: 'SendLocalList',
      match: (request) => request.updateType === 'Differential',
      trigger: async () => {
        const response = await differentialWhenSynced(t, 'add', { id_token: token.idToken, token_type: token.type })
        if (!response.ok) t.fail('The CSMS refused to send a Differential Local Authorization List', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
      },
      validate: (request) => {
        t.equal(request.updateType, 'Differential', 'SendLocalListRequest.updateType')
        t.assert(typeof request.versionNumber === 'number' && request.versionNumber > configuredVersion, 'SendLocalListRequest.versionNumber must be bigger than the version configured in the Test System', { expected: `> ${configuredVersion}`, received: request.versionNumber })
        t.assert(localListEntries(request).length > 0, 'SendLocalListRequest.localAuthorizationList must not be empty', { expected: 'not empty', received: request.localAuthorizationList })
      },
      respond: { status: 'Accepted' },
    })
  },
})
