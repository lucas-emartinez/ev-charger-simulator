/**
 * TC_L_11_CSMS — Secure Firmware Update - Unable to cancel
 * OCPP 2.0.1 Edition 4 Part 6, use case L01. Requirement(s) L01.FR.01, L01.FR.11, L01.FR.27.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 * Prerequisite: the CSMS can request a new firmware update while one is ongoing on the Charging Station.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_11_CSMS',
  title: 'Secure Firmware Update - Unable to cancel',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    const signing = configuredFirmwareSigning()
    const first = await t.csmsCall({
      step: '1-2',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing }),
      respond: { status: 'Accepted' },
    })
    const requestId = first.payload.requestId as number
    await firmwareStatus(t, '3-4', 'Downloading', requestId)
    // Step 5-6: the CSMS requests a new firmware update while the first one is ongoing; the Test System rejects it.
    await t.csmsCall({
      step: '5-6',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing }),
      respond: { status: 'Rejected' },
    })
    await firmwareStatus(t, '7-8', 'Downloaded', requestId)
    await firmwareStatus(t, '9-10', 'SignatureVerified', requestId)
    await firmwareStatus(t, '11-12', 'Installing', requestId)
    await firmwareStatus(t, '13-14', 'InstallRebooting', requestId)
    await rebootForFirmware(t, '15-16', '17-18')
    await firmwareStatus(t, '19-20', 'Installed', requestId)
  },
})
