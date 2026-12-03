/**
 * TC_L_10_CSMS — Secure Firmware Update - AcceptedCanceled
 * OCPP 2.0.1 Edition 4 Part 6, use case L01. Requirement(s) L01.FR.01, L01.FR.11, L01.FR.24.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 * Prerequisite: the CSMS can request a new firmware update while one is ongoing on the Charging Station.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_10_CSMS',
  title: 'Secure Firmware Update - AcceptedCanceled',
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
    const firstRequestId = first.payload.requestId as number
    await firmwareStatus(t, '3-4', 'Downloading', firstRequestId)
    // Step 5-6: the CSMS requests a new firmware update while the first one is still ongoing.
    const second = await t.csmsCall({
      step: '5-6',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing }),
      respond: { status: 'AcceptedCanceled' },
    })
    const requestId = second.payload.requestId as number
    await firmwareStatus(t, '7-8', 'Downloading', requestId)
    await firmwareStatus(t, '9-10', 'Downloaded', requestId)
    await firmwareStatus(t, '11-12', 'SignatureVerified', requestId)
    await firmwareStatus(t, '13-14', 'Installing', requestId)
    await firmwareStatus(t, '15-16', 'InstallRebooting', requestId)
    await rebootForFirmware(t, '17-18', '19-20')
    await firmwareStatus(t, '21-22', 'Installed', requestId)
  },
})
