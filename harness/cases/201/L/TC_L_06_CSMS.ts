/**
 * TC_L_06_CSMS — Secure Firmware Update - InvalidSignature
 * OCPP 2.0.1 Edition 4 Part 6, use case L01. Requirement(s) L01.FR.01, L01.FR.11.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_06_CSMS',
  title: 'Secure Firmware Update - InvalidSignature',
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
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId as number
    await firmwareStatus(t, '3-4', 'Downloading', requestId)
    await firmwareStatus(t, '5-6', 'Downloaded', requestId)
    await firmwareStatus(t, '7-8', 'InvalidSignature', requestId)
    await t.step('9-10', 'SecurityEventNotificationRequest with type InvalidFirmwareSignature; SecurityEventNotificationResponse', async () => {
      await t.station.send('SecurityEventNotification', { type: 'InvalidFirmwareSignature', timestamp: t.station.now() })
    })
  },
})
