/**
 * TC_043_1_CSMS — Send Local Authorization List - NotSupported
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.14.2, Table 152, printed page 133.
 * Feature profile: LocalAuthListManagement. Before: n/a (started from Booted, general
 * pre-conditions of 1.3).
 *
 * The SendLocalList.req is asked for through the operator's full-list endpoint; the Test System
 * answers NotSupported. The expected result ("able to receive a NotSupported response") has no tool
 * validation; the operator's REST outcome is left as a note.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { sendFullList, settleAfterBoot } from './_localList.ts'

export default defineCase16({
  id: 'TC_043_1_CSMS',
  title: 'Send Local Authorization List - NotSupported',
  profile: 'LocalAuthListManagement',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const automaticVersion = await settleAfterBoot(t)
    await sendFullList(t, automaticVersion, 'NotSupported')
  },
})
