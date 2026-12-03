/**
 * TC_083_CSMS — Upgrade Charge Point Security Profile - Accepted
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 189, printed pages 165-167.
 * Feature profile: Security. Prerequisites: next to security profile 2, profile 1 and/or 3 is
 * supported; the configured security profile is 1 or 2. Written for the configured profile 2 (the
 * profile onboarding assigns), upgraded to 3.
 *
 * Memory State "RenewChargePointCertificate if SecurityProfile is 2" (Table 198): the Charge Point
 * certificate used for the profile 3 TLS handshake, signed by the Central System's issuer
 * (pkiIssuer) after the operator enrolled the Charge Point's certificate identity and trusts the
 * station CA (product prerequisites for station certificates; enrollment disconnects the station,
 * so it happens before Booted).
 *
 * Deployment: the Charge Point is registered on `sp2`; the profile 3 endpoint is `sp2-upgrade`, a
 * second process of the same deployment whose TLS listener also trusts station client certificates.
 * That is the "different port" option of the Step 12 tool validation: on the original endpoint the
 * Central System accepts the TLS handshake and must refuse the WebSocket upgrade.
 *
 * Step 1 (ChangeConfiguration SecurityProfile) goes through the operator's change_configuration
 * command; step 3 (Reset Hard) through the reset command. Product-specific action, reported as an
 * EXTRA MANUAL ACTION: the product only accepts the Charge Point on profile 3 after the operator
 * binds its certificate (POST /protocol-security/{id}/profile3), accepted only by the process with
 * the client-certificate trust store; done after the reset, as in TC_A_19.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { signChargePointCertificate } from './_security.ts'

export default defineCase16({
  id: 'TC_083_CSMS',
  title: 'Upgrade Charge Point Security Profile - Accepted',
  profile: 'Security',
  versions: ['1.6'],
  pkiIssuer: true,
  async run(t) {
    const configured = t.csms.station.securityProfile
    if (configured !== 2) throw new Error(`TC_083 is written for a Charge Point on security profile 2 (configured: ${configured})`)
    const upgraded = 3
    const peer = t.csms.deploymentPeer()
    const stationCa = t.cfg.stationCa
    if (!stationCa) throw new Error('No test station CA in .runtime/env.json; restart the backend with: bun run backend:up')

    // ── Before: Memory State RenewChargePointCertificate ──────────────────────
    await t.csms.enrollCertificateIdentity(t.station.id, t.cfg.vendorName)
    await t.csms.enrollTrustAnchor('ChargingStation', stationCa.pem)
    await t.state.booted()
    const certificate = await signChargePointCertificate(t, { label: 'RenewChargePointCertificate', certificateSigned: 'Accepted', validateSigned: () => undefined })

    // ── Main ──────────────────────────────────────────────────────────────────
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeConfiguration',
      match: (request) => request.key === 'SecurityProfile',
      trigger: () => t.csms.changeConfiguration('SecurityProfile', String(upgraded)),
      validate: (request) => {
        t.equal(request.key, 'SecurityProfile', 'ChangeConfiguration.req key')
        t.equal(request.value, String(configured + 1), 'ChangeConfiguration.req value (one level higher than the configured security profile)')
      },
      respond: { status: 'Accepted' },
    })
    await t.csmsCall({
      step: '3-4',
      action: 'Reset',
      trigger: () => t.csms.reset('Hard'),
      validate: (request) => t.equal(request.type, 'Hard', 'Reset.req type'),
      respond: { status: 'Accepted' },
    })
    await t.station.disconnect() // the Charge Point reboots

    await t.extraManualAction('3-4', 'Operator activates profile 3 at the Central System with the Charge Point certificate of the Memory State', 'POST /protocol-security/{id}/profile3', async () => {
      await peer.operator.activateProfile3(certificate.pem)
    })

    const upgradedAttempt = { url: peer.wsUrl, securityProfile: upgraded as 3, password: null, clientCert: certificate.pem, clientKey: certificate.key }
    const refusedText = (result: { httpStatus?: number; error?: string }) => (result.httpStatus ? `HTTP ${result.httpStatus}` : result.error)

    await t.step('5-6', `The Charge Point reconnects with security profile ${upgraded} (${peer.wsUrl}); the Central System accepts the connection attempt`, async () => {
      const result = await t.station.connect(upgradedAttempt)
      t.assert(result.ok, 'The Central System must accept the connection attempt with the upgraded security profile', { expected: 'HTTP 101 Switching Protocols', received: refusedText(result) })
    })
    await t.step('7-8', 'BootNotification.req; BootNotification.conf', async () => {
      const response = await t.station.boot()
      t.equal(response.status, 'Accepted', 'BootNotification.conf status')
    })
    await t.step('9-10', 'StatusNotification.req Available per connector and connectorId=0; StatusNotification.conf', async () => {
      for (const id of [0, ...t.station.model.connectors.map((connector) => connector.id)]) await t.station.statusNotification(id, 'Available')
    })
    await t.step('11-12', `The Charge Point reconnects with security profile ${configured} (${t.csms.station.wsUrl}); the Central System shall not accept the connection attempt`, async () => {
      await t.station.disconnect()
      const result = await t.station.connect()
      if (result.ok) await t.station.disconnect()
      t.assert(!result.ok, `The Central System shall not accept a connection attempt with security profile ${configured}`, {
        expected: 'TLS handshake or WebSocket upgrade refused',
        received: 'HTTP 101 Switching Protocols',
      })
      // Different-port option of the Step 12 validation: the original endpoint accepts the TLS
      // handshake and rejects the HTTP request that establishes the WebSocket connection.
      t.assert(result.refusal?.kind === 'websocket-upgrade', `On the original endpoint the Central System must accept the TLS handshake and reject the security profile ${configured} WebSocket upgrade (HTTP 4xx)`, {
        expected: 'TLS handshake completed, WebSocket upgrade answered with HTTP 4xx',
        received: result.refusal ? `${result.refusal.kind}: ${result.refusal.detail}` : refusedText(result) || 'connection failed without an answer from the endpoint',
      })
      t.note(`Security profile ${configured} attempt refused with ${result.refusal?.detail}`)
    })
    await t.step('13-14', `The Charge Point reconnects with security profile ${upgraded}; the Central System accepts the connection attempt`, async () => {
      const result = await t.station.connect(upgradedAttempt)
      t.assert(result.ok, 'The Central System must accept the connection attempt with the upgraded security profile', { expected: 'HTTP 101 Switching Protocols', received: refusedText(result) })
    })
  },
})
