/**
 * Version selection in the runner and the CLI: OCPP 1.6 catalog, case selection by section,
 * version aliases and per-version report directories. No backend needed.
 */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { defaultReportDir } from '../src/runner/report.ts'
import { defineCase16 } from '../src/dsl/define16.ts'
import { blockOf, loadCatalog, selectIds, usesPoolOperator, type RunOptions } from '../src/runner/run.ts'
import { parseVersion, supportedVersions } from '../src/versions/index.ts'

const options = (extra: Partial<RunOptions>): RunOptions => ({
  version: '1.6',
  includeMissing: true,
  parallel: 1,
  securityProfile: 2,
  variant: 'default',
  caseTimeoutMs: 1,
  messageTimeoutMs: 1,
  ...extra,
})

test('--version accepts 16 / 1.6 / 201 / 2.0.1; 1.6 and 2.0.1 have adapters', () => {
  assert.equal(parseVersion('16'), '1.6')
  assert.equal(parseVersion('1.6'), '1.6')
  assert.equal(parseVersion('201'), '2.0.1')
  assert.equal(parseVersion(undefined), '2.0.1')
  assert.equal(parseVersion('21'), '2.1')
  assert.throws(() => parseVersion('1.5'))
  assert.deepEqual(supportedVersions().sort(), ['1.6', '2.0.1'])
})

test('the 1.6 catalog has the 76 CSMS cases of the test case document, grouped by section of chapter 3', () => {
  const catalog = loadCatalog('1.6')
  assert.equal(catalog.length, 76)
  const tc010 = catalog.find((entry) => entry.id === 'TC_010_CSMS')
  assert.equal(tc010?.block, '04')
  assert.equal(tc010?.blockName, 'Core Profile - Remote actions Happy flow')
  const byId = new Map(catalog.map((entry) => [entry.id, entry]))
  assert.equal(blockOf('1.6', 'TC_064_CSMS', byId), '20')
  assert.equal(blockOf('2.0.1', 'TC_B_01_CSMS', new Map()), 'B')
})

test('1.6 selection: by id (suffix optional), by section, ordered by section then case number', () => {
  const catalog = loadCatalog('1.6')
  const ids = selectIds(catalog, new Map(), options({ ids: ['TC_012', 'TC_001_CSMS', 'TC_004_1'] }))
  assert.deepEqual(ids, ['TC_001_CSMS', 'TC_004_1_CSMS', 'TC_012_CSMS'])
  const section4 = selectIds(catalog, new Map(), options({ blocks: ['04'] }))
  assert.deepEqual(section4, ['TC_010_CSMS', 'TC_011_1_CSMS', 'TC_011_2_CSMS', 'TC_012_CSMS'])
  assert.throws(() => selectIds(catalog, new Map(), options({ ids: ['TC_999'] })), /Unknown case id/)
})

test('a 1.6 case that needs the firmware source runs on a pool operator (the only operators the deployment lists for it)', () => {
  const run = async () => undefined
  assert.equal(usesPoolOperator(defineCase16({ id: 'TC_044_1_CSMS', title: 'x', versions: ['1.6'], firmwareSource: true, run })), true)
  assert.equal(usesPoolOperator(defineCase16({ id: 'TC_001_CSMS', title: 'x', versions: ['1.6'], run })), false)
})

test('reports are separated by version: 2.0.1 keeps reports/, 1.6 goes to reports/ocpp16/', () => {
  assert.equal(defaultReportDir('/h/reports', '2.0.1', 'default'), '/h/reports')
  assert.equal(defaultReportDir('/h/reports', '2.0.1', 'legacy-auth'), join('/h/reports', 'variant-legacy-auth'))
  assert.equal(defaultReportDir('/h/reports', '1.6', 'default'), join('/h/reports', 'ocpp16'))
  assert.equal(defaultReportDir('/h/reports', '1.6', 'legacy-auth'), join('/h/reports', 'ocpp16', 'variant-legacy-auth'))
})

test('a 1.6 case that needs the CSMS to sign a certificate (pkiIssuer) runs on a pool operator', () => {
  const run = async () => undefined
  assert.equal(usesPoolOperator(defineCase16({ id: 'TC_074_CSMS', title: 'x', versions: ['1.6'], pkiIssuer: true, run })), true)
})
