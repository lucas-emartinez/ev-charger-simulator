/**
 * TC_064_CSMS — Data Transfer to a Central System
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.20.1, Table 178, printed page 155.
 * Feature profile: Core. Prerequisite: the Central System does not support DataTransfer for a
 * specific vendorId. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The vendorId is one no Central System knows. Step 2 allows Rejected, UnknownMessageId or
 * UnknownVendorId; Accepted "is allowed, but the vendor should be warned": it passes with a WARNING
 * note, which the run report counts and shows in the case table. The oneOf below lists every
 * DataTransfer status, so it cannot fail on its own (the schema already enforces it); the WARNING
 * is what tells Accepted apart.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

const VENDOR_ID = 'org.harness.unknown-vendor'
const MESSAGE_ID = 'HarnessProbe'

export default defineCase16({
  id: 'TC_064_CSMS',
  title: 'Data Transfer to a Central System',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', `DataTransfer.req with vendorId ${VENDOR_ID}; DataTransfer.conf`, async () => {
      const response = await t.station.send('DataTransfer', { vendorId: VENDOR_ID, messageId: MESSAGE_ID, data: 'conformance' })
      t.oneOf(response.status, ['Rejected', 'UnknownMessageId', 'UnknownVendorId', 'Accepted'], 'DataTransfer.conf status')
      if (response.status === 'Accepted') t.note('WARNING (Step 2 note of the script): the Central System answered Accepted to a DataTransfer.req of a vendorId it does not support')
    })
  },
})
