/**
 * ISO 15118 contract-certificate PKI of the Test System and its OCSP responder (block C,
 * TC_C_50..C_52: "iso15118CertificateHashData has a responder URL that points to an OCSP
 * service for Test System").
 *
 * Everything is generated at run time with the openssl CLI into temporary directories and
 * deleted afterwards; no key is ever written into the repository.
 *
 *   V2G root  ->  MO Sub-CA 1  ->  MO Sub-CA 2  ->  contract certificate (CN = eMAID)
 *
 * All four are ECDSA P-256, as ISO 15118-2 requires. Every non-root certificate carries the
 * responder URL in its Authority Information Access (id-ad-ocsp), which is where a CSMS finds
 * the responder of a chain sent in AuthorizeRequest.certificate (TC_C_52).
 *
 * The responder answers RFC 6960 requests in both HTTP forms of Appendix A.1 (POST, and GET with
 * the base-64 request in the URL); the method is recorded, not judged. Every CertID of the
 * requestList gets its SingleResponse. A response is signed by the CA that issued the certificate
 * in question (a CA-designated responder is the issuer itself; for a requestList that mixes
 * issuers, the contract certificate's issuer), with the openssl `ocsp` responder, and every
 * request is recorded with the CertIDs it carried so a case can check "Test System checks that
 * received request ... is valid".
 */
import { execFile, execFileSync } from 'node:child_process'
import { randomBytes, X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { certificateHashData, type CertificateHashData } from '../station/cert.ts'
import type { CertificateAndKey } from './testPki.ts'

const execFileAsync = promisify(execFile)

/** The certificates of a contract chain an OCSP request can ask about. */
export type ChainMember = 'contract' | 'subCa2' | 'subCa1'

/** OCSPRequestDataType of OCPP 2.0.1 (CertificateHashData plus responderURL). */
export interface OcspRequestData extends CertificateHashData {
  responderURL: string
}

export interface ContractChain {
  emaid: string
  responderUrl: string
  root: CertificateAndKey
  /** [MO Sub-CA 1 (issued by the root), MO Sub-CA 2 (issued by Sub-CA 1)]. */
  subCas: [CertificateAndKey, CertificateAndKey]
  contract: CertificateAndKey
  /** PEM chain as a Charging Station sends it: contract, Sub-CA 2, Sub-CA 1 (root omitted). */
  chainPem: string
  /** iso15118CertificateHashData of the chain, same order as `chainPem`, SHA-256. */
  hashData: OcspRequestData[]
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

/** One ECDSA P-256 certificate; self-signed when `issuer` is omitted. */
function issue(commonName: string, extensions: string, issuer?: CertificateAndKey): CertificateAndKey {
  return withDir('v2g', (dir) => {
    openssl(dir, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'k.pem'])
    const subject = `/CN=${commonName.replace(/[/=]/g, (c) => `\\${c}`)}/O=OCPP Harness Test System`
    if (!issuer) {
      writeFileSync(join(dir, 'req.cnf'), `[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=x\n[v3]\n${extensions}`)
      openssl(dir, ['req', '-new', '-x509', '-key', 'k.pem', '-sha256', '-days', '3650', '-subj', subject, '-extensions', 'v3', '-config', 'req.cnf', '-out', 'c.pem'])
    } else {
      writeFileSync(join(dir, 'issuer.pem'), issuer.pem)
      writeFileSync(join(dir, 'issuer.key'), issuer.key)
      writeFileSync(join(dir, 'ext.cnf'), extensions)
      openssl(dir, ['req', '-new', '-key', 'k.pem', '-subj', subject, '-out', 'c.csr'])
      openssl(dir, ['x509', '-req', '-in', 'c.csr', '-CA', 'issuer.pem', '-CAkey', 'issuer.key', '-CAcreateserial', '-sha256', '-days', '365', '-extfile', 'ext.cnf', '-out', 'c.pem'])
    }
    return { pem: readFileSync(join(dir, 'c.pem'), 'utf8'), key: readFileSync(join(dir, 'k.pem'), 'utf8') }
  })
}

/** A fresh V2G root, two MO sub-CAs and a contract certificate whose CN is `emaid`. */
export function makeContractChain(emaid: string, responderUrl: string): ContractChain {
  const aia = `authorityInfoAccess=OCSP;URI:${responderUrl}\n`
  const ca = 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n'
  // A fresh PKI per chain gets names of its own: certificate stores (the CSMS's included) look
  // issuers and trust anchors up by subject name, so two roots with one name would collide.
  const tag = randomBytes(4).toString('hex').toUpperCase()
  const root = issue(`Harness V2G Root CA ${tag}`, ca)
  const subCa1 = issue(`Harness MO Sub-CA 1 ${tag}`, `${ca}authorityKeyIdentifier=keyid\n${aia}`, root)
  const subCa2 = issue(`Harness MO Sub-CA 2 ${tag}`, `${ca}authorityKeyIdentifier=keyid\n${aia}`, subCa1)
  const contract = issue(emaid, `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,nonRepudiation\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n${aia}`, subCa2)
  const pairs: Array<[CertificateAndKey, CertificateAndKey]> = [[contract, subCa2], [subCa2, subCa1], [subCa1, root]]
  return {
    emaid,
    responderUrl,
    root,
    subCas: [subCa1, subCa2],
    contract,
    chainPem: [contract.pem, subCa2.pem, subCa1.pem].join(''),
    hashData: pairs.map(([cert, issuer]) => ({ ...certificateHashData(cert.pem, issuer.pem), responderURL: responderUrl })),
  }
}

/** One request the responder received. */
export interface OcspExchange {
  at: string
  method: string
  contentType?: string
  /** CertIDs of the request, as the CSMS sent them. */
  certIds: CertificateHashData[]
  /** The chain members the CertIDs identify, in requestList order (CertIDs that identify none are left out). */
  matched: ChainMember[]
  /** OCSPResponse responseStatus (RFC 6960 4.2.1). */
  status: 'successful' | 'unauthorized' | 'malformedRequest'
  /** certStatus of every identified member (one SingleResponse each; any other CertID is "unknown"). */
  answers: Array<{ member: ChainMember; status: 'good' | 'revoked' }>
  /** The CA whose key signed the BasicOCSPResponse (a successful response only). */
  signer?: 'subCa2' | 'subCa1' | 'root'
  requestBase64: string
  responseBase64: string
}

export interface OcspSession {
  chain: ContractChain
  requests: OcspExchange[]
}

/** OCSPResponse with only a responseStatus (RFC 6960 4.2.1): malformedRequest(1), unauthorized(6). */
const BARE_STATUS = { malformedRequest: Buffer.from([0x30, 0x03, 0x0a, 0x01, 0x01]), unauthorized: Buffer.from([0x30, 0x03, 0x0a, 0x01, 0x06]) }

const ALGORITHMS: Record<string, CertificateHashData['hashAlgorithm']> = { sha256: 'SHA256', sha384: 'SHA384', sha512: 'SHA512' }

/** Parses `openssl ocsp -req_text` output into CertIDs (only the OCPP hash algorithms). */
export function parseRequestText(text: string): Array<CertificateHashData | { hashAlgorithm: string; issuerNameHash: string; issuerKeyHash: string; serialNumber: string }> {
  const ids = []
  const pattern = /Hash Algorithm: (\S+)\s+Issuer Name Hash: ([0-9A-F]+)\s+Issuer Key Hash: ([0-9A-F]+)\s+Serial Number: ([0-9A-F]+)/gi
  for (const match of text.matchAll(pattern)) {
    ids.push({
      hashAlgorithm: ALGORITHMS[match[1].toLowerCase()] ?? match[1].toUpperCase(),
      issuerNameHash: match[2].toLowerCase(),
      issuerKeyHash: match[3].toLowerCase(),
      serialNumber: match[4].toLowerCase().replace(/^0+(?=.)/, ''),
    })
  }
  return ids
}

/** openssl index.txt time, YYMMDDHHMMSSZ. */
function indexTime(date: Date): string {
  return date.toISOString().replace(/[-:T]/g, '').replace(/\.\d+Z$/, 'Z').slice(2)
}

interface ServedChain {
  session: OcspSession
  revoked: Set<ChainMember>
  onExchange?: (exchange: OcspExchange) => void
}

export class OcspResponder {
  readonly baseUrl: string
  private readonly server: Server
  private readonly sessions = new Map<string, ServedChain>()

  private constructor(server: Server) {
    this.server = server
    const port = (server.address() as AddressInfo).port
    this.baseUrl = `http://127.0.0.1:${port}/ocsp`
  }

  /** Starts a responder on 127.0.0.1:`port` (0 = any free port). */
  static start(port: number): Promise<OcspResponder> {
    return new Promise((resolve, reject) => {
      let responder: OcspResponder | undefined
      const server = createServer((request, response) => {
        const chunks: Buffer[] = []
        let size = 0
        request.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size <= 65_536) chunks.push(chunk)
        })
        request.on('end', () => {
          void responder?.handle(request.method ?? '', request.url ?? '/', request.headers['content-type'], Buffer.concat(chunks)).then(
            (der) => response.writeHead(200, { 'content-type': 'application/ocsp-response', 'content-length': der.length }).end(der),
            () => response.writeHead(500).end(),
          )
        })
      })
      server.once('error', (error: NodeJS.ErrnoException) =>
        reject(error.code === 'EADDRINUSE' ? new Error(`OCSP responder: port ${port} is already in use (HARNESS_OCSP_PORT)`) : error),
      )
      server.listen(port, '127.0.0.1', () => {
        responder = new OcspResponder(server)
        resolve(responder)
      })
    })
  }

  private static sharedResponder: Promise<OcspResponder> | undefined

  /** The runner's responder on the port the CSMS allow-lists; started on first use, kept for the process. */
  static shared(port: number): Promise<OcspResponder> {
    if (!OcspResponder.sharedResponder) {
      OcspResponder.sharedResponder = OcspResponder.start(port).then((responder) => {
        responder.server.unref()
        return responder
      })
      OcspResponder.sharedResponder.catch(() => (OcspResponder.sharedResponder = undefined))
    }
    return OcspResponder.sharedResponder
  }

  /**
   * Serves the statuses of `chain` on `path` (e.g. /ocsp/<operator id>) until `release`.
   * `onExchange` sees every request as it is answered (the case's exchange log).
   */
  serve(path: string, chain: ContractChain, options: { revoked?: ChainMember[]; onExchange?: (exchange: OcspExchange) => void } = {}): OcspSession {
    if (this.sessions.has(path)) throw new Error(`OCSP responder: ${path} is already served`)
    const session: OcspSession = { chain, requests: [] }
    this.sessions.set(path, { session, revoked: new Set(options.revoked ?? []), onExchange: options.onExchange })
    return session
  }

  release(path: string): void {
    this.sessions.delete(path)
  }

  close(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()))
  }

  /**
   * The served session and the DER OCSPRequest of one HTTP request. RFC 6960 Appendix A.1 allows
   * both forms: POST with the DER as body, and GET {url}/{url-encoding of base-64 of the DER}.
   * Any other method carries no request (malformedRequest).
   */
  private locate(method: string, url: string, body: Buffer): { entry: ServedChain | undefined; der: Buffer } {
    const pathname = url.split('?')[0]
    if (method === 'POST') return { entry: this.sessions.get(pathname), der: body }
    if (method !== 'GET') return { entry: this.sessions.get(pathname), der: Buffer.alloc(0) }
    const decode = (encoded: string) => {
      try {
        return Buffer.from(decodeURIComponent(encoded), 'base64')
      } catch {
        return Buffer.alloc(0)
      }
    }
    // The base-64 text may itself contain "/" when the client did not url-encode it.
    for (const [path, entry] of this.sessions) {
      if (pathname.startsWith(`${path}/`)) return { entry, der: decode(pathname.slice(path.length + 1)) }
    }
    const unserved = /^\/ocsp\/[^/]+\/(.+)$/.exec(pathname)
    return { entry: undefined, der: unserved ? decode(unserved[1]) : Buffer.alloc(0) }
  }

  private async handle(method: string, url: string, contentType: string | undefined, raw: Buffer): Promise<Buffer> {
    const { entry, der: body } = this.locate(method, url, raw)
    const record = (exchange: Omit<OcspExchange, 'at' | 'method' | 'contentType' | 'requestBase64'>) => {
      const full: OcspExchange = { at: new Date().toISOString(), method, contentType, requestBase64: body.toString('base64'), ...exchange }
      entry?.session.requests.push(full)
      entry?.onExchange?.(full)
      return Buffer.from(exchange.responseBase64, 'base64')
    }
    if (body.length === 0) {
      return record({ certIds: [], matched: [], answers: [], status: 'malformedRequest', responseBase64: BARE_STATUS.malformedRequest.toString('base64') })
    }
    const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-'))
    try {
      writeFileSync(join(dir, 'req.der'), body)
      let text: string
      try {
        text = (await execFileAsync('openssl', ['ocsp', '-reqin', 'req.der', '-req_text'], { cwd: dir })).stdout
      } catch {
        return record({ certIds: [], matched: [], answers: [], status: 'malformedRequest', responseBase64: BARE_STATUS.malformedRequest.toString('base64') })
      }
      const certIds = parseRequestText(text) as CertificateHashData[]
      if (certIds.length === 0) return record({ certIds, matched: [], answers: [], status: 'malformedRequest', responseBase64: BARE_STATUS.malformedRequest.toString('base64') })
      if (!entry) return record({ certIds, matched: [], answers: [], status: 'unauthorized', responseBase64: BARE_STATUS.unauthorized.toString('base64') })
      const { chain } = entry.session
      const members: Array<[ChainMember, CertificateAndKey, CertificateAndKey, NonNullable<OcspExchange['signer']>]> = [
        ['contract', chain.contract, chain.subCas[1], 'subCa2'],
        ['subCa2', chain.subCas[1], chain.subCas[0], 'subCa1'],
        ['subCa1', chain.subCas[0], chain.root, 'root'],
      ]
      const identify = (id: CertificateHashData) =>
        members.find(([, cert, issuer]) => {
          if (!Object.values(ALGORITHMS).includes(id.hashAlgorithm)) return false
          const expected = certificateHashData(cert.pem, issuer.pem, id.hashAlgorithm)
          return expected.issuerNameHash === id.issuerNameHash && expected.issuerKeyHash === id.issuerKeyHash && expected.serialNumber === id.serialNumber
        })
      // Every CertID of the requestList is answered (RFC 6960 4.2.1: one SingleResponse each).
      const found = certIds.map(identify).filter((member) => member !== undefined)
      // RFC 6960 2.3: a responder that cannot answer for any issuer returns "unauthorized".
      if (found.length === 0) return record({ certIds, matched: [], answers: [], status: 'unauthorized', responseBase64: BARE_STATUS.unauthorized.toString('base64') })
      const lines = found.map(([member, cert]) => {
        const revoked = entry.revoked.has(member)
        const x509 = new X509Certificate(cert.pem)
        const serial = x509.serialNumber.toUpperCase().replace(/^(00)+(?=..)/, '')
        return [revoked ? 'R' : 'V', indexTime(new Date(x509.validTo)), revoked ? indexTime(new Date(Date.now() - 3_600_000)) : '', serial.length % 2 ? `0${serial}` : serial, 'unknown', `/CN=${member}`].join('\t')
      })
      writeFileSync(join(dir, 'index.txt'), `${[...new Set(lines)].join('\n')}\n`)
      // openssl takes every issuer with -CA and answers each CertID from the one it names.
      writeFileSync(join(dir, 'ca.pem'), [...new Set(found.map(([, , issuer]) => issuer.pem))].join(''))
      // One BasicOCSPResponse has one signature. A CA-designated responder (RFC 6960 4.2.2.2) can
      // be authorized for CertIDs of one issuer only, so a request mixing issuers is signed by the
      // issuer of the contract certificate when it is asked about (the status the cases rely on),
      // else by the issuer of the first identified member.
      const [, , signerIssuer, signer] = found.find(([member]) => member === 'contract') ?? found[0]
      writeFileSync(join(dir, 'signer.pem'), signerIssuer.pem)
      writeFileSync(join(dir, 'signer.key'), signerIssuer.key)
      await execFileAsync('openssl', ['ocsp', '-index', 'index.txt', '-CA', 'ca.pem', '-rsigner', 'signer.pem', '-rkey', 'signer.key', '-reqin', 'req.der', '-respout', 'resp.der', '-ndays', '1'], { cwd: dir })
      return record({
        certIds,
        matched: found.map(([member]) => member),
        answers: found.map(([member]) => ({ member, status: entry.revoked.has(member) ? 'revoked' : 'good' })),
        signer,
        status: 'successful',
        responseBase64: readFileSync(join(dir, 'resp.der')).toString('base64'),
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
}
