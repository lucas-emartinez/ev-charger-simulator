/**
 * Helpers shared by the block M cases (not a case: the loader only picks up TC_*_CSMS.ts).
 *
 * - Builds the "configured certificates" of the Test System with the openssl CLI (the station
 *   side of the scripts: the truststore content the Test System reports, and the CA the
 *   operator asks the CSMS to install).
 * - Implements the reusable states `CertificateInstalled` and `GetInstalledCertificates` of
 *   Part 6 (printed pages 909-910) for SUT = CSMS, which the core does not have yet.
 *
 * Operator actions go through the product's REST API only:
 *   POST /api/v1/protocol-security/{id}/trust-anchors        (enroll the CA the CSMS may install)
 *   POST /api/v1/protocol-security/{id}/certificate-operations (InstallCertificate / DeleteCertificate)
 *   POST /api/v1/ocpp/{id}/command {command:'protocol', action:'GetInstalledCertificateIds'}
 */
import { execFileSync } from 'node:child_process'
import { randomUUID, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from '../../../src/dsl/context.ts'
import { certificateHashData, type CertificateHashData } from '../../../src/station/cert.ts'

type Json = Record<string, unknown>

export type CertificateKind = 'CSMSRootCertificate' | 'ManufacturerRootCertificate' | 'V2GRootCertificate' | 'MORootCertificate' | 'V2GCertificateChain'
export type HashAlgorithm = CertificateHashData['hashAlgorithm']

/** Trust purpose the CSMS uses for each certificate type (enrollment endpoint `purpose`). */
const PURPOSE: Record<string, string> = {
  CSMSRootCertificate: 'ChargingStation',
  ManufacturerRootCertificate: 'Manufacturer',
  V2GRootCertificate: 'V2G',
  MORootCertificate: 'V2G',
}

/** Issuer of the non self-signed certificates placed in a truststore (for hash data). */
const issuerOf = new Map<string, string>()

export interface Pki {
  pem: string
  key: string
}

function openssl(dir: string, args: string[]): void {
  execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' })
}

/** A CA certificate (self-signed root when `issuer` is omitted, else issued by `issuer`). */
export function makeCa(commonName: string, issuer?: Pki): Pki {
  const dir = mkdtempSync(join(tmpdir(), 'harness-ca-'))
  try {
    openssl(dir, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key'])
    const ext = 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n'
    if (!issuer) {
      writeFileSync(join(dir, 'ext.cnf'), ext)
      openssl(dir, ['req', '-new', '-x509', '-key', 'ca.key', '-sha256', '-days', '3650', '-subj', `/CN=${commonName}/O=OCPP Harness`, '-extensions', 'v3', '-config', configFor(dir, ext), '-out', 'ca.pem'])
    } else {
      writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
      writeFileSync(join(dir, 'issuer.key'), issuer.key)
      writeFileSync(join(dir, 'ext.cnf'), ext)
      openssl(dir, ['req', '-new', '-key', 'ca.key', '-subj', `/CN=${commonName}/O=OCPP Harness`, '-out', 'ca.csr'])
      openssl(dir, ['x509', '-req', '-in', 'ca.csr', '-CA', 'issuer.pem', '-CAkey', 'issuer.key', '-CAcreateserial', '-sha256', '-days', '3650', '-extfile', 'ext.cnf', '-out', 'ca.pem'])
    }
    return { pem: readFileSync(join(dir, 'ca.pem'), 'utf8'), key: readFileSync(join(dir, 'ca.key'), 'utf8') }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function configFor(dir: string, ext: string): string {
  const file = join(dir, 'req.cnf')
  writeFileSync(file, `[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=x\n[v3]\n${ext}`)
  return file
}

/** An end-entity certificate issued by `issuer` (the leaf of a V2G certificate chain). */
export function makeLeaf(commonName: string, issuer: Pki): Pki {
  const dir = mkdtempSync(join(tmpdir(), 'harness-leaf-'))
  try {
    openssl(dir, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'leaf.key'])
    writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
    writeFileSync(join(dir, 'issuer.key'), issuer.key)
    writeFileSync(join(dir, 'ext.cnf'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n')
    openssl(dir, ['req', '-new', '-key', 'leaf.key', '-subj', `/CN=${commonName}/O=OCPP Harness`, '-out', 'leaf.csr'])
    openssl(dir, ['x509', '-req', '-in', 'leaf.csr', '-CA', 'issuer.pem', '-CAkey', 'issuer.key', '-CAcreateserial', '-sha256', '-days', '365', '-extfile', 'ext.cnf', '-out', 'leaf.pem'])
    return { pem: readFileSync(join(dir, 'leaf.pem'), 'utf8'), key: readFileSync(join(dir, 'leaf.key'), 'utf8') }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The certificate configured at the Test System for `kind` (generated once per case). */
export interface ConfiguredCertificate {
  kind: CertificateKind
  pem: string
  /** Issuer certificate (needed for the hash data of a non self-signed certificate). */
  issuerPem?: string
}

export function configuredCertificate(kind: CertificateKind): ConfiguredCertificate {
  if (kind === 'V2GCertificateChain') {
    const root = makeCa('Harness V2G Root for chain')
    const sub = makeCa('Harness V2G SubCA', root)
    const leaf = makeLeaf('Harness SECC leaf', sub)
    return { kind, pem: leaf.pem, issuerPem: sub.pem }
  }
  return { kind, pem: makeCa(`Harness ${kind}`).pem }
}

export function hashDataOf(cert: ConfiguredCertificate, algorithm: HashAlgorithm = 'SHA256'): CertificateHashData {
  return certificateHashData(cert.pem, cert.issuerPem, algorithm)
}

/** Puts `cert` in the Test System's truststore (station-side configuration, no CSMS involved). */
export function storeInTruststore(t: TestContext, cert: ConfiguredCertificate): void {
  if (cert.issuerPem) issuerOf.set(cert.pem, cert.issuerPem)
  t.station.model.certificates = t.station.model.certificates.filter((c) => c.certificateType !== cert.kind)
  t.station.model.certificates.push({ certificateType: cert.kind, pem: cert.pem, hashData: hashDataOf(cert) })
}

export function samePem(a: unknown, b: string): boolean {
  if (typeof a !== 'string') return false
  try {
    return new X509Certificate(a).raw.equals(new X509Certificate(b).raw)
  } catch {
    return false
  }
}

const SECURITY = (t: TestContext) => `/api/v1/protocol-security/${t.csms.station.chargerId}`

/** Operator enrolls the CA for its purpose; the product refuses to install a CA it was not told to trust. */
export async function enrollTrustAnchor(t: TestContext, cert: ConfiguredCertificate): Promise<void> {
  const purpose = PURPOSE[cert.kind]
  const response = await t.csms.rest('POST', `${SECURITY(t)}/trust-anchors`, { purpose, certificate_pem: cert.pem })
  if (!response.ok) {
    throw new Error(`Harness could not enroll the configured ${cert.kind} as trust anchor (HTTP ${response.status} ${JSON.stringify(response.body)})`)
  }
}

/** Manual action: "Trigger the CSMS to send an InstallCertificateRequest with certificateType <kind>". */
export async function requestInstallCertificate(t: TestContext, cert: ConfiguredCertificate) {
  await enrollTrustAnchor(t, cert)
  const response = await t.csms.rest('POST', `${SECURITY(t)}/certificate-operations`, {
    request_id: randomUUID(),
    transport: 'native',
    action: 'InstallCertificate',
    payload: { certificateType: cert.kind, certificate: cert.pem },
  })
  if (!response.ok) {
    t.fail(`The CSMS refused the operator request InstallCertificate(${cert.kind}): HTTP ${response.status} ${JSON.stringify(response.body)}`, {
      expected: 'HTTP 200 and an InstallCertificateRequest sent to the station',
      received: response.body,
    })
  }
  return { messageId: String((response.body as Json | null)?.id ?? ''), raw: (response.body ?? {}) as Json }
}

/** Manual action: "Request the CSMS to send a DeleteCertificateRequest" for a hash the station reported. */
export async function requestDeleteCertificate(t: TestContext, hash: Json) {
  const response = await t.csms.rest('POST', `${SECURITY(t)}/certificate-operations`, {
    request_id: randomUUID(),
    transport: 'native',
    action: 'DeleteCertificate',
    payload: { certificateHashData: hash },
  })
  if (!response.ok) {
    t.fail(`The CSMS refused the operator request DeleteCertificate: HTTP ${response.status} ${JSON.stringify(response.body)}`, {
      expected: 'HTTP 200 and a DeleteCertificateRequest sent to the station',
      received: response.body,
    })
  }
  return { messageId: String((response.body as Json | null)?.id ?? ''), raw: (response.body ?? {}) as Json }
}

/**
 * Reusable state CertificateInstalled (Part 6 printed page 910): the CSMS sends an
 * InstallCertificateRequest with the configured certificate, the Test System answers Accepted
 * and the certificate ends up in its truststore.
 */
export async function certificateInstalled(t: TestContext, cert: ConfiguredCertificate, label = 'CertificateInstalled'): Promise<void> {
  await t.state.certificateInstalled({ certificateType: cert.kind, pem: cert.pem }, label)
}

/** A hash algorithm answer for the Test System's own truststore. */
function hashesFor(t: TestContext, kinds: readonly string[] | undefined, algorithm: HashAlgorithm) {
  return t.station.model.certificates
    .filter((c) => c.certificateType !== 'ChargingStationCertificate' && (!kinds || kinds.includes(c.certificateType)))
    .map((c) => ({ certificateType: c.certificateType, certificateHashData: certificateHashData(c.pem, issuerOf.get(c.pem), algorithm) }))
}

/** Response of the Test System to GetInstalledCertificateIds, hashed with `algorithm`. */
export function installedCertificatesResponse(t: TestContext, kinds: readonly string[] | undefined, algorithm: HashAlgorithm = 'SHA256'): Json {
  const chain = hashesFor(t, kinds, algorithm)
  return chain.length ? { status: 'Accepted', certificateHashDataChain: chain } : { status: 'NotFound' }
}

/** Manual action: operator asks the CSMS for the certificates installed at the station. */
export function requestInstalledCertificates(t: TestContext, kinds?: readonly string[]) {
  return t.csms.sendAction('GetInstalledCertificateIds', kinds ? { certificateType: [...kinds] } : {})
}

/**
 * Reusable state GetInstalledCertificates (Part 6 printed page 909) for `kinds`, answering
 * with the configured certificate(s) hashed with `algorithm`.
 */
export async function getInstalledCertificates(t: TestContext, kinds: readonly CertificateKind[], algorithm: HashAlgorithm = 'SHA256', label = 'GetInstalledCertificates') {
  return t.state.getInstalledCertificates(kinds, { label, respond: () => installedCertificatesResponse(t, kinds, algorithm) })
}

/** DeleteCertificate as a station answers it when the hash matches a stored certificate, whatever the hash algorithm. */
export function deleteFromTruststore(t: TestContext, request: Json): Json {
  const wanted = request.certificateHashData as CertificateHashData
  const model = t.station.model
  const index = model.certificates.findIndex((c) => {
    const own = certificateHashData(c.pem, issuerOf.get(c.pem), wanted.hashAlgorithm)
    return own.issuerNameHash.toLowerCase() === wanted.issuerNameHash.toLowerCase() && own.issuerKeyHash.toLowerCase() === wanted.issuerKeyHash.toLowerCase() && own.serialNumber.toLowerCase() === wanted.serialNumber.toLowerCase()
  })
  if (index < 0) return { status: 'NotFound' }
  model.certificates.splice(index, 1)
  return { status: 'Accepted' }
}

/**
 * A signed OCSP response (RFC 6960, DER) from `issuer` saying that `subject` is good, with the
 * CertID hashed with `algorithm`. This is the evidence an OCSP responder would return.
 */
export function makeOcspResponse(subject: Pki, issuer: Pki, algorithm: 'sha256' | 'sha384' | 'sha512' = 'sha256'): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-'))
  try {
    writeFileSync(join(dir, 'subject.pem'), subject.pem)
    writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
    writeFileSync(join(dir, 'issuer.key'), issuer.key)
    const serial = execFileSync('openssl', ['x509', '-in', 'subject.pem', '-noout', '-serial'], { cwd: dir, encoding: 'utf8' }).trim().replace(/^serial=/, '')
    const dn = execFileSync('openssl', ['x509', '-in', 'subject.pem', '-noout', '-subject', '-nameopt', 'compat'], { cwd: dir, encoding: 'utf8' }).trim().replace(/^subject=\s*/, '')
    writeFileSync(join(dir, 'index.txt'), `V\t351127000000Z\t\t${serial}\tunknown\t${dn}\n`)
    openssl(dir, ['ocsp', `-${algorithm}`, '-issuer', 'issuer.pem', '-cert', 'subject.pem', '-reqout', 'req.der', '-no_nonce'])
    openssl(dir, ['ocsp', '-index', 'index.txt', '-rsigner', 'issuer.pem', '-rkey', 'issuer.key', '-CA', 'issuer.pem', '-reqin', 'req.der', '-respout', 'resp.der', '-ndays', '1'])
    return readFileSync(join(dir, 'resp.der'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** True when `der` parses as an OCSPResponse with responseStatus successful (checked by openssl). */
export function isSuccessfulOcspResponse(der: Buffer): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-check-'))
  try {
    writeFileSync(join(dir, 'resp.der'), der)
    const text = execFileSync('openssl', ['ocsp', '-respin', 'resp.der', '-noverify', '-resp_text'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return /OCSP Response Status: successful/.test(text)
  } catch {
    return false
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Operator action: make the CSMS retain signed OCSP evidence for a V2G chain (leaf first). */
export async function retainOcspEvidence(t: TestContext, chainPem: string, der: Buffer, algorithm = 'SHA256'): Promise<void> {
  const response = await t.csms.rest('POST', `${SECURITY(t)}/ocsp`, {
    certificate_chain: chainPem,
    hash_algorithm: algorithm,
    response_der_base64: der.toString('base64'),
  })
  if (!response.ok) throw new Error(`Harness could not retain the OCSP evidence at the CSMS (HTTP ${response.status} ${JSON.stringify(response.body)})`)
}
