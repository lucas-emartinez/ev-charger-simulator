/**
 * TC_L_04_CSMS — Secure Firmware Update - RevokedCertificate
 * OCPP 2.0.1 Edition 4 Part 6, use case L01. Requirement(s) L01.FR.01.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_04_CSMS',
  title: 'Secure Firmware Update - RevokedCertificate',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    const signing = configuredFirmwareSigning()
    await t.csmsCall({
      step: '1-2',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing }),
      respond: { status: 'RevokedCertificate' },
    })
  },
})
