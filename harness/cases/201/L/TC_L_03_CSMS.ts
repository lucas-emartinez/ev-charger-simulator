/**
 * TC_L_03_CSMS — Secure Firmware Update - DownloadScheduled
 * OCPP 2.0.1 Edition 4 Part 6, use case L01. Requirement(s) L01.FR.01, L01.FR.11, L01.FR.15.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 * The retrieveDateTime is set to a few seconds ahead (the real time of the script is shortened).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware, waitUntil } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_03_CSMS',
  title: 'Secure Firmware Update - DownloadScheduled',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    const signing = configuredFirmwareSigning()
    // Prerequisite: the CSMS configuration firmware retrieveDateTime is set to a future dateTime.
    const retrieveDate = new Date(Date.now() + 4000)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing, retrieveDate }),
      validate: (request) => {
        const retrieveDateTime = t.get(request, 'firmware.retrieveDateTime') as string | undefined
        t.present(retrieveDateTime, 'UpdateFirmwareRequest.firmware.retrieveDateTime')
        t.assert(Date.parse(String(retrieveDateTime)) > Date.now(), 'UpdateFirmwareRequest.firmware.retrieveDateTime must be a dateTime in the future', { received: retrieveDateTime })
      },
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId as number
    const retrieveDateTime = t.get(call.payload, 'firmware.retrieveDateTime') as string
    await firmwareStatus(t, '3-4', 'DownloadScheduled', requestId)
    // Step 5 is executed after the retrieveDateTime of step 1 has been reached.
    await waitUntil(t, retrieveDateTime)
    await firmwareStatus(t, '5-6', 'Downloading', requestId)
    await firmwareStatus(t, '7-8', 'Downloaded', requestId)
    await firmwareStatus(t, '9-10', 'SignatureVerified', requestId)
    await firmwareStatus(t, '11-12', 'Installing', requestId)
    await firmwareStatus(t, '13-14', 'InstallRebooting', requestId)
    await rebootForFirmware(t, '15-16', '17-18')
    await firmwareStatus(t, '19-20', 'Installed', requestId)
  },
})
