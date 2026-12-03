/**
 * Shared by the 1.6 Security scripts (section 3.21, Security Whitepaper). Not a case.
 *
 * Operator actions, REST only:
 * - InstallCertificate / DeleteCertificate / GetInstalledCertificateIds / ExtendedTriggerMessage:
 *   POST /api/v1/protocol-security/{id}/certificate-operations (`t.csms.installCertificate`,
 *   `t.csms.certificateOperation`, `t.csms.extendedTriggerMessage`). The product installs only a CA
 *   its operator enrolled as a trust anchor first (POST /protocol-security/{id}/trust-anchors), an
 *   operator action the scripts do not have: `installRoot` runs it as an EXTRA MANUAL ACTION, once
 *   per certificate and case, before the scripted install.
 * - The "<Configured root certificate>" of the scripts is a fresh self-signed CA per case
 *   (cases/201/M/_pki.ts `makeCa`).
 */
import { generateCsr, verifyIssuedChain } from '../../../src/pki/testPki.ts'
import type { TestContext16 } from '../../../src/dsl/context16.ts'
import { certificateHashData, type CertificateHashData } from '../../../src/station/cert.ts'
import { makeCa, samePem } from '../../201/M/_pki.ts'
import { X509Certificate } from 'node:crypto'

type Json = Record<string, unknown>

export type RootType16 = 'CentralSystemRootCertificate' | 'ManufacturerRootCertificate'
export type HashAlgorithm = CertificateHashData['hashAlgorithm']

export { samePem }

/** `<Configured root certificate>`: a self-signed CA certificate. */
export function configuredRoot(kind: RootType16): string {
  return makeCa(`Harness 1.6 ${kind}`).pem
}

/**
 * Steps "1-2": the CSMS sends InstallCertificate.req (certificateType, certificate validated as the
 * script does) and the Charge Point answers `status`; Accepted stores the certificate.
 */
const TRUST_PURPOSE: Record<RootType16, 'ChargingStation' | 'Manufacturer'> = {
  CentralSystemRootCertificate: 'ChargingStation',
  ManufacturerRootCertificate: 'Manufacturer',
}

const trusted = new WeakMap<TestContext16, Set<string>>()

export async function installRoot(t: TestContext16, options: { step: string; kind: RootType16; pem: string; status: 'Accepted' | 'Rejected'; certificateLabel?: string }) {
  const done = trusted.get(t) ?? new Set<string>()
  trusted.set(t, done)
  if (!done.has(options.pem)) {
    const purpose = TRUST_PURPOSE[options.kind]
    await t.extraManualAction(
      options.step,
      `Operator enrolls ${options.certificateLabel ?? 'the certificate to install'} as a ${purpose} trust anchor (the product installs only a CA its operator trusts)`,
      'POST /api/v1/protocol-security/{id}/trust-anchors',
      () => t.csms.enrollTrustAnchor(purpose, options.pem),
    )
    done.add(options.pem)
  }
  return t.csmsCall({
    step: options.step,
    action: 'InstallCertificate',
    trigger: () => t.csms.certificateOperation('InstallCertificate', { certificateType: options.kind, certificate: options.pem }),
    validate: (request) => {
      t.equal(request.certificateType, options.kind, 'InstallCertificate.req certificateType')
      t.assert(samePem(request.certificate, options.pem), `InstallCertificate.req certificate is ${options.certificateLabel ?? '<Configured root certificate>'}`, {
        expected: options.pem.slice(0, 80),
        received: typeof request.certificate === 'string' ? request.certificate.slice(0, 80) : request.certificate,
      })
    },
    respond: () => {
      if (options.status === 'Accepted') {
        const model = t.station.model
        model.certificates = model.certificates.filter((c) => !(c.certificateType === options.kind && samePem(c.pem, options.pem)))
        model.certificates.push({ certificateType: options.kind, pem: options.pem, hashData: certificateHashData(options.pem) })
      }
      return { status: options.status }
    },
  })
}

/** GetInstalledCertificateIds.conf of the Charge Point for `kind`, hashed with `algorithm`. */
export function installedResponse(t: TestContext16, kind: string, algorithm: HashAlgorithm = 'SHA256'): Json {
  const installed = t.station.model.certificates.filter((c) => c.certificateType === kind)
  if (installed.length === 0) return { status: 'NotFound' }
  return { status: 'Accepted', certificateHashData: installed.map((c) => certificateHashData(c.pem, undefined, algorithm)) }
}

/** Operator asks the CSMS for the certificates of `kind` installed at the Charge Point. */
export function requestInstalledCertificates(t: TestContext16, kind: RootType16) {
  return t.csms.certificateOperation('GetInstalledCertificateIds', { certificateType: kind })
}

/** CSMS record of a certificate operation (GET .../certificate-operations/{id}). */
export async function certificateOperationRecord(t: TestContext16, operationId: string | undefined): Promise<Json | undefined> {
  if (!operationId) return undefined
  const response = await t.csms.rest('GET', `/api/v1/protocol-security/${t.csms.station.chargerId}/certificate-operations/${operationId}`)
  return response.ok ? (response.body as Json) : undefined
}

/**
 * ExtendedTriggerMessage(SignChargePointCertificate) → SignCertificate → CertificateSigned, the
 * steps 1-6 shared by TC_074, TC_077 and the memory state RenewChargePointCertificate. The CSR
 * carries the Charge Point's identity (`<Configured serialNumber>` = commonName) and the vendor as
 * organization. `certificateSigned` decides the answer to CertificateSigned.req.
 */
export async function signChargePointCertificate(
  t: TestContext16,
  options: {
    label?: string
    certificateSigned: 'Accepted' | 'Rejected'
    validateSigned: (chain: string, csrKey: string) => void
  },
): Promise<{ pem: string; key: string }> {
  const prefix = options.label ? `${options.label}.` : ''
  const csr = generateCsr({ commonName: t.station.id, organization: t.cfg.vendorName })
  await t.csmsCall({
    step: `${prefix}1-2`,
    action: 'ExtendedTriggerMessage',
    trigger: () => t.csms.extendedTriggerMessage('SignChargePointCertificate'),
    validate: (request) => {
      t.equal(request.requestedMessage, 'SignChargePointCertificate', 'ExtendedTriggerMessage.req requestedMessage')
      t.absent(request.connectorId, 'ExtendedTriggerMessage.req connectorId')
    },
    respond: { status: 'Accepted' },
  })
  const signed = t.station.expectCall('CertificateSigned', {
    step: `${prefix}5-6`,
    validate: (request) => options.validateSigned(String(request.certificateChain ?? ''), csr.key),
    respond: { status: options.certificateSigned },
  })
  signed.catch(() => undefined)
  await t.step(`${prefix}3-4`, 'SignCertificate.req with a new CSR; SignCertificate.conf', async () => {
    const response = await t.station.send('SignCertificate', { csr: csr.pem })
    t.equal(response.status, 'Accepted', 'SignCertificate.conf status')
  })
  const call = await t.step(`${prefix}5-6`, `The Central System sends CertificateSigned.req; the Charge Point responds ${options.certificateSigned}`, () => signed)
  const chain = String(call.payload.certificateChain)
  if (options.certificateSigned === 'Accepted') {
    const model = t.station.model
    model.certificates = model.certificates.filter((c) => c.certificateType !== 'ChargePointCertificate')
    model.certificates.push({ certificateType: 'ChargePointCertificate', pem: chain, hashData: certificateHashData(chain) })
  }
  return { pem: chain, key: csr.key }
}

/** The chain verifies to the CSMS issuer root and its leaf carries the CSR key. */
export function checkIssuedChain(t: TestContext16, chain: string, csrKey: string, field: string): void {
  const root = t.cfg.stationCa
  if (!root) throw new Error('No configured CSMS root (t.cfg.stationCa); restart the backend with: bun run backend:up')
  const verdict = verifyIssuedChain(chain, root.pem, csrKey)
  t.assert(verdict.ok, `${field} must be the certificate generated from the CSR of step 3, signed by the Certificate Authority`, {
    expected: 'chain verifying to the configured CA, leaf with the CSR key',
    received: verdict.ok ? 'ok' : verdict.reason,
  })
}

/** The leaf of a PEM chain. */
export function leafOf(chain: string): X509Certificate | undefined {
  const first = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/.exec(chain)?.[0]
  if (!first) return undefined
  try {
    return new X509Certificate(first)
  } catch {
    return undefined
  }
}
