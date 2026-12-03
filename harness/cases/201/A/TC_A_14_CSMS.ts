/**
 * TC_A_14_CSMS — Update Charging Station Certificate by request of CSMS - Invalid certificate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 626. Use case A02. Requirements: N/a.
 * Prerequisite: the CSMS supports security profile 3. (The scripted exchange itself needs no
 * client-certificate connection, so it is run over the shipped profile 2 endpoint.)
 * Official "Before": N/a, but step 1 is a CSMS request, so the station is connected and booted first.
 * "Configured CSR": a freshly generated PKCS#10 request (EC prime256v1) carrying the enrolled identity.
 * Configuration state (product-specific, REST only): the operator enrolls the station certificate identity first.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { enrollStation } from './pkiSetup.ts'
import { generateCsr } from './tlsProbe.ts'

export default defineCase({
  id: 'TC_A_14_CSMS',
  title: 'Update Charging Station Certificate by request of CSMS - Invalid certificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  // The product signs CSRs only for operators it was started with an issuer for (OCPP_PKI_CONFIG_PATH).
  pkiIssuer: true,
  async run(t) {
    // Configuration state of this product: the station's certificate identity is enrolled; the CSR carries it.
    const identity = await enrollStation(t)
    const csr = generateCsr({ country: 'AR', organization: identity.organization, commonName: identity.serial })
    await t.state.booted()

    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('SignChargingStationCertificate'),
      validate: (request) => t.equal(request.requestedMessage, 'SignChargingStationCertificate', 'TriggerMessageRequest.requestedMessage'),
      respond: { status: 'Accepted' },
    })

    // Step 5 is registered before step 3 is sent: the CSMS may send the certificate as soon as it has answered.
    const certificateSigned = t.station.expectCall('CertificateSigned', { step: 5, respond: { status: 'Rejected' } })
    certificateSigned.catch(() => undefined)

    await t.step('3-4', 'SignCertificateRequest with the configured CSR, certificateType ChargingStationCertificate; CSMS responds', async () => {
      const response = await t.station.send('SignCertificate', { csr, certificateType: 'ChargingStationCertificate' })
      t.equal(response.status, 'Accepted', 'SignCertificateResponse.status')
    })
    await t.step('5-6', 'CSMS sends CertificateSignedRequest; Test System responds Rejected', async () => {
      await certificateSigned
    })
    await t.step('7-8', 'SecurityEventNotificationRequest with type InvalidChargingStationCertificate; CSMS responds', async () => {
      await t.station.send('SecurityEventNotification', { type: 'InvalidChargingStationCertificate', timestamp: t.station.now() })
    })
  },
})
