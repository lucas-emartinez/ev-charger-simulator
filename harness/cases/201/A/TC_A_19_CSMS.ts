/**
 * TC_A_19_CSMS — Upgrade Charging Station Security Profile - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 627-628. Use case A05. Requirements A05.FR.04, A05.FR.07.
 * Prerequisite: security profile 1 or 2; with profile 1 a trusted certificate must be installed.
 * Written for the configured profile 2 (the profile onboarding assigns), upgraded to 3.
 *
 * Deployment: the station is registered on `sp2`. The endpoint it is upgraded to is `sp2-upgrade`,
 * a second process of the same deployment (same database and Redis, so the same station record)
 * whose TLS listener also trusts station client certificates (scripts/backend.ts). That is the
 * "different port" option of the step 11 tool validation: on the original endpoint the CSMS
 * accepts the TLS handshake and must refuse the WebSocket upgrade.
 *
 * Memory State: "If configured <Security profile> is 2, then RenewChargingStationCertificate";
 * the Test System uses that certificate for the TLS handshake with profile 3. The CSMS signs it
 * (SignCertificate) with the issuer of the borrowed PKI pool operator (`pkiIssuer`), after the
 * operator enrolled the station's certificate identity and the station CA as a ChargingStation
 * trust anchor (product prerequisites for station certificates).
 *
 * Product-specific action, reported as a deviation: the official script has three manual
 * actions (SetNetworkProfile, SetVariables, Reset), but the product only accepts the station on
 * profile 3 after a fourth one, POST /protocol-security/{id}/profile3 with the station's
 * certificate chain (accepted only by a process with the client-certificate trust store). The
 * SetNetworkProfile command of step 1 cannot carry that binding. The harness performs it once
 * the station has rebooted (step 6), because the product disconnects the station when it is
 * applied, and the PASS carries an EXTRA MANUAL ACTION note (counted in the run report): a CSMS
 * whose SetNetworkProfile alone made the upgrade take effect would not need it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

const CONFIGURATION_SLOT = 2
const MESSAGE_TIMEOUT = 30
const OCPP_INTERFACE = 'Wired0'

export default defineCase({
  id: 'TC_A_19_CSMS',
  title: 'Upgrade Charging Station Security Profile - Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  pkiIssuer: true,
  async run(t) {
    const current = t.csms.station.securityProfile
    if (current !== 2) throw new Error(`TC_A_19 is written for a station on security profile 2 (configured: ${current})`)
    const upgraded = 3
    const peer = t.csms.deploymentPeer()
    const stationCa = t.cfg.stationCa
    if (!stationCa) throw new Error('No test station CA in .runtime/env.json; restart the backend with: bun run backend:up')

    // ── Before: Memory State RenewChargingStationCertificate ──────────────────
    await t.csms.enrollCertificateIdentity(t.station.id, t.cfg.vendorName)
    await t.csms.enrollTrustAnchor('ChargingStation', stationCa.pem)
    await t.state.booted()
    const certificate = await t.state.renewChargingStationCertificate('Memory')

    // ── Main ──────────────────────────────────────────────────────────────────
    await t.csmsCall({
      step: '1-2',
      action: 'SetNetworkProfile',
      trigger: () =>
        t.csms.setNetworkProfile(CONFIGURATION_SLOT, {
          ocppVersion: 'OCPP20',
          ocppTransport: 'JSON',
          ocppCsmsUrl: peer.wsUrl,
          messageTimeout: MESSAGE_TIMEOUT,
          securityProfile: upgraded,
          ocppInterface: OCPP_INTERFACE,
        }),
      validate: (request) => {
        t.equal(t.get(request, 'connectionData.messageTimeout'), MESSAGE_TIMEOUT, 'SetNetworkProfileRequest.connectionData.messageTimeout')
        t.equal(t.get(request, 'connectionData.ocppInterface'), OCPP_INTERFACE, 'SetNetworkProfileRequest.connectionData.ocppInterface')
        t.equal(t.get(request, 'connectionData.ocppTransport'), 'JSON', 'SetNetworkProfileRequest.connectionData.ocppTransport')
        t.equal(t.get(request, 'connectionData.ocppVersion'), 'OCPP20', 'SetNetworkProfileRequest.connectionData.ocppVersion')
        t.equal(t.get(request, 'connectionData.securityProfile'), upgraded, 'SetNetworkProfileRequest.connectionData.securityProfile (configured securityProfile + 1)')
      },
      // The conformant answer: the station stores the profile in the slot (a downgrade it would refuse).
      respond: (_payload, conformant) => conformant(),
    })
    const profile = t.station.model.networkProfiles.get(CONFIGURATION_SLOT) as Record<string, unknown> | undefined
    if (!profile) throw new Error(`The station model did not store the NetworkConnectionProfile of slot ${CONFIGURATION_SLOT}`)

    await t.csmsCall({
      step: '3-4',
      action: 'SetVariables',
      match: (request) => JSON.stringify(request).includes('NetworkConfigurationPriority'),
      trigger: () => t.csms.setVariables([{ component: 'OCPPCommCtrlr', variable: 'NetworkConfigurationPriority', value: String(CONFIGURATION_SLOT) }]),
      validate: (request) => {
        const data = t.get(request, 'setVariableData[0]')
        t.equal(t.get(data, 'variable.name'), 'NetworkConfigurationPriority', 'SetVariablesRequest.setVariableData[0].variable.name')
        t.equal(t.get(data, 'component.name'), 'OCPPCommCtrlr', 'SetVariablesRequest.setVariableData[0].component.name')
        const value = String(t.get(data, 'attributeValue') ?? '')
        t.assert(value.split(',').map((item) => item.trim()).includes(String(CONFIGURATION_SLOT)), 'SetVariablesRequest.setVariableData[0].attributeValue must contain the configurationSlot provided at step 1', { expected: `contains ${CONFIGURATION_SLOT}`, received: value })
      },
      respond: (payload) => ({
        setVariableResult: (payload.setVariableData as Array<Record<string, unknown>>).map((item) => ({
          attributeStatus: 'Accepted',
          component: item.component,
          variable: item.variable,
          ...(item.attributeType ? { attributeType: item.attributeType } : {}),
        })),
      }),
    })

    await t.csmsCall({
      step: '5-6',
      action: 'Reset',
      trigger: () => t.csms.reset('OnIdle'),
      respond: { status: 'Accepted' },
    })
    await t.station.disconnect() // the station reboots

    await t.extraManualAction('5-6', 'Operator activates profile 3 at the CSMS with the station certificate of the Memory State', 'POST /protocol-security/{id}/profile3', async () => {
      await peer.operator.activateProfile3(certificate.pem)
    })

    // The new NetworkConnectionProfile, exactly as the CSMS set it in step 1.
    const upgradedAttempt = {
      url: String(profile.ocppCsmsUrl),
      securityProfile: Number(profile.securityProfile) as 1 | 2 | 3,
      password: null,
      clientCert: certificate.pem,
      clientKey: certificate.key,
    }
    const refusedText = (result: { httpStatus?: number; error?: string }) => (result.httpStatus ? `HTTP ${result.httpStatus}` : result.error)

    await t.step('7-8', `The Test System reconnects with the new NetworkProfile (securityProfile ${upgraded}, ${upgradedAttempt.url}); the CSMS accepts the connection`, async () => {
      const result = await t.station.connect(upgradedAttempt)
      t.assert(result.ok, 'The CSMS must accept the connection attempt with the upgraded security profile', { expected: 'HTTP 101 Switching Protocols', received: refusedText(result) })
    })
    await t.step(9, 'Execute Reusable State Booted', () => t.state.booted())

    await t.step('10-11', `The Test System reconnects with the original NetworkProfile (securityProfile ${current}, ${t.csms.station.wsUrl}); the CSMS does not accept it`, async () => {
      await t.station.disconnect()
      const result = await t.station.connect()
      if (result.ok) await t.station.disconnect()
      t.assert(!result.ok, `The CSMS shall not accept a connection attempt with the lower security profile ${current}`, {
        expected: 'TLS handshake or WebSocket upgrade refused',
        received: 'HTTP 101 Switching Protocols',
      })
      // Tool validation: "the CSMS does not accept the TLS handshake or the HTTP upgrade". An
      // attempt that never reached a listener (connection refused, reset, timeout) shows nothing.
      t.assert(result.refusal !== undefined, `The CSMS must refuse the lower security profile ${current} itself: a TLS alert or a 4xx answer to the WebSocket upgrade`, {
        expected: 'TLS alert, or WebSocket upgrade answered with HTTP 4xx',
        received: refusedText(result) || 'connection failed without an answer from the endpoint',
      })
      t.note(`Lower-profile attempt refused with ${result.refusal?.detail}`)
    })

    await t.step('12-13', `The Test System reconnects with the new NetworkProfile (securityProfile ${upgraded}); the CSMS accepts the connection`, async () => {
      const result = await t.station.connect(upgradedAttempt)
      t.assert(result.ok, 'The CSMS must accept the connection attempt with the upgraded security profile', { expected: 'HTTP 101 Switching Protocols', received: refusedText(result) })
    })

    await t.manualValidation('The Test System and the CSMS are connected', async () => {
      const response = await t.station.heartbeat()
      t.present(response.currentTime, 'HeartbeatResponse.currentTime (the upgraded connection is usable)')
    })
  },
})
