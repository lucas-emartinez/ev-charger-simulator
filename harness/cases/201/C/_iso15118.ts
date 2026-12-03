/**
 * ISO 15118 contract-certificate set-up shared by TC_C_50..TC_C_52 (C07, Plug and Charge
 * authorization online).
 *
 * The Test System's contract PKI and OCSP service (src/pki/ocsp.ts) are generated for each case
 * with openssl into temporary directories: a fresh ECDSA V2G root, two MO sub-CAs and a contract
 * certificate whose CN is the configured idToken, with the case's responder URL in every AIA.
 * The CSMS only sends OCSP requests to URLs its deployment allow-lists per operator
 * (OCPP_OCSP_CONFIG_PATH, written by scripts/backend.ts for every PKI pool operator), so these
 * cases borrow a pool operator (`pkiIssuer: true`) and serve its own path of the runner's
 * responder for the duration of the case.
 *
 * CSMS configuration done here, through the operator API only:
 *   - the V2G root of the chain is enrolled as the operator's V2G trust anchor
 *     (POST /protocol-security/{id}/trust-anchors). TC_C_52 lists it as a prerequisite ("signed
 *     by the configured V2GRoot or MORoot certificate at the CSMS"); TC_C_50/51 need it too,
 *     since the CSMS cannot validate an OCSP response signed inside a chain it does not trust.
 *   - nothing else: the CSMS is given no OCSP response and no copy of the contract chain
 *     ("CSMS does not have a cached OCSP response for the contract certificate").
 *
 * Deployment configuration the scripts do not have: the reference CSMS binds an eMAID
 * to a contract certificate it only knows by CertID (hash data alone, the "Online - Local" cases
 * TC_C_50/51) only for operators with `trust_station_contract_binding` in OCPP_OCSP_CONFIG_PATH
 * (default off). The launcher opts every pool operator in; `stationLocalContractBinding` records it
 * as an EXTRA MANUAL ACTION of those cases.
 */
import type { TestContext } from '../../../src/dsl/context.ts'
import { makeContractChain, OcspResponder, type ChainMember, type ContractChain, type OcspExchange, type OcspSession } from '../../../src/pki/ocsp.ts'

export interface ContractSetup {
  chain: ContractChain
  session: OcspSession
  release: () => void
}

/** Builds the contract chain for `contractId`, trusts its root at the CSMS and serves its OCSP status. */
export async function contractCertificateSetup(t: TestContext, contractId: string, options: { revoked?: ChainMember[] } = {}): Promise<ContractSetup> {
  const { url, path, port } = t.csms.ocspResponder()
  const chain = makeContractChain(contractId, url)
  await t.csms.enrollTrustAnchor('V2G', chain.root.pem)
  const responder = await OcspResponder.shared(port)
  const session = responder.serve(path, chain, {
    revoked: options.revoked,
    onExchange: (exchange) => logOcsp(t, exchange),
  })
  t.log.note(`Test System OCSP service on ${url}; contract chain: CN=${contractId}, 2 MO sub-CAs, ECDSA P-256${options.revoked?.length ? `, revoked: ${options.revoked.join(', ')}` : ''}`)
  return { chain, session, release: () => responder.release(path) }
}

function logOcsp(t: TestContext, exchange: OcspExchange): void {
  t.log.add({
    direction: 'CSMS->OCSP',
    kind: 'OCSP',
    action: `${exchange.method} OCSPRequest`,
    body: { contentType: exchange.contentType, certIds: exchange.certIds },
  })
  t.log.add({
    direction: 'OCSP->CSMS',
    kind: 'OCSP',
    action: 'OCSPResponse',
    body: { responseStatus: exchange.status, certStatus: exchange.answers, signedBy: exchange.signer ?? null },
  })
}

/**
 * Tool validation "Test System checks that received request for ... is valid": every request the
 * CSMS sent is an RFC 6960 request in either HTTP form of Appendix A.1 (POST with
 * application/ocsp-request, or GET) that the responder could parse, each
 * CertID of its requestList identifies a member of the configured chain (one request may carry
 * several), and the contract certificate's CertID is among those requested. Returns the requests.
 */
export function assertValidOcspRequests(t: TestContext, setup: ContractSetup, what: string, authorizeResponse: unknown): OcspExchange[] {
  const requests = setup.session.requests
  t.assert(requests.length > 0, `The CSMS must send an OCSP request for ${what} to the responder URL`, {
    expected: `at least one OCSP request on ${setup.chain.responderUrl}`,
    received: `no request reached the Test System OCSP service; the CSMS answered AuthorizeResponse ${JSON.stringify(authorizeResponse)}`,
  })
  for (const request of requests) {
    // RFC 6960 Appendix A.1: POST carries Content-Type application/ocsp-request; GET carries the
    // request in the URL and has no body. The method itself is information, not a requirement.
    if (request.method === 'POST') t.equal(request.contentType?.split(';')[0].trim().toLowerCase(), 'application/ocsp-request', 'OCSP request Content-Type (POST)')
    t.assert(request.status !== 'malformedRequest', 'The OCSP request must be a valid RFC 6960 OCSPRequest', { expected: 'parsable OCSPRequest with a CertID', received: request.requestBase64 })
    t.assert(request.certIds.length > 0 && request.matched.length === request.certIds.length, `Every CertID of the OCSP request must identify a certificate of ${what}`, {
      expected: setup.chain.hashData.map(({ responderURL: _url, ...id }) => id),
      received: request.certIds,
    })
  }
  t.assert(requests.some((request) => request.matched.includes('contract')), 'The CSMS must request the status of the contract certificate itself', {
    expected: 'a CertID of the contract certificate among the CertIDs requested',
    received: requests.map((request) => request.matched),
  })
  return requests
}

/**
 * EXTRA MANUAL ACTION of the "Online - Local" cases: the operator's deployment trusts the station's
 * local eMAID binding of contract certificates (`trust_station_contract_binding`, read by the CSMS
 * at startup). Without it the CSMS answers hash-only Authorize for an unseen contract with
 * ContractCancelled/Invalid by design; a test CSMS started without it is a harness environment
 * problem (ERROR), not a CSMS result.
 */
export async function stationLocalContractBinding(t: TestContext, step: number | string): Promise<void> {
  await t.extraManualAction(
    step,
    'The operator opts in to trust the Charging Station\'s local eMAID binding of contract certificates the CSMS only knows by CertID',
    'the deployment file OCPP_OCSP_CONFIG_PATH (trust_station_contract_binding: true for the operator, read at startup)',
    async () => {
      if (!t.csms.stationContractBinding()) {
        throw new Error('The test CSMS was started without trust_station_contract_binding for the PKI pool operators; restart it with scripts/backend.ts (down, then up)')
      }
    },
  )
}
