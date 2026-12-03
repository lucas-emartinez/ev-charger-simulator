/**
 * The Test System's ISO 15118 contract-certificate PKI and OCSP responder (src/pki/ocsp.ts),
 * checked against the openssl CLI as an independent OCSP client.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { makeContractChain, OcspResponder } from '../src/pki/ocsp.ts'
import { certificateHashData } from '../src/station/cert.ts'

/** openssl as the OCSP client (asynchronous: the responder runs in this process). stdout + stderr. */
function opensslOcsp(dir: string, url: string, issuer: string, cert: string, chain: ReturnType<typeof makeContractChain>): Promise<string> {
  writeFileSync(join(dir, 'issuer.pem'), issuer)
  writeFileSync(join(dir, 'cert.pem'), cert)
  writeFileSync(join(dir, 'root.pem'), chain.root.pem)
  writeFileSync(join(dir, 'untrusted.pem'), chain.subCas.map((ca) => ca.pem).join(''))
  const args = ['ocsp', '-sha256', '-url', url, '-issuer', 'issuer.pem', '-cert', 'cert.pem', '-CAfile', 'root.pem', '-verify_other', 'untrusted.pem', '-no_nonce']
  return new Promise((resolve) => execFile('openssl', args, { cwd: dir, encoding: 'utf8' }, (_error, stdout, stderr) => resolve(`${stdout}${stderr}`)))
}

test('the contract chain is ECDSA, has two sub-CAs, the eMAID as leaf CN and the responder URL in every AIA', () => {
  const url = 'http://127.0.0.1:1/ocsp/x'
  const chain = makeContractChain('ARMOBC1A2B3C4D5', url)
  const leaf = new X509Certificate(chain.contract.pem)
  assert.equal(leaf.subject.split('\n').find((line) => line.startsWith('CN=')), 'CN=ARMOBC1A2B3C4D5')
  assert.equal(leaf.publicKey.asymmetricKeyType, 'ec')
  assert.equal(chain.subCas.length, 2)
  for (const pem of [chain.contract.pem, ...chain.subCas.map((ca) => ca.pem)]) {
    assert.match(new X509Certificate(pem).infoAccess ?? '', new RegExp(`OCSP - URI:${url.replace(/[.]/g, '\\.')}`))
  }
  assert.ok(leaf.verify(new X509Certificate(chain.subCas[1].pem).publicKey))
  assert.ok(new X509Certificate(chain.subCas[1].pem).verify(new X509Certificate(chain.subCas[0].pem).publicKey))
  assert.ok(new X509Certificate(chain.subCas[0].pem).verify(new X509Certificate(chain.root.pem).publicKey))
  assert.equal(chain.chainPem, [chain.contract.pem, chain.subCas[1].pem, chain.subCas[0].pem].join(''))
  assert.equal(chain.hashData.length, 3)
  assert.deepEqual(chain.hashData[0], { ...certificateHashData(chain.contract.pem, chain.subCas[1].pem), responderURL: url })
})

test('the responder answers good and revoked with a response signed by the issuing CA, and records each request', async () => {
  const responder = await OcspResponder.start(0)
  const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-test-'))
  try {
    const path = '/ocsp/owner-1'
    const url = `${responder.baseUrl}${path.slice('/ocsp'.length)}`
    const good = makeContractChain('ARMOBC0000000G', url)
    const session = responder.serve(path, good)
    const out = await opensslOcsp(dir, url, good.subCas[1].pem, good.contract.pem, good)
    assert.match(out, /Response verify OK/)
    assert.match(out, /cert\.pem: good/)
    // The sub-CA's own status is signed by its issuer (the other sub-CA / the root).
    assert.match(await opensslOcsp(dir, url, good.root.pem, good.subCas[0].pem, good), /cert\.pem: good/)
    assert.equal(session.requests.length, 2)
    const expected = certificateHashData(good.contract.pem, good.subCas[1].pem)
    assert.deepEqual(session.requests[0].certIds, [expected])
    assert.deepEqual(session.requests[0].matched, ['contract'])
    assert.deepEqual(session.requests[0].answers, [{ member: 'contract', status: 'good' }])
    assert.equal(session.requests[0].signer, 'subCa2')
    responder.release(path)

    const revoked = makeContractChain('ARMOBC0000000R', url)
    const revokedSession = responder.serve(path, revoked, { revoked: ['contract'] })
    assert.match(await opensslOcsp(dir, url, revoked.subCas[1].pem, revoked.contract.pem, revoked), /cert\.pem: revoked/)
    assert.deepEqual(revokedSession.requests[0].answers, [{ member: 'contract', status: 'revoked' }])
    responder.release(path)
    // Nothing served on the path any more: unauthorized, as RFC 6960 says for an unknown issuer.
    assert.match(await opensslOcsp(dir, url, good.subCas[1].pem, good.contract.pem, good), /unauthorized|Responder Error/i)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    await responder.close()
  }
})

/** An OCSPRequest built by openssl (no network), as DER. `pairs` are [issuer PEM, certificate PEM]. */
function opensslRequest(dir: string, pairs: Array<[string, string]>): Promise<Buffer> {
  const args = ['ocsp', '-sha256', '-no_nonce', '-reqout', 'req.der']
  pairs.forEach(([issuer, cert], index) => {
    writeFileSync(join(dir, `issuer${index}.pem`), issuer)
    writeFileSync(join(dir, `cert${index}.pem`), cert)
    args.push('-issuer', `issuer${index}.pem`, '-cert', `cert${index}.pem`)
  })
  return new Promise((resolve, reject) =>
    execFile('openssl', args, { cwd: dir }, (error) => (error ? reject(error) : resolve(readFileSync(join(dir, 'req.der'))))),
  )
}

/** openssl reading a response it did not fetch itself; `verify` names how the signer is trusted. stdout + stderr. */
function opensslReadResponse(dir: string, response: Buffer, pairs: Array<[string, string]>, verify: string[]): Promise<string> {
  writeFileSync(join(dir, 'resp.der'), response)
  const args = ['ocsp', '-sha256', '-respin', 'resp.der', ...verify]
  pairs.forEach(([issuer, cert], index) => {
    writeFileSync(join(dir, `issuer${index}.pem`), issuer)
    writeFileSync(join(dir, `cert${index}.pem`), cert)
    args.push('-issuer', `issuer${index}.pem`, '-cert', `cert${index}.pem`)
  })
  return new Promise((resolve) => execFile('openssl', args, { cwd: dir, encoding: 'utf8' }, (_error, stdout, stderr) => resolve(`${stdout}${stderr}`)))
}

test('the responder also answers the RFC 6960 Appendix A.1 GET form and records the method', async () => {
  const responder = await OcspResponder.start(0)
  const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-test-'))
  try {
    const path = '/ocsp/owner-get'
    const url = `${responder.baseUrl}/owner-get`
    const chain = makeContractChain('ARMOBC0000000T', url)
    const session = responder.serve(path, chain)
    const request = await opensslRequest(dir, [[chain.subCas[1].pem, chain.contract.pem]])
    // A.1: GET {url}/{url-encoding of base-64 encoding of the DER encoding of the OCSPRequest}
    const answer = await fetch(`${url}/${encodeURIComponent(request.toString('base64'))}`)
    assert.equal(answer.status, 200)
    assert.equal(answer.headers.get('content-type'), 'application/ocsp-response')
    writeFileSync(join(dir, 'root.pem'), chain.root.pem)
    writeFileSync(join(dir, 'untrusted.pem'), chain.subCas.map((ca) => ca.pem).join(''))
    const verified = await opensslReadResponse(dir, Buffer.from(await answer.arrayBuffer()), [[chain.subCas[1].pem, chain.contract.pem]], ['-CAfile', 'root.pem', '-verify_other', 'untrusted.pem'])
    assert.match(verified, /Response verify OK/)
    assert.match(verified, /cert0\.pem: good/)
    assert.equal(session.requests.length, 1)
    assert.equal(session.requests[0].method, 'GET')
    assert.deepEqual(session.requests[0].certIds, [certificateHashData(chain.contract.pem, chain.subCas[1].pem)])
    assert.equal(session.requests[0].requestBase64, request.toString('base64'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    await responder.close()
  }
})

test('one request whose requestList holds the whole chain gets a SingleResponse for every CertID', async () => {
  const responder = await OcspResponder.start(0)
  const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-test-'))
  try {
    const path = '/ocsp/owner-list'
    const url = `${responder.baseUrl}/owner-list`
    const chain = makeContractChain('ARMOBC0000000M', url)
    const session = responder.serve(path, chain, { revoked: ['contract'] })
    // RFC 6960 4.1.1: requestList SEQUENCE OF Request, here [Sub-CA 1, Sub-CA 2, contract].
    const pairs: Array<[string, string]> = [
      [chain.root.pem, chain.subCas[0].pem],
      [chain.subCas[0].pem, chain.subCas[1].pem],
      [chain.subCas[1].pem, chain.contract.pem],
    ]
    const request = await opensslRequest(dir, pairs)
    const answer = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/ocsp-request' }, body: new Uint8Array(request) })
    // CertIDs of three issuers cannot share one CA-designated signer (RFC 6960 4.2.2.2): the
    // response is signed by the contract certificate's issuer, trusted here explicitly.
    writeFileSync(join(dir, 'signer.pem'), chain.subCas[1].pem)
    const out = await opensslReadResponse(dir, Buffer.from(await answer.arrayBuffer()), pairs, ['-VAfile', 'signer.pem'])
    assert.match(out, /Response verify OK/)
    assert.match(out, /cert0\.pem: good/)
    assert.match(out, /cert1\.pem: good/)
    assert.match(out, /cert2\.pem: revoked/)
    assert.equal(session.requests.length, 1)
    const [exchange] = session.requests
    assert.equal(exchange.status, 'successful')
    assert.deepEqual(exchange.matched, ['subCa1', 'subCa2', 'contract'])
    assert.deepEqual(exchange.answers, [
      { member: 'subCa1', status: 'good' },
      { member: 'subCa2', status: 'good' },
      { member: 'contract', status: 'revoked' },
    ])
    assert.equal(exchange.signer, 'subCa2')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    await responder.close()
  }
})

test('every request is also handed to the case as it arrives (exchange log of the OCSP leg)', async () => {
  const responder = await OcspResponder.start(0)
  const dir = mkdtempSync(join(tmpdir(), 'harness-ocsp-test-'))
  try {
    const path = '/ocsp/owner-2'
    const url = `${responder.baseUrl}/owner-2`
    const chain = makeContractChain('ARMOBC0000000L', url)
    const seen: string[] = []
    responder.serve(path, chain, { revoked: ['contract'], onExchange: (exchange) => seen.push(`${exchange.status} ${exchange.answers.map(({ member, status }) => `${member}:${status}`).join(',')}`) })
    await opensslOcsp(dir, url, chain.subCas[1].pem, chain.contract.pem, chain)
    assert.deepEqual(seen, ['successful contract:revoked'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
    await responder.close()
  }
})

test('every generated chain has CA names of its own, as distinct real PKIs do (stores look issuers up by name)', () => {
  const url = 'http://127.0.0.1:1/ocsp/x'
  const names = (chain: ReturnType<typeof makeContractChain>) => [chain.root, ...chain.subCas].map((ca) => new X509Certificate(ca.pem).subject)
  const first = names(makeContractChain('ARMOBC000000001', url))
  const second = names(makeContractChain('ARMOBC000000002', url))
  assert.equal(new Set([...first, ...second]).size, 6)
})
