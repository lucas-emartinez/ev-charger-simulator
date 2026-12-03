/**
 * TC_B_42_CSMS — Set new NetworkConnectionProfile - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 654. Use case B09. Requirement B09.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * The script names "<Configured configurationSlot / messageTimeout / ocppCsmsUrl / ocppInterface / securityProfile>":
 * the Test System configuration below uses slot 2, 30 s, the CSMS's own OCPP URL, Wired0 and the station's security profile.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_42_CSMS',
  title: 'Set new NetworkConnectionProfile - Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const configured = {
      configurationSlot: 2,
      messageTimeout: 30,
      ocppCsmsUrl: `${t.station.connection.wsUrl}/${t.station.id}`,
      ocppInterface: 'Wired0',
      securityProfile: t.station.connection.securityProfile,
    }
    await t.csmsCall({
      step: '1-2',
      action: 'SetNetworkProfile',
      trigger: () =>
        t.csms.setNetworkProfile(configured.configurationSlot, {
            ocppVersion: 'OCPP20',
            ocppTransport: 'JSON',
            ocppCsmsUrl: configured.ocppCsmsUrl,
            messageTimeout: configured.messageTimeout,
            securityProfile: configured.securityProfile,
            ocppInterface: configured.ocppInterface,
          }),
      validate: (request) => {
        t.equal(request.configurationSlot, configured.configurationSlot, 'SetNetworkProfileRequest.configurationSlot')
        t.equal(t.get(request, 'connectionData.messageTimeout'), configured.messageTimeout, 'SetNetworkProfileRequest.connectionData.messageTimeout')
        t.equal(t.get(request, 'connectionData.ocppCsmsUrl'), configured.ocppCsmsUrl, 'SetNetworkProfileRequest.connectionData.ocppCsmsUrl')
        t.equal(t.get(request, 'connectionData.ocppInterface'), configured.ocppInterface, 'SetNetworkProfileRequest.connectionData.ocppInterface')
        t.equal(t.get(request, 'connectionData.ocppTransport'), 'JSON', 'SetNetworkProfileRequest.connectionData.ocppTransport')
        t.equal(t.get(request, 'connectionData.ocppVersion'), 'OCPP20', 'SetNetworkProfileRequest.connectionData.ocppVersion')
        t.equal(t.get(request, 'connectionData.securityProfile'), configured.securityProfile, 'SetNetworkProfileRequest.connectionData.securityProfile') 
      },
      respond: { status: 'Accepted' },
    })
  },
})
