/**
 * TC_D_03_CSMS — Send Local Authorization List - Differential Remove
 * OCPP 2.0.1 Edition 4 Part 6, printed page 676. Use case D01. Requirements D01_FR_01, D01_FR_06, D01_FR_18, D01_FR_17.
 * Manual Action: request the CSMS to send a Differential list with AuthorizationData elements without idTokenInfo
 * (POST /local-auth/{id}/remove). The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { bootAndSettleLocalList, differentialWhenSynced, localListEntries } from './_support.ts'

export default defineCase({
  id: 'TC_D_03_CSMS',
  title: 'Send Local Authorization List - Differential Remove',
  profile: 'Local Authorization List Management',
  versions: ['2.0.1'],
  async run(t) {
    await bootAndSettleLocalList(t)
    const configuredVersion = t.station.model.localList.version
    await t.csmsCall({
      step: '1-2',
      action: 'SendLocalList',
      match: (request) => request.updateType === 'Differential',
      trigger: async () => {
        const response = await differentialWhenSynced(t, 'remove', { id_token: t.cfg.validIdToken.idToken })
        if (!response.ok) t.fail('The CSMS refused to send a Differential Local Authorization List with removals', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
      },
      validate: (request) => {
        t.equal(request.updateType, 'Differential', 'SendLocalListRequest.updateType')
        t.assert(typeof request.versionNumber === 'number' && request.versionNumber > configuredVersion, 'SendLocalListRequest.versionNumber must be bigger than the version configured in the Test System', { expected: `> ${configuredVersion}`, received: request.versionNumber })
        const list = localListEntries(request)
        t.assert(list.length > 0, 'SendLocalListRequest.localAuthorizationList must contain AuthorizationData elements', { expected: 'not empty', received: request.localAuthorizationList })
        list.forEach((entry, n) => t.absent(entry.idTokenInfo, `SendLocalListRequest.localAuthorizationList[${n}].idTokenInfo`))
        // Observation, not a verdict (the script does not validate it): a station matches list entries by idToken AND type.
        list.forEach((entry) => {
          const type = (entry.idToken as { type?: string } | undefined)?.type
          if (type !== t.cfg.validIdToken.type) t.note(`OBSERVATION: the removal entry carries idToken.type ${type}, but the token was sent in the Full list with type ${t.cfg.validIdToken.type}`)
        })
      },
      respond: { status: 'Accepted' },
    })
  },
})
