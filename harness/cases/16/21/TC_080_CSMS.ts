/**
 * TC_080_CSMS — Secure Firmware Update
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.3, Table 187, printed pages 162-164.
 * Feature profile: Security. Prerequisites: Firmware Management feature profile and a security
 * profile. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * SignedUpdateFirmware.req is asked for as described in _signedFirmware.ts; `<Configured Firmware
 * Download URL>`, `<Configured signature>` and `<Configured signingCertificate>` are the location of
 * the CSMS's verified copy and the signing evidence the operator prepared. "After step 2 and before
 * step 9" the Charge Point reports its connectors Unavailable (the CSMS must answer it, which every
 * StatusNotification.req step checks). Steps 13/15/17/19 may come in any order; they are sent in
 * the printed order.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { allConnectors } from '../15/_firmware.ts'
import { prepareSignedFirmware, requestSignedUpdateFirmware, signedFirmwareStatus } from './_signedFirmware.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_080_CSMS',
  title: 'Secure Firmware Update',
  profile: 'Security',
  versions: ['1.6'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    const firmware = await prepareSignedFirmware(t)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'SignedUpdateFirmware',
      trigger: () => requestSignedUpdateFirmware(t, firmware),
      validate: (request) => {
        const sent = (request.firmware ?? {}) as Json
        t.equal(sent.location, firmware.location, 'SignedUpdateFirmware.req firmware.location (<Configured Firmware Download URL>)')
        t.equal(sent.signature, firmware.signature, 'SignedUpdateFirmware.req firmware.signature (<Configured signature>)')
        t.equal(sent.signingCertificate, firmware.signingCertificate, 'SignedUpdateFirmware.req firmware.signingCertificate (<Configured signingCertificate>)')
      },
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId
    await signedFirmwareStatus(t, '3-4', 'Downloading', requestId)
    await signedFirmwareStatus(t, '5-6', 'Downloaded', requestId)
    await signedFirmwareStatus(t, '7-8', 'SignatureVerified', requestId)
    await allConnectors(t, '(after step 2, before step 9)', 'Unavailable')
    await signedFirmwareStatus(t, '9-10', 'Installing', requestId)
    await signedFirmwareStatus(t, '11-12', 'InstallRebooting', requestId)
    await t.step('13-14', 'The Charge Point reboots: BootNotification.req; BootNotification.conf', async () => {
      await t.station.disconnect()
      const reconnect = await t.station.connect()
      t.assert(reconnect.ok, 'The Central System must accept the reconnection of the Charge Point after the firmware reboot', {
        expected: 'HTTP 101',
        received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
      })
      await t.station.boot()
    })
    await t.step('15-16', 'SecurityEventNotification.req type FirmwareUpdated; SecurityEventNotification.conf', () =>
      t.station.send('SecurityEventNotification', { type: 'FirmwareUpdated', timestamp: t.station.now() }),
    )
    await allConnectors(t, '17-18', 'Available')
    await signedFirmwareStatus(t, '19-20', 'Installed', requestId)
  },
})
