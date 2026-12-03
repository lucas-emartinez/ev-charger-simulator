/**
 * TC_A_11_CSMS — Update Charging Station Certificate by request of CSMS - Success - Charging Station Certificate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 623 (PDF 625). Use cases A02, F06.
 * Requirements A02.FR.11, A02.FR.14, F06.FR.01. Prerequisite: the CSMS supports security profile 3.
 *
 * Runs on `sp3` with profile 3 and a standing operator for which the CSMS has a certificate
 * issuer (pkiIssuer: the product reads its issuers per operator at startup). Official "Before"
 * is N/a; the reusable state starts with a CSMS request, so the station is connected and booted
 * first with its configured client certificate.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_A_11_CSMS',
  title: 'Update Charging Station Certificate by request of CSMS - Success - Charging Station Certificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  securityProfile: 3,
  pkiIssuer: true,
  before: 'Booted',
  async run(t) {
    const renewed = await t.step(1, 'Execute Reusable State RenewChargingStationCertificate', () => t.state.renewChargingStationCertificate())
    await t.step('2-3', 'Test System reconnects with the new certificate; the CSMS accepts the connection', async () => {
      await t.station.disconnect()
      const result = await t.station.connect({ clientCert: renewed.pem, clientKey: renewed.key })
      t.assert(result.ok, 'The CSMS must accept the incoming connection that uses the new certificate', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
      t.station.connection.clientCert = renewed.pem
      t.station.connection.clientKey = renewed.key
    })
    await t.manualValidation('The Test System and the CSMS are connected', async () => {
      const response = await t.station.heartbeat()
      t.present(response.currentTime, 'HeartbeatResponse.currentTime (the connection with the new certificate is usable)')
    })
  },
})
