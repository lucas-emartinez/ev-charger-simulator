/**
 * Shared by TC_A_12 / TC_A_14: the product's own configuration step for certificate signing.
 * The reference CSMS only signs a CSR for a station that the operator enrolled
 * (POST /api/v1/protocol-security/{id}/enroll: expected serial + organization), and the CSR
 * must carry exactly that serial as commonName and that organization. Not a case.
 */
import type { TestContext } from '../../../src/dsl/context.ts'

export interface PkiIdentity {
  serial: string
  organization: string
}

export async function enrollStation(t: TestContext): Promise<PkiIdentity> {
  const identity = { serial: t.station.id, organization: t.cfg.vendorName }
  const response = await t.csms.rest('POST', `/api/v1/protocol-security/${t.csms.station.chargerId}/enroll`, identity)
  if (response.status === 404 || response.status === 405) t.blocked('station PKI enrollment', `POST protocol-security/enroll answered HTTP ${response.status}`)
  t.assert(response.ok, 'The CSMS must accept the operator enrollment of the station identity (configuration state)', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
  // The CSMS signs with the issuer it was started with and only once its operator trusts that root.
  if (t.cfg.stationCa) await t.csms.enrollTrustAnchor('ChargingStation', t.cfg.stationCa.pem)
  // Enrollment disconnects the station ("station_reconnection_required"): connect again and boot.
  if (t.station.isConnected) await t.station.disconnect()
  return identity
}

/** V2G variant: also enrolls the SECC identity the V2G CSR will carry as commonName. */
export async function enrollV2gIdentity(t: TestContext, seccId: string): Promise<void> {
  if (t.cfg.v2gCa) await t.csms.enrollTrustAnchor('V2G', t.cfg.v2gCa.pem)
  const response = await t.csms.rest('POST', `/api/v1/protocol-security/${t.csms.station.chargerId}/v2g-identities`, { secc_id: seccId, iso_version: 'ISO15118-2' })
  if (response.status === 404 || response.status === 405) t.blocked('V2G identity enrollment', `POST protocol-security/v2g-identities answered HTTP ${response.status}`)
  t.assert(response.ok, 'The CSMS must accept the operator enrollment of the V2G (SECC) identity (configuration state)', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
}
