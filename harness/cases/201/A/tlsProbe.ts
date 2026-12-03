/**
 * Helpers private to block A: TLS inspection of the CSMS endpoint (the "Test System" side of
 * the handshake steps) and CSR generation. Not a case (the loader only takes TC_*_CSMS.ts).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { connect as netConnect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect as tlsConnect, type TLSSocket } from 'node:tls'
import { X509Certificate } from 'node:crypto'

export interface Endpoint {
  host: string
  port: number
  tls: boolean
}

export function endpointOf(wsUrl: string): Endpoint {
  const url = new URL(wsUrl)
  return { host: url.hostname, port: Number(url.port || (url.protocol === 'wss:' ? 443 : 80)), tls: url.protocol === 'wss:' }
}

export interface HandshakeResult {
  ok: boolean
  protocol?: string | null
  cipher?: string
  /** Server certificate (leaf) as presented in the handshake. */
  certificate?: X509Certificate
  error?: string
}

export interface HandshakeOptions {
  ca: string
  minVersion?: 'TLSv1.2' | 'TLSv1.3'
  maxVersion?: 'TLSv1.2' | 'TLSv1.3'
  ciphers?: string
  timeoutMs?: number
  /** Client certificate and key (security profile 3). */
  cert?: string
  key?: string
}

/** One TLS handshake against the endpoint, verifying the server certificate against `ca`. */
export function handshake(endpoint: Endpoint, options: HandshakeOptions): Promise<HandshakeResult> {
  return new Promise((resolve) => {
    let socket: TLSSocket | undefined
    const timer = setTimeout(() => {
      socket?.destroy()
      resolve({ ok: false, error: `handshake timed out after ${options.timeoutMs ?? 5000} ms` })
    }, options.timeoutMs ?? 5000)
    socket = tlsConnect(
      {
        host: endpoint.host,
        port: endpoint.port,
        servername: endpoint.host,
        ca: options.ca,
        minVersion: options.minVersion,
        maxVersion: options.maxVersion,
        ciphers: options.ciphers,
        cert: options.cert,
        key: options.key,
        rejectUnauthorized: true,
      },
      () => {
        clearTimeout(timer)
        const peer = socket!.getPeerCertificate(true)
        const result: HandshakeResult = {
          ok: true,
          protocol: socket!.getProtocol(),
          cipher: socket!.getCipher()?.name,
          certificate: peer?.raw ? new X509Certificate(peer.raw) : undefined,
        }
        socket!.end()
        resolve(result)
      },
    )
    socket.on('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, error: error.message })
    })
  })
}

/**
 * Sends a hand-built ClientHello that offers only `legacyVersion` (0x0301 = TLS 1.0,
 * 0x0302 = TLS 1.1), without the supported_versions extension, and reports what the server did.
 * Built by hand so the result does not depend on what the local OpenSSL still agrees to offer.
 */
export function legacyClientHello(endpoint: Endpoint, legacyVersion: 0x0301 | 0x0302, timeoutMs = 5000): Promise<{ outcome: 'alert' | 'closed' | 'server_hello'; detail: string }> {
  const random = Buffer.alloc(32, 7)
  // RSA_AES_128_CBC_SHA, RSA_AES_256_CBC_SHA, ECDHE_RSA_AES_128_CBC_SHA, ECDHE_RSA_AES_256_CBC_SHA, RSA_AES_128_GCM_SHA256
  const suites = Buffer.from([0x00, 0x2f, 0x00, 0x35, 0xc0, 0x13, 0xc0, 0x14, 0x00, 0x9c])
  const body = Buffer.concat([
    Buffer.from([legacyVersion >> 8, legacyVersion & 0xff]),
    random,
    Buffer.from([0x00]), // empty session id
    Buffer.from([suites.length >> 8, suites.length & 0xff]),
    suites,
    Buffer.from([0x01, 0x00]), // null compression
  ])
  const handshakeMessage = Buffer.concat([Buffer.from([0x01, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff]), body])
  const record = Buffer.concat([Buffer.from([0x16, 0x03, 0x01, (handshakeMessage.length >> 8) & 0xff, handshakeMessage.length & 0xff]), handshakeMessage])
  return new Promise((resolve) => {
    const socket = netConnect({ host: endpoint.host, port: endpoint.port })
    const timer = setTimeout(() => {
      socket.destroy()
      resolve({ outcome: 'closed', detail: `no answer within ${timeoutMs} ms (connection dropped by the probe)` })
    }, timeoutMs)
    const finish = (value: { outcome: 'alert' | 'closed' | 'server_hello'; detail: string }) => {
      clearTimeout(timer)
      socket.destroy()
      resolve(value)
    }
    socket.on('connect', () => socket.write(record))
    socket.once('data', (data) => {
      if (data[0] === 0x15) finish({ outcome: 'alert', detail: `TLS alert level=${data[5]} description=${data[6]}` })
      else if (data[0] === 0x16 && data[5] === 0x02) finish({ outcome: 'server_hello', detail: `ServerHello with version 0x${data.subarray(9, 11).toString('hex')}` })
      else finish({ outcome: 'closed', detail: `unexpected bytes ${data.subarray(0, 8).toString('hex')}` })
    })
    socket.on('error', (error) => finish({ outcome: 'closed', detail: `socket error ${error.message}` }))
    socket.on('close', () => finish({ outcome: 'closed', detail: 'connection closed by the server without a TLS alert' }))
  })
}

/** PKCS#10 CSR (PEM, EC prime256v1) for the given subject. The private key is discarded. */
export function generateCsr(subject: { country: string; organization: string; organizationalUnit?: string; commonName: string }): string {
  const dir = mkdtempSync(join(tmpdir(), 'harness-csr-'))
  try {
    const subj = `/C=${subject.country}/O=${subject.organization}${subject.organizationalUnit ? `/OU=${subject.organizationalUnit}` : ''}/CN=${subject.commonName}`
    execFileSync('openssl', ['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'r.csr'), '-subj', subj], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return readFileSync(join(dir, 'r.csr'), 'utf8').trim()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Key strength of a certificate, in bits, and its family. */
export function keyInfo(certificate: X509Certificate): { family: 'rsa' | 'ec' | 'other'; bits: number; detail: string } {
  const key = certificate.publicKey
  const details = key.asymmetricKeyDetails ?? {}
  if (key.asymmetricKeyType === 'rsa') return { family: 'rsa', bits: details.modulusLength ?? 0, detail: `RSA ${details.modulusLength} bits` }
  if (key.asymmetricKeyType === 'ec') {
    const curve = details.namedCurve ?? 'unknown'
    const bits = ({ prime256v1: 256, secp256r1: 256, secp384r1: 384, secp521r1: 521, secp224r1: 224 } as Record<string, number>)[curve] ?? 0
    return { family: 'ec', bits, detail: `EC ${curve} (${bits} bits)` }
  }
  return { family: 'other', bits: 0, detail: String(key.asymmetricKeyType) }
}

/** The four cipher suites every OCPP 2.0.1 TLS endpoint must support (A00.FR.318 / .418). */
export const OCPP_CIPHER_SUITES = [
  { standard: 'TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256', node: 'ECDHE-ECDSA-AES128-GCM-SHA256' },
  { standard: 'TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384', node: 'ECDHE-ECDSA-AES256-GCM-SHA384' },
  { standard: 'TLS_RSA_WITH_AES_128_GCM_SHA256', node: 'AES128-GCM-SHA256' },
  { standard: 'TLS_RSA_WITH_AES_256_GCM_SHA384', node: 'AES256-GCM-SHA384' },
] as const

/**
 * Probes each suite alone over TLS 1.2. Returns the suites that did not negotiate, with the
 * reason. The script requires all four ("AND"), so any entry is a deviation: a CSMS that
 * presents only an RSA certificate cannot negotiate the ECDSA suites, and that is exactly what
 * the validation is meant to catch.
 */
export async function unsupportedCipherSuites(
  endpoint: Endpoint,
  options: { ca: string; cert?: string; key?: string },
  note: (text: string) => void,
  /** Receives the server certificate presented in each successful probe (a CSMS may present one per key type). */
  presented?: (certificate: X509Certificate, suite: string) => void,
): Promise<string[]> {
  const missing: string[] = []
  for (const suite of OCPP_CIPHER_SUITES) {
    const probe = await handshake(endpoint, { ...options, minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', ciphers: suite.node })
    if (probe.ok && probe.certificate) presented?.(probe.certificate, suite.standard)
    if (probe.ok && probe.cipher === suite.node) {
      note(`${suite.standard}: supported${probe.certificate ? ` (server key ${keyInfo(probe.certificate).detail})` : ''}`)
    } else {
      missing.push(`${suite.standard} (${probe.error ?? `negotiated ${probe.cipher}`})`)
    }
  }
  return missing
}
