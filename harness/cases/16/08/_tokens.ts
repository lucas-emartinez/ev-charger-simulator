/**
 * Prerequisites of the 1.6 "Authorize expired/blocked" scripts: an idTag the Central System has in
 * memory with a given status, configured through the operator's RFID API (POST /api/v1/rfid,
 * PUT /api/v1/rfid/{id}/status). BLOCKED when the product refuses the configuration.
 */
import { randomBytes } from 'node:crypto'
import type { TestContext16 } from '../../../src/dsl/context16.ts'

type Json = Record<string, unknown>

/** A fresh idTag (CiString20, upper case as the product stores it), unknown to everyone. */
export function newIdTag(prefix: string): string {
  return `${prefix}${randomBytes(6).toString('hex').toUpperCase()}`
}

/** Registers `idTag` as one of the operator's cards with extra attributes (e.g. valid_until). */
export async function registerIdTag(t: TestContext16, idTag: string, attributes: Json, capability: string): Promise<void> {
  const response = await t.csms.rest('POST', '/api/v1/rfid', { id_token: idTag, label: capability, ...attributes })
  if (!response.ok) {
    t.blocked(capability, `POST /api/v1/rfid with ${JSON.stringify(attributes)} answered HTTP ${response.status} ${JSON.stringify(response.body)}`)
  }
}

/** Sets the status of a registered card (active | suspended | blocked | lost). */
export async function setIdTagStatus(t: TestContext16, idTag: string, status: string): Promise<void> {
  const list = await t.csms.rest('GET', '/api/v1/rfid?limit=100&include_revoked=true')
  const tokens = ((list.body as Json | undefined)?.tokens ?? []) as Array<{ id: string; id_token: string }>
  const found = tokens.find((entry) => entry.id_token === idTag)
  if (!found) t.blocked(`configure an idTag with status ${status}`, `${idTag} is not listed by GET /api/v1/rfid after registering it: ${JSON.stringify(list.body)}`)
  const response = await t.csms.rest('PUT', `/api/v1/rfid/${found!.id}/status`, { status, reason: 'conformance case' })
  if (!response.ok) {
    t.blocked(`configure an idTag with status ${status}`, `PUT /api/v1/rfid/{id}/status answered HTTP ${response.status} ${JSON.stringify(response.body)}`)
  }
}
