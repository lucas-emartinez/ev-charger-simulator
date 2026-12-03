/**
 * TC_B_44_CSMS — Set new NetworkConnectionProfile - Failed
 * OCPP 2.0.1 Edition 4 Part 6, printed page 655. Use case B09. Requirement B09.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * The script names "<Configured configurationSlot / messageTimeout / ocppCsmsUrl / ocppInterface / securityProfile>":
 * the Test System configuration below uses slot 2, 30 s, the CSMS's own OCPP URL, Wired0 and the station's security profile.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_44_CSMS',
  title: 'Set new NetworkConnectionProfile - Failed',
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
 
      },
      respond: { status: 'Failed' },
    })
  },
})
