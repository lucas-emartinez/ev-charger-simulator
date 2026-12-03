import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { redact, redactRaw, redactText, safeUrl } from './redact'

const SECRET = 'unit-test-secret-0123456789'
const leaks = (value: unknown) => JSON.stringify(value).includes(SECRET)

describe('redact', () => {
  test('1.6 ChangeConfiguration and GetConfiguration AuthorizationKey values', () => {
    const change = redact({ key: 'AuthorizationKey', value: SECRET })
    assert.equal(leaks(change), false)
    assert.deepEqual(change, { key: 'AuthorizationKey', value: `<redacted len=${SECRET.length}>` })
    const get = redact({ configurationKey: [{ key: 'AuthorizationKey', readonly: false, value: SECRET }, { key: 'HeartbeatInterval', readonly: false, value: '60' }] })
    assert.equal(leaks(get), false)
    assert.equal(get.configurationKey[1].value, '60')
  })

  test('2.0.1 SetVariables, GetVariables and NotifyReport BasicAuthPassword values', () => {
    const set = redact({ setVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: SECRET }, { component: { name: 'OCPPCommCtrlr' }, variable: { name: 'HeartbeatInterval' }, attributeValue: '30' }] })
    assert.equal(leaks(set), false)
    assert.equal(set.setVariableData[1].attributeValue, '30')
    assert.equal(leaks(redact({ getVariableResult: [{ attributeStatus: 'Accepted', component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: SECRET }] })), false)
    assert.equal(leaks(redact({ reportData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, variableAttribute: [{ type: 'Actual', value: SECRET }] }] })), false)
  })

  test('credential keys at any depth, in OCPP frames and REST bodies', () => {
    const frame = [2, 'm1', 'SetNetworkProfile', { configurationSlot: 1, connectionData: { ocppCsmsUrl: 'wss://csms.example', basicAuthPassword: SECRET } }]
    assert.equal(leaks(redact(frame)), false)
    assert.equal(leaks(redact({ command: 'set_basic_auth_password', password: SECRET })), false)
    assert.equal(leaks(redact({ ocpp_id: 'CHG-TEST', authorization_key: SECRET })), false)
    assert.equal(leaks(redact({ access_token: SECRET, user: { id: 'u1' } })), false)
    assert.deepEqual(redact({ idToken: { idToken: 'TAG-001', type: 'ISO14443' } }), { idToken: { idToken: 'TAG-001', type: 'ISO14443' } })
  })

  test('PEM blocks, Authorization headers and URL credentials inside text', () => {
    const pem = `-----BEGIN PRIVATE KEY-----\nMIIE${SECRET}\n-----END PRIVATE KEY-----`
    assert.ok(redactText(`key: ${pem}`).includes('<redacted PEM PRIVATE KEY'))
    assert.equal(redactText(pem).includes(SECRET), false)
    assert.equal(redactText(`-----BEGIN CERTIFICATE-----\n${SECRET}\n-----END CERTIFICATE-----`).includes(SECRET), false)
    assert.equal(redactText(`Authorization: Basic ${Buffer.from(`CHG-1:${SECRET}`).toString('base64')}`), 'Authorization: Basic <redacted>')
    assert.equal(redactText(`Bearer eyJ.${SECRET}`), 'Bearer <redacted>')
    assert.equal(redactText('Basic authentication failed'), 'Basic authentication failed')
    assert.equal(redactText(`psql postgres://dev:${SECRET}@localhost:5432/db`).includes(SECRET), false)
    assert.equal(safeUrl(`wss://CHG-1:${SECRET}@csms.example/ocpp`), 'wss://csms.example/ocpp')
    assert.equal(safeUrl('ws://127.0.0.1:9000/'), 'ws://127.0.0.1:9000/')
  })

  test('raw frames are re-serialized redacted; the input is not modified', () => {
    const payload = { key: 'AuthorizationKey', value: SECRET }
    const raw = JSON.stringify([2, 'm1', 'ChangeConfiguration', payload])
    assert.equal(redactRaw(raw).includes(SECRET), false)
    assert.equal(JSON.parse(redactRaw(raw))[2], 'ChangeConfiguration')
    redact(payload)
    assert.equal(payload.value, SECRET)
  })
  test('generic token, secret and password keys in any case, with dashes or underscores', () => {
    for (const key of ['token', 'Token', 'TOKEN', 'api_token', 'apiToken', 'API-TOKEN', 'auth_token', 'auth-token', 'session_token', 'sessionToken', 'access_token', 'Access-Token', 'refresh_token', 'refreshToken', 'secret', 'SECRET', 'client_secret', 'client-secret', 'clientSecret', 'password', 'Password', 'PASSWORD', 'pass-word', 'pass_word']) {
      assert.equal(leaks(redact({ [key]: SECRET })), false, key)
    }
    assert.deepEqual(redact({ idToken: 'TAG-001', groupIdToken: { idToken: 'G1', type: 'Central' } }), { idToken: 'TAG-001', groupIdToken: { idToken: 'G1', type: 'Central' } })
  })

  test('JSON embedded inside a string', () => {
    const text = `request failed: ${JSON.stringify({ user: 'op', password: SECRET })} (HTTP 401)`
    const out = redactText(text)
    assert.equal(out.includes(SECRET), false)
    assert.ok(out.startsWith('request failed: {'))
    assert.ok(out.endsWith('(HTTP 401)'))
    const frame = `received ${JSON.stringify([2, 'm1', 'ChangeConfiguration', { key: 'AuthorizationKey', value: SECRET }])}`
    assert.equal(redactText(frame).includes(SECRET), false)
    const set = `got ${JSON.stringify({ setVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: SECRET }] })}`
    assert.equal(redactText(set).includes(SECRET), false)
    assert.equal(leaks(redact({ detail: JSON.stringify({ access_token: SECRET }) })), false)
    assert.equal(redactText('step [3] of {the} script'), 'step [3] of {the} script')
    assert.equal(redactText('{"status":"Accepted"}'), '{"status":"Accepted"}')
  })

  test('query strings', () => {
    const out = redactText(`GET /ocpp?token=${SECRET}&station=CHG-1&password=${SECRET}2&api_token=${SECRET}3`)
    assert.equal(out.includes(SECRET), false)
    assert.ok(out.includes('station=CHG-1'))
    assert.equal(safeUrl(`https://csms.example/api?access_token=${SECRET}&x=1`).includes(SECRET), false)
  })

  test('Authorization headers in any case', () => {
    assert.equal(redactText(`authorization: bearer ${SECRET}`).includes(SECRET), false)
    assert.equal(redactText(`AUTHORIZATION: BASIC ${Buffer.from(`CHG-1:${SECRET}`).toString('base64')}`).includes('Q0hH'), false)
    assert.equal(redactText(`authorization=Token ${SECRET}`).includes(SECRET), false)
    assert.equal(leaks(redact({ headers: { authorization: `bearer ${SECRET}` } })), false)
  })

  test('bare JWTs', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1MSIsImV4cCI6MTcwMDAwMDAwMH0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
    const out = redactText(`session ${jwt} expired`)
    assert.equal(out.includes('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'), false)
    assert.ok(out.startsWith('session <redacted JWT'))
    assert.ok(out.endsWith(' expired'))
    assert.equal(redactText('version 1.2.3 at csms.example.com'), 'version 1.2.3 at csms.example.com')
  })

  test('key=value and key: value pairs in free text', () => {
    assert.equal(redactText(`password=${SECRET}`).includes(SECRET), false)
    assert.equal(redactText(`client_secret: ${SECRET}`).includes(SECRET), false)
    assert.equal(redactText(`AuthorizationKey=${SECRET}`).includes(SECRET), false)
    assert.equal(redactText(`'password': '${SECRET}'`).includes(SECRET), false)
    assert.equal(redactText('idToken: TAG-001'), 'idToken: TAG-001')
  })

  test('OCPP frames that are not valid JSON are redacted by pattern', () => {
    const broken = `[2,"m1","ChangeConfiguration",{"key":"AuthorizationKey","value":"${SECRET}"}`
    assert.equal(redactRaw(broken).includes(SECRET), false)
    assert.ok(redactRaw(broken).includes('ChangeConfiguration'))
    const set = `[2,"m2","SetVariables",{"setVariableData":[{"attributeValue":"${SECRET}","component":{"name":"SecurityCtrlr"},"variable":{"name":"BasicAuthPassword"}}]`
    assert.equal(redactRaw(set).includes(SECRET), false)
    const report = `[2,"m3","NotifyReport",{"reportData":[{"variable":{"name":"BasicAuthPassword"},"variableAttribute":[{"type":"Actual","value":"${SECRET}"}]}]`
    assert.equal(redactRaw(report).includes(SECRET), false)
    const profile = `[2,"m4","SetNetworkProfile",{"connectionData":{"basicAuthPassword":"${SECRET}"`
    assert.equal(redactRaw(profile).includes(SECRET), false)
    const escaped = JSON.stringify(broken)
    assert.equal(redactText(escaped).includes(SECRET), false)
    assert.equal(redactRaw('[2,"m5","Heartbeat",{}'), '[2,"m5","Heartbeat",{}')
  })
})
