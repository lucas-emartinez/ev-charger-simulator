/**
 * Test PKI of the Test System, built with the openssl CLI (Node cannot issue X.509).
 *
 * Everything here is station-side material: CAs and certificates the "Test System" holds,
 * CSRs it sends, and the "<Configured client certificate>" / "<Configured invalid client
 * certificate>" of the security-profile-3 scripts. The CSMS side only ever learns about them
 * through the product's REST API (trust anchors, enrollment, profile 3 activation).
 */
import { execFileSync } from 'node:child_process'
import { createPublicKey, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** A certificate with its private key, both PEM. */
export interface CertificateAndKey {
  pem: string
  key: string
}

function withDir<T>(prefix: string, body: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), `harness-${prefix}-`))
  try {
    return body(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function openssl(dir: string, args: string[]): void {
  execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' })
}

/** openssl "[CC]YYMMDDHHMMSSZ" form. */
function asn1Time(date: Date): string {
  return date.toISOString().replace(/[-:T]/g, '').replace(/\.\d+Z$/, 'Z')
}

function subject(commonName: string, organization: string): string {
  // openssl -subj escaping: "/" and "=" inside values.
  const escape = (value: string) => value.replace(/[/=]/g, (c) => `\\${c}`)
  return `/CN=${escape(commonName)}/O=${escape(organization)}`
}

const CA_EXTENSIONS = 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n'

/** A CA certificate (EC P-256): a self-signed root when `issuer` is omitted, else issued by `issuer`. */
export function makeCa(commonName: string, issuer?: CertificateAndKey, organization = 'OCPP Harness'): CertificateAndKey {
  return withDir('ca', (dir) => {
    openssl(dir, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key'])
    writeFileSync(join(dir, 'ext.cnf'), CA_EXTENSIONS)
    if (!issuer) {
      writeFileSync(join(dir, 'req.cnf'), `[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=x\n[v3]\n${CA_EXTENSIONS}`)
      openssl(dir, ['req', '-new', '-x509', '-key', 'ca.key', '-sha256', '-days', '3650', '-subj', subject(commonName, organization), '-extensions', 'v3', '-config', 'req.cnf', '-out', 'ca.pem'])
    } else {
      writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
      writeFileSync(join(dir, 'issuer.key'), issuer.key)
      openssl(dir, ['req', '-new', '-key', 'ca.key', '-subj', subject(commonName, organization), '-out', 'ca.csr'])
      openssl(dir, ['x509', '-req', '-in', 'ca.csr', '-CA', 'issuer.pem', '-CAkey', 'issuer.key', '-CAcreateserial', '-sha256', '-days', '3650', '-extfile', 'ext.cnf', '-out', 'ca.pem'])
    }
    return { pem: readFileSync(join(dir, 'ca.pem'), 'utf8'), key: readFileSync(join(dir, 'ca.key'), 'utf8') }
  })
}

export interface LeafOptions {
  organization?: string
  /** Add extendedKeyUsage=clientAuth (TLS client certificate of a Charging Station). */
  clientAuth?: boolean
  /** Validity window; default now-1h .. now+365d. */
  notBefore?: Date
  notAfter?: Date
}

/** An end-entity certificate (EC P-256) issued by `issuer`. No subjectAltName (A00.FR.413). */
export function makeLeaf(commonName: string, issuer: CertificateAndKey, options: LeafOptions = {}): CertificateAndKey {
  return withDir('leaf', (dir) => {
    openssl(dir, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'leaf.key'])
    writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
    writeFileSync(join(dir, 'issuer.key'), issuer.key)
    writeFileSync(
      join(dir, 'ext.cnf'),
      `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n${options.clientAuth ? 'extendedKeyUsage=clientAuth\n' : ''}subjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n`,
    )
    openssl(dir, ['req', '-new', '-key', 'leaf.key', '-subj', subject(commonName, options.organization ?? 'OCPP Harness'), '-out', 'leaf.csr'])
    const notBefore = options.notBefore ?? new Date(Date.now() - 3_600_000)
    const notAfter = options.notAfter ?? new Date(Date.now() + 365 * 86_400_000)
    openssl(dir, [
      'x509', '-req', '-in', 'leaf.csr', '-CA', 'issuer.pem', '-CAkey', 'issuer.key', '-CAcreateserial', '-sha256',
      '-not_before', asn1Time(notBefore), '-not_after', asn1Time(notAfter), '-extfile', 'ext.cnf', '-out', 'leaf.pem',
    ])
    return { pem: readFileSync(join(dir, 'leaf.pem'), 'utf8'), key: readFileSync(join(dir, 'leaf.key'), 'utf8') }
  })
}

export function loadCertificateAndKey(certPath: string, keyPath: string): CertificateAndKey {
  return { pem: readFileSync(certPath, 'utf8'), key: readFileSync(keyPath, 'utf8') }
}

export interface Csr {
  /** PKCS#10, PEM. */
  pem: string
  /** Private key kept by the Test System, PEM. */
  key: string
}

/** PKCS#10 CSR on a fresh EC P-256 key. The key is kept: the station uses it with the signed certificate. */
export function generateCsr(fields: { commonName: string; organization: string; country?: string; organizationalUnit?: string }): Csr {
  return withDir('csr', (dir) => {
    const escape = (value: string) => value.replace(/[/=]/g, (c) => `\\${c}`)
    const subj = `${fields.country ? `/C=${escape(fields.country)}` : ''}/O=${escape(fields.organization)}${fields.organizationalUnit ? `/OU=${escape(fields.organizationalUnit)}` : ''}/CN=${escape(fields.commonName)}`
    openssl(dir, ['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', 'k.pem', '-out', 'r.csr', '-subj', subj])
    return { pem: readFileSync(join(dir, 'r.csr'), 'utf8').trim(), key: readFileSync(join(dir, 'k.pem'), 'utf8') }
  })
}

/** PEM certificates in a chain, leaf first. */
export function splitChain(chain: string): string[] {
  return chain.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []
}

/**
 * Checks that `chainPem` is "a certificate generated from the CSR and signed by the configured
 * root": every link verifies against the next, the last against `rootPem`, and the leaf
 * carries the CSR key. Returns the reason when it does not hold.
 */
export function verifyIssuedChain(chainPem: string, rootPem: string, csrKeyPem: string): { ok: true; leaf: X509Certificate } | { ok: false; reason: string } {
  const parts = splitChain(chainPem)
  if (parts.length === 0) return { ok: false, reason: 'certificateChain contains no PEM certificate' }
  let certificates: X509Certificate[]
  try {
    certificates = parts.map((pem) => new X509Certificate(pem))
  } catch (error) {
    return { ok: false, reason: `certificateChain is not parseable X.509: ${(error as Error).message}` }
  }
  const root = new X509Certificate(rootPem)
  for (let index = 0; index < certificates.length; index++) {
    const issuer = certificates[index + 1] ?? root
    if (!certificates[index].verify(issuer.publicKey)) {
      return { ok: false, reason: `certificate ${index} of the chain is not signed by ${index + 1 < certificates.length ? `certificate ${index + 1}` : 'the configured root'}` }
    }
  }
  const leaf = certificates[0]
  const expected = createPublicKey(csrKeyPem).export({ type: 'spki', format: 'der' })
  const actual = leaf.publicKey.export({ type: 'spki', format: 'der' })
  if (!Buffer.from(expected).equals(Buffer.from(actual))) return { ok: false, reason: 'the leaf certificate does not carry the public key of the CSR' }
  const now = Date.now()
  if (Date.parse(leaf.validFrom) > now + 300_000 || Date.parse(leaf.validTo) < now) return { ok: false, reason: `leaf validity ${leaf.validFrom} .. ${leaf.validTo} does not include now` }
  return { ok: true, leaf }
}

/** Signs a PKCS#10 request with `issuer` (what a CSMS issuer does; used by the engine tests' mock CSMS). */
export function signCsr(csrPem: string, issuer: CertificateAndKey, days = 30): string {
  return withDir('sign', (dir) => {
    writeFileSync(join(dir, 'r.csr'), csrPem)
    writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
    writeFileSync(join(dir, 'issuer.key'), issuer.key)
    writeFileSync(join(dir, 'ext.cnf'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\n')
    openssl(dir, ['x509', '-req', '-in', 'r.csr', '-CA', 'issuer.pem', '-CAkey', 'issuer.key', '-CAcreateserial', '-sha256', '-days', String(days), '-extfile', 'ext.cnf', '-out', 'c.pem'])
    return readFileSync(join(dir, 'c.pem'), 'utf8')
  })
}
