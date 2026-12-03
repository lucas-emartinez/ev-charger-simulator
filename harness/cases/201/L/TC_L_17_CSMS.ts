/**
 * TC_L_17_CSMS — Publish Firmware - Published
 * OCPP 2.0.1 Edition 4 Part 6, use case L03. Requirement N/a.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 *
 * Manual action through the operator command publish_firmware (location and MD5 checksum); the
 * CSMS chooses the requestId and the status notifications carry it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_L_17_CSMS',
  title: 'Publish Firmware - Published',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // <Configured firmware_location> and the MD5 checksum of the firmware it serves.
    const location = 'https://firmware.harness.example/published/firmware.bin'
    const checksum = 'd41d8cd98f00b204e9800998ecf8427e'
    const call = await t.csmsCall({
      step: '1-2',
      action: 'PublishFirmware',
      trigger: () => t.csms.publishFirmware(location, checksum),
      validate: (request) => {
        t.equal(request.location, location, 'PublishFirmwareRequest.location')
      },
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId as number
    await t.step('3-4', 'PublishFirmwareStatusNotificationRequest with status Downloading; PublishFirmwareStatusNotificationResponse', async () => {
      await t.station.send('PublishFirmwareStatusNotification', { status: 'Downloading', requestId })
    })
    await t.step('5-6', 'PublishFirmwareStatusNotificationRequest with status Downloaded; PublishFirmwareStatusNotificationResponse', async () => {
      await t.station.send('PublishFirmwareStatusNotification', { status: 'Downloaded', requestId })
    })
    await t.step('7-8', 'PublishFirmwareStatusNotificationRequest with status ChecksumVerified; PublishFirmwareStatusNotificationResponse', async () => {
      await t.station.send('PublishFirmwareStatusNotification', { status: 'ChecksumVerified', requestId })
    })
    await t.step('9-10', 'PublishFirmwareStatusNotificationRequest with status Published and location; PublishFirmwareStatusNotificationResponse', async () => {
      await t.station.send('PublishFirmwareStatusNotification', { status: 'Published', requestId, location: [location] })
    })
  },
})
