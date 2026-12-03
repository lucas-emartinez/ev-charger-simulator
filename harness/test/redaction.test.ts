/**
 * Secrets never reach the exchange log, the reports or the psql error messages. No backend needed.
 * Mirrors what TC_A_09/TC_A_10 (2.0.1 BasicAuthPassword rotation) and TC_073 (1.6
 * AuthorizationKey) exchange with the CSMS.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { splitPassword } from '../src/csms/psql.ts'
import { writeReports } from '../src/runner/report.ts'
import type { CaseResult, RunSummary } from '../src/runner/run.ts'
import { ExchangeLog } from '../src/station/exchange.ts'

const PASSWORD = 'c0ffee-unit-test-basic-auth-password'
const AUTH_KEY = '3023aa-unit-test-authorization-key'

function exchanges(): ExchangeLog {
  const log = new ExchangeLog()
  log.add({ station: 'CHG-TEST', direction: 'CS->CSMS', kind: 'CONNECT', note: `HTTP upgrade wss://CHG-TEST:${PASSWORD}@localhost:18901/CHG-TEST basicAuth=user "CHG-TEST"` })
  log.add({ direction: 'OPERATOR->CSMS', kind: 'REST', action: 'POST /api/v1/chargers/x/commands', body: { command: 'set_basic_auth_password', password: PASSWORD } })
  log.add({ direction: 'CSMS->OPERATOR', kind: 'REST', action: 'POST /api/v1/auth/login', body: { access_token: 'eyJhbGciOiJIUzI1NiJ9.unit.test', user: { id: 'u1' } } })
  log.add({
    station: 'CHG-TEST',
    direction: 'CSMS->CS',
    kind: 'CALL',
    action: 'SetVariables',
    body: { setVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: PASSWORD }] },
  })
  log.add({ station: 'CHG-TEST', direction: 'CSMS->CS', kind: 'CALL', action: 'ChangeConfiguration', body: { key: 'AuthorizationKey', value: AUTH_KEY } })
  log.add({ station: 'CHG-TEST', direction: 'CSMS->CS', kind: 'CALLRESULT', action: 'GetConfiguration', body: { configurationKey: [{ key: 'AuthorizationKey', readonly: false, value: AUTH_KEY }] } })
  return log
}

test('the exchange log masks passwords, AuthorizationKey/BasicAuthPassword values, tokens and URL credentials', () => {
  const log = exchanges()
  const text = JSON.stringify(log.entries) + log.render()
  assert.equal(text.includes(PASSWORD), false)
  assert.equal(text.includes(AUTH_KEY), false)
  assert.equal(text.includes('eyJhbGciOiJIUzI1NiJ9'), false)
  assert.match(text, /<redacted len=\d+>/)
  // The evidence keeps everything else.
  assert.match(text, /set_basic_auth_password/)
  assert.match(text, /SecurityCtrlr/)
})

test('no report file contains a secret', () => {
  const log = exchanges()
  const result: CaseResult = {
    id: 'TC_A_09_CSMS',
    title: 'Update Charging Station Password for HTTP Basic Authentication',
    block: 'A',
    version: '2.0.1',
    verdict: 'FAIL',
    reason: 'x',
    received: log.entries[3].body,
    additionalFailures: [],
    notes: [],
    unsolicited: [],
    profiles: ['Security'],
    csmsRequirement: 'M',
    durationMs: 1,
    exchange: log.entries,
  }
  const summary = {
    runId: 'unit',
    version: '2.0.1',
    startedAt: '2026-11-30T00:00:00.000Z',
    finishedAt: '2026-11-30T00:00:01.000Z',
    csms: { backendDir: 'backend', instances: {} },
    options: { version: '2.0.1', includeMissing: false, parallel: 1, securityProfile: 2, variant: 'default', caseTimeoutMs: 1, messageTimeoutMs: 1 },
    results: [result],
    counts: { PASS: 0, FAIL: 1, BLOCKED: 0, NOT_AUTOMATABLE: 0, ERROR: 0, NOT_IMPLEMENTED: 0 },
  } as unknown as RunSummary
  const dir = mkdtempSync(join(tmpdir(), 'harness-redaction-'))
  try {
    writeReports(summary, dir)
    const files = [...readdirSync(join(dir, 'unit')).filter((name) => name !== 'exchanges').map((name) => join(dir, 'unit', name)), ...readdirSync(join(dir, 'unit', 'exchanges')).map((name) => join(dir, 'unit', 'exchanges', name))]
    assert.ok(files.length >= 6)
    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      assert.equal(content.includes(PASSWORD), false, `${file} leaks the BasicAuthPassword`)
      assert.equal(content.includes(AUTH_KEY), false, `${file} leaks the AuthorizationKey`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('psql gets the database password through PGPASSWORD, never in its argv', () => {
  assert.deepEqual(splitPassword(`postgres://dev:${PASSWORD}@localhost:55440/db`), { url: 'postgres://dev@localhost:55440/db', password: PASSWORD })
  assert.deepEqual(splitPassword('postgres://localhost:55440/db'), { url: 'postgres://localhost:55440/db' })
})
