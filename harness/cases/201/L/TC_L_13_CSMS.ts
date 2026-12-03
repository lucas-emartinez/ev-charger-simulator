/**
 * TC_L_13_CSMS — Secure Firmware Update - Unable to download/install firmware with ongoing transaction - AllowNewSessionsPendingFirmwareUpdate is false
 * OCPP 2.0.1 Edition 4 Part 6, use case L01 (see catalog for the requirement list).
 * Before: State is EnergyTransferStarted.
 *
 * The station has two EVSEs so that step 5 ("all connectors that don't have a running
 * transaction") is not vacuous: EVSE 1 carries the transaction, EVSE 2 goes Unavailable.
 * The retrieveDateTime is set a few seconds ahead so that step 10 comes after steps 7-9.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredFirmwareSigning, firmwareStatus, rebootForFirmware, requestUpdateFirmware, waitUntil } from './_firmware.ts'

export default defineCase({
  id: 'TC_L_13_CSMS',
  title: 'Secure Firmware Update - Unable to download/install firmware with ongoing transaction - AllowNewSessionsPendingFirmwareUpdate is false',
  profile: 'Firmware Management',
  versions: ['2.0.1'],
  firmwareSource: true,
  before: 'EnergyTransferStarted',
  station: { evses: 2, connectorsPerEvse: 1 },
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    const signing = configuredFirmwareSigning()
    const retrieveDate = new Date(Date.now() + 8000)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'UpdateFirmware',
      trigger: () => requestUpdateFirmware(t, { signing, retrieveDate }),
      validate: (request) => {
        t.equal(t.get(request, 'firmware.signingCertificate'), signing.signingCertificate, 'UpdateFirmwareRequest.firmware.signingCertificate')
      },
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId as number
    const retrieveDateTime = t.get(call.payload, 'firmware.retrieveDateTime') as string
    await firmwareStatus(t, '3-4', 'DownloadScheduled', requestId)
    await t.step('5-6', 'Connectors without a running transaction go Unavailable; the CSMS responds accordingly', async () => {
      for (const evse of t.station.model.evses) {
        if (t.station.ongoingTransaction(evse.id)) continue
        for (const connector of evse.connectors) await t.station.notifyConnectorStatus(evse.id, connector.id, 'Unavailable')
      }
    })
    await t.step(7, 'Execute Reusable State StopAuthorized (after the configured transaction duration)', () => t.state.stopAuthorized())
    await t.step(8, 'Execute Reusable State EVConnectedPostSession', () => t.state.evConnectedPostSession())
    await t.step(9, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
    // Step 10 is executed after the retrieveDateTime of step 1 has been reached.
    await waitUntil(t, retrieveDateTime)
    await firmwareStatus(t, '10-11', 'Downloading', requestId)
    await firmwareStatus(t, '12-13', 'Downloaded', requestId)
    await firmwareStatus(t, '14-15', 'SignatureVerified', requestId)
    await firmwareStatus(t, '16-17', 'Installing', requestId)
    await firmwareStatus(t, '18-19', 'InstallRebooting', requestId)
    await rebootForFirmware(t, '20-21', '22-23')
    await firmwareStatus(t, '24-25', 'Installed', requestId)
  },
})
