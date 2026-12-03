/**
 * Helpers shared by the C and D cases: extra idTokens ("<Configured valid_idtoken2_idtoken>",
 * "<Configured blocked_idtoken_idtoken>", ...) configured at the CSMS through its REST API only.
 */
import { randomBytes } from 'node:crypto'
import type { TestContext } from '../../../src/dsl/context.ts'
import type { IdToken } from '../../../src/station/model.ts'

type Json = Record<string, unknown>

export function newIdToken(prefix: string): IdToken {
  return { idToken: `${prefix}${randomBytes(7).toString('hex').toUpperCase()}`, type: 'ISO14443' }
}

/** Registers `token` in the operator's RFID list (the CSMS' "valid idToken" configuration). */
export async function registerToken(t: TestContext, token: IdToken, label: string): Promise<void> {
  await t.csms.registerIdToken(token, label)
}

/** Sets the status (`active | suspended | blocked | lost`) of an already registered token. */
export async function setTokenStatus(t: TestContext, token: IdToken, status: string): Promise<void> {
  const list = await t.csms.rest('GET', '/api/v1/rfid?limit=100&include_revoked=true')
  const tokens = ((list.body as Json | undefined)?.tokens ?? []) as Array<{ id: string; id_token: string }>
  const found = tokens.find((entry) => entry.id_token === token.idToken)
  if (!found) t.fail(`Token ${token.idToken} is not listed by GET /rfid after registering it`, { received: list.body })
  const response = await t.csms.rest('PUT', `/api/v1/rfid/${found.id}/status`, { status, reason: 'conformance case' })
  if (!response.ok) t.fail(`The CSMS refused to set the token status to ${status}`, { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
}

/**
 * Tries to configure a token attribute the product API might not offer (a group, an expiry).
 * Returns when the CSMS accepted it; throws BLOCKED with the CSMS answer when it did not.
 */
export async function configureTokenAttribute(t: TestContext, token: IdToken, attribute: Json, capability: string): Promise<void> {
  const response = await t.csms.rest('POST', '/api/v1/rfid', { id_token: token.idToken, label: capability, ...attribute })
  if (!response.ok) {
    t.blocked(capability, `POST /api/v1/rfid with ${JSON.stringify(attribute)} answered HTTP ${response.status} ${JSON.stringify(response.body)}: the product has no way to configure this`)
  }
}

/**
 * Gives `token` an OCPP group at the CSMS through the operator's RFID API
 * (POST /api/v1/rfid with group_id; the group is a Central idToken). It is the token's own
 * authorization data, the one the CSMS answers in idTokenInfo.groupIdToken.
 */
export async function configureTokenGroup(t: TestContext, token: IdToken, group: string, label: string): Promise<void> {
  await configureTokenAttribute(t, token, { group_id: group }, label)
}

/**
 * "Two valid idTokens with the same GroupId are configured": both tokens get the same group in
 * the operator's RFID list (POST /api/v1/rfid with group_id). With `localList` the same entries,
 * with the same group, are also sent to the station's Local Authorization List
 * (POST /local-auth/{id}/list), for the "... with Local Authorization List" scripts.
 * Returns the configured group.
 */
export async function configureSameGroup(t: TestContext, tokens: IdToken[], options: { localList: boolean }): Promise<string> {
  const group = `G${randomBytes(6).toString('hex').toUpperCase()}`
  for (const token of tokens) await configureTokenGroup(t, token, group, 'grouped idToken')
  if (!options.localList) return group
  // A differential update is refused until the CSMS has a verified snapshot of the station's list
  // (HTTP 409, "the list needs a full synchronization"), so the full list is sent.
  const response = await t.csms.rest('POST', `/api/v1/local-auth/${t.csms.station.chargerId}/list`, {
    entries: tokens.map((token) => ({ id_token: token.idToken, token_type: token.type, status: 'Accepted', group_id: group })),
  })
  if (!response.ok) {
    t.fail(`The CSMS refused to configure the idTokens with group ${group}`, { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
  }
  return group
}

/** Tool validation shared by the GroupId cases: idTokenInfo.status Accepted and the configured groupIdToken. */
export function assertAcceptedWithGroup(t: TestContext, response: Json, group: string, message: string): void {
  t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', `${message}.idTokenInfo.status`)
  t.equal(t.get(response, 'idTokenInfo.groupIdToken.idToken'), group, `${message}.idTokenInfo.groupIdToken.idToken`)
}

/**
 * "State is EnergyTransferStarted for EVSE n with idToken X": the official Authorized and
 * EnergyTransferStarted steps for an arbitrary EVSE and idToken (core: t.state.energyTransferStartedOn).
 */
export async function energyTransferStartedOn(t: TestContext, evseId: number, token: IdToken): Promise<void> {
  await t.state.energyTransferStartedOn(evseId, token)
}
