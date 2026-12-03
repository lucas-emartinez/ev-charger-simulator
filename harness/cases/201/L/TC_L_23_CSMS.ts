/**
 * TC_L_23_CSMS — Unpublish Firmware - Download Ongoing
 * OCPP 2.0.1 Edition 4 Part 6, use case L04. Requirement N/a.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 *
 * Manual action through the operator command unpublish_firmware (MD5 checksum).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_L_23_CSMS',
  title: 'Unpublish Firmware - Download Ongoing',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'UnpublishFirmware',
      trigger: () => t.csms.unpublishFirmware('d41d8cd98f00b204e9800998ecf8427e'),
      respond: { status: 'DownloadOngoing' },
    })
  },
})
