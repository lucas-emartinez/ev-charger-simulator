/**
 * TC_P_02_CSMS — Data Transfer to the CSMS - Rejected / Unknown VendorId / Unknown MessageId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 901. Use case P02. Requirements P02.FR.06, P02.FR.07.
 * Official Before is N/a; the station is Booted first (a CSMS only accepts traffic from a booted station).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_P_02_CSMS',
  title: 'Data Transfer to the CSMS - Rejected / Unknown VendorId / Unknown MessageId',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'DataTransferRequest with an unconfigured vendorId and messageId; DataTransferResponse', async () => {
      const response = await t.station.send('DataTransfer', { vendorId: 'UnknownVendor.Harness', messageId: 'UnknownMessage' })
      t.oneOf(response.status, ['UnknownVendorId', 'UnknownMessageId', 'Rejected'], 'DataTransferResponse.status')
    })
  },
})
