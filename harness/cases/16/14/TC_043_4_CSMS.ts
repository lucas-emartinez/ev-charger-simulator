/**
 * TC_043_4_CSMS — Send Local Authorization List - Full
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.14.2, Table 154, printed page 133.
 * Feature profile: LocalAuthListManagement. Before: n/a (started from Booted, general
 * pre-conditions of 1.3). Prerequisite "at least 1 IdToken": the operator's registered card
 * `<Configured Valid IdTag>`.
 *
 * The SendLocalList.req is asked for through the operator's full-list endpoint with that card;
 * the list must contain it (an empty or missing Full list would pass "every entry has an idTagInfo"
 * while wiping the Charge Point's list).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { sendFullList, settleAfterBoot } from './_localList.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_043_4_CSMS',
  title: 'Send Local Authorization List - Full',
  profile: 'LocalAuthListManagement',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const automaticVersion = await settleAfterBoot(t)
    await sendFullList(t, automaticVersion, 'Accepted', (request) => {
      const entries = (request.localAuthorizationList as Json[] | undefined) ?? []
      // An empty Full list would wipe the list; the operator asked for a list with <Configured Valid IdTag>.
      t.assert(entries.some((entry) => entry.idTag === t.cfg.validIdTag), 'SendLocalList.req localAuthorizationList contains the IdToken the operator asked to send (<Configured Valid IdTag>)', {
        expected: [{ idTag: t.cfg.validIdTag, idTagInfo: '<present>' }],
        received: request.localAuthorizationList,
      })
      const missing = entries.filter((entry) => entry.idTagInfo === undefined).map((entry) => entry.idTag)
      t.assert(missing.length === 0, 'SendLocalList.req: all localAuthorizationList entries have an idTagInfo', { expected: 'idTagInfo on every entry', received: { withoutIdTagInfo: missing, entries } })
    })
  },
})
