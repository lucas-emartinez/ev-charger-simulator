/**
 * TC_L_01_CSMS — Secure Firmware Update - Installation successful
 * OCPP 2.0.1 Edition 4 Part 6, use case L01. Requirement(s) L01.FR.01, L01.FR.11, L01.FR.15.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_01_CSMS',
  title: 'Secure Firmware Update - Installation successful',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    const signing = configuredFirmwareSigning()
    const call = await t.csmsCall({
      step: '1-2',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing }),
      validate: (request) => {
        t.equal(t.get(request, 'firmware.signingCertificate'), signing.signingCertificate, 'UpdateFirmwareRequest.firmware.signingCertificate')
        t.equal(t.get(request, 'firmware.signature'), signing.signature, 'UpdateFirmwareRequest.firmware.signature')
      },
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId as number
    await firmwareStatus(t, '3-4', 'Downloading', requestId)
    await firmwareStatus(t, '5-6', 'Downloaded', requestId)
    await firmwareStatus(t, '7-8', 'SignatureVerified', requestId)
    await firmwareStatus(t, '9-10', 'Installing', requestId)
    await firmwareStatus(t, '11-12', 'InstallRebooting', requestId)
    await rebootForFirmware(t, '13-14', '15-16')
    await firmwareStatus(t, '17-18', 'Installed', requestId)
  },
})
