/**
 * TC_043_5_CSMS — Send Local Authorization List - Differential
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.14.2, Table 155, printed page 134.
 * Feature profile: LocalAuthListManagement. Before: n/a (started from Booted, general
 * pre-conditions of 1.3). Prerequisite "at least 1 IdToken": the operator's registered card.
 *
 * Memory state "Set the initial local authorization list using update type full": the operator's
 * full-list endpoint, answered by the Charge Point as a conformant one (Accepted, the list and its
 * version stored). Steps 1-2 (optional in the script) are asked for through the version endpoint;
 * the Test System answers the listVersion the Central System provided. Manual action: the
 * operator adds `<Configured Valid IdTag 2>` (not part of the list) with the differential
 * endpoint.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { afterAutomatic, getLocalListVersion, settleAfterBoot } from './_localList.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_043_5_CSMS',
  title: 'Send Local Authorization List - Differential',
  profile: 'LocalAuthListManagement',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const automaticVersion = await settleAfterBoot(t)
    const later = afterAutomatic(automaticVersion)
    await t.step('Memory state', 'Set the initial local authorization list using update type Full', async () => {
      const initial = t.station.expectCall('SendLocalList', { match: (request) => request.updateType === 'Full' && later(request) })
      initial.catch(() => undefined)
      const rest = await t.csms.sendLocalListFull([{ idTag: t.cfg.validIdTag }])
      await initial
      t.note(`Operator POST /local-auth/{id}/list answered HTTP ${rest.status} ${JSON.stringify(rest.body)}`)
    })
    const initialVersion = t.station.model.localList.version
    // Step 2 validation: listVersion is <Provided listVersion by Central System>.
    await getLocalListVersion(t, initialVersion)
    const newIdTag = t.cfg.validIdTag2
    t.assert(!t.station.model.localList.entries.has(newIdTag), `${newIdTag} must not already be part of the list`)
    let rest: Awaited<ReturnType<typeof t.csms.addLocalListEntry>> | undefined
    await t.csmsCall({
      step: '3-4',
      action: 'SendLocalList',
      trigger: async () => {
        rest = await t.csms.addLocalListEntry(newIdTag)
      },
      validate: (request) => {
        t.equal(request.updateType, 'Differential', 'SendLocalList.req updateType')
        const entries = (request.localAuthorizationList as Json[] | undefined) ?? []
        t.assert(entries.length === 1 && entries[0].idTag === newIdTag && entries[0].idTagInfo !== undefined, 'SendLocalList.req localAuthorizationList contains only the specified idToken, including an idTagInfo', {
          expected: [{ idTag: newIdTag, idTagInfo: '<present>' }],
          received: entries,
        })
        t.assert(typeof request.listVersion === 'number' && request.listVersion > initialVersion, 'SendLocalList.req versionNumber (listVersion) greater than the initial listVersion', {
          expected: `> ${initialVersion}`,
          received: request.listVersion,
        })
      },
      respond: { status: 'Accepted' },
    })
    t.note(`Operator POST /local-auth/{id}/add answered HTTP ${rest?.status} ${JSON.stringify(rest?.body)}`)
  },
})
