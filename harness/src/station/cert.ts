/**
 * Minimal X.509 helpers: CertificateHashData as defined by OCPP 2.0.1 (Part 2, CertificateHashDataType),
 * which reuses the OCSP CertID construction of RFC 6960:
 *   issuerNameHash = H(DER of the issuer distinguished name)
 *   issuerKeyHash  = H(issuer public key, BIT STRING contents without the unused-bits octet)
 *   serialNumber   = hex serial without leading zeroes
 *
 * For a self-signed (root) certificate the issuer key is the certificate's own key, which is
 * the case for every CA certificate a CSMS installs through InstallCertificate. For a
 * non-self-signed certificate the caller should pass the issuer certificate.
 */
import { createHash, X509Certificate } from 'node:crypto'

interface Tlv {
  tag: number
  /** Offset of the tag octet. */
  start: number
  /** Offset of the first content octet. */
  contentStart: number
  /** Offset one past the last content octet. */
  end: number
}

function readTlv(der: Buffer, offset: number): Tlv {
  const tag = der[offset]
  let length = der[offset + 1]
  let contentStart = offset + 2
  if (length & 0x80) {
    const octets = length & 0x7f
    length = 0
    for (let i = 0; i < octets; i++) length = (length << 8) | der[contentStart + i]
    contentStart += octets
  }
  return { tag, start: offset, contentStart, end: contentStart + length }
}

function children(der: Buffer, parent: Tlv): Tlv[] {
  const list: Tlv[] = []
  let offset = parent.contentStart
  while (offset < parent.end) {
    const child = readTlv(der, offset)
    list.push(child)
    offset = child.end
  }
  return list
}

export function pemToDer(pem: string): Buffer {
  const body = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(pem)
  if (!body) throw new Error('Not a PEM certificate')
  return Buffer.from(body[1].replace(/\s+/g, ''), 'base64')
}

export function isPemCertificate(pem: unknown): pem is string {
  if (typeof pem !== 'string') return false
  try {
    // Throws on anything that is not a parseable X.509 certificate.
    new X509Certificate(pem)
    return true
  } catch {
    return false
  }
}

interface CertificateParts {
  issuerDer: Buffer
  publicKey: Buffer
  serialHex: string
}

function parts(pem: string): CertificateParts {
  const der = pemToDer(pem)
  const certificate = readTlv(der, 0)
  const tbs = children(der, certificate)[0]
  const fields = children(der, tbs)
  // Optional explicit [0] version precedes the serial number.
  const base = fields[0].tag === 0xa0 ? 1 : 0
  const serial = fields[base]
  const issuer = fields[base + 2]
  const spki = fields[base + 5]
  const bitString = children(der, spki)[1]
  const serialHex = der.subarray(serial.contentStart, serial.end).toString('hex').replace(/^0+(?=.)/, '')
  return {
    issuerDer: der.subarray(issuer.start, issuer.end),
    // Skip the leading "unused bits" octet of the BIT STRING.
    publicKey: der.subarray(bitString.contentStart + 1, bitString.end),
    serialHex,
  }
}

export interface CertificateHashData {
  hashAlgorithm: 'SHA256' | 'SHA384' | 'SHA512'
  issuerNameHash: string
  issuerKeyHash: string
  serialNumber: string
}

export function certificateHashData(
  pem: string,
  issuerPem?: string,
  hashAlgorithm: CertificateHashData['hashAlgorithm'] = 'SHA256',
): CertificateHashData {
  const own = parts(pem)
  const issuerKey = issuerPem ? parts(issuerPem).publicKey : own.publicKey
  const digest = (data: Buffer) => createHash(hashAlgorithm.toLowerCase()).update(data).digest('hex')
  return {
    hashAlgorithm,
    issuerNameHash: digest(own.issuerDer),
    issuerKeyHash: digest(issuerKey),
    serialNumber: own.serialHex,
  }
}
