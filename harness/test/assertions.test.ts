/**
 * The assertion DSL never puts a secret in a FAIL verdict: reason, expected and received are
 * redacted, and secrets are compared with t.secretEqual, which reports only match / no match
 * and the lengths. No backend needed.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { CaseContext, type AnyStation } from '../src/dsl/context.ts'
import { FailError } from '../src/dsl/verdict.ts'
import { ExchangeLog } from '../src/station/exchange.ts'

const PASSWORD = '0123456789abcdef0123456789abcdef'
const OTHER = 'fedcba9876543210fedcba9876543210'

function context(): CaseContext<AnyStation, unknown, unknown> {
  return new CaseContext({
    caseId: 'TC_UNIT',
    station: {} as AnyStation,
    csms: {} as never,
    cfg: {},
    log: new ExchangeLog(),
    stationFactory: async () => {
      throw new Error('unused')
    },
  })
}

function failureOf(body: () => void): FailError {
  try {
    body()
  } catch (error) {
    assert.ok(error instanceof FailError, `expected a FailError, got ${String(error)}`)
    return error
  }
  assert.fail('the assertion did not fail')
}

const leaks = (error: FailError) => JSON.stringify({ message: error.message, detail: error.detail }).includes(PASSWORD) || JSON.stringify(error.detail).includes(OTHER)

test('secretEqual reports only match / no match and the lengths', () => {
  const t = context()
  t.secretEqual(PASSWORD, PASSWORD, 'SetVariablesRequest.setVariableData[0].attributeValue (<NewPassword>)')
  const error = failureOf(() => t.secretEqual(OTHER, PASSWORD, 'SetVariablesRequest.setVariableData[0].attributeValue (<NewPassword>)'))
  assert.equal(leaks(error), false)
  assert.match(error.message, /does not match/)
  assert.deepEqual(error.detail.expected, `<secret len=${PASSWORD.length}>`)
  assert.deepEqual(error.detail.received, `<secret len=${OTHER.length}>`)
  const missing = failureOf(() => t.secretEqual(undefined, PASSWORD, 'attributeValue'))
  assert.equal(missing.detail.received, 'omitted')
  assert.equal(leaks(missing), false)
})

test('equal on a field that names a secret never shows the values', () => {
  const t = context()
  const error = failureOf(() => t.equal(OTHER, PASSWORD, 'SetVariablesRequest.setVariableData[0].attributeValue (<NewPassword>)'))
  assert.equal(leaks(error), false)
  const key = failureOf(() => t.equal(OTHER, PASSWORD, 'ChangeConfiguration.req AuthorizationKey value'))
  assert.equal(leaks(key), false)
})

test('a value already compared as a secret is scrubbed from every later failure', () => {
  const t = context()
  t.secretEqual(PASSWORD, PASSWORD, 'attributeValue')
  const error = failureOf(() => t.fail(`connection with ${PASSWORD} refused`, { expected: { attributeValue: PASSWORD }, received: PASSWORD }))
  assert.equal(leaks(error), false)
})

test('fail, assert, equal and oneOf redact reason, expected and received', () => {
  const t = context()
  const payload = { setVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: PASSWORD }] }
  for (const error of [
    failureOf(() => t.fail(`unexpected request ${JSON.stringify(payload)}`, { expected: payload, received: payload })),
    failureOf(() => t.assert(false, `got ${JSON.stringify(payload)}`, { received: payload })),
    failureOf(() => t.equal(payload, {}, 'SetVariablesRequest')),
    failureOf(() => t.oneOf(payload, [{}], 'SetVariablesRequest')),
    failureOf(() => t.equal({ password: PASSWORD }, {}, 'REST body')),
  ]) {
    assert.equal(leaks(error), false, error.message)
  }
})

test('no case compares a secret with t.equal or t.oneOf', () => {
  const root = join(import.meta.dirname, '..', 'cases')
  const files: string[] = []
  const visit = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) visit(path)
      else if (name.endsWith('.ts')) files.push(path)
    }
  }
  visit(root)
  const offenders = files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
      .filter(({ line }) => /t\.(equal|oneOf)\(/.test(line) && /\b(password|newPassword|newKey|authorizationKey|authKey|secret)\b/i.test(line.replace(/'[^']*'/g, "''")))
      .map(({ at }) => at),
  )
  assert.deepEqual(offenders, [])
})
