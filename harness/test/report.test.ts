/**
 * Run reports (src/runner/report.ts). No backend needed.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { markdown } from '../src/runner/report.ts'
import type { CaseResult, RunSummary } from '../src/runner/run.ts'

function result(id: string, notes: string[]): CaseResult {
  return {
    id,
    title: id,
    block: 'A',
    version: '2.0.1',
    verdict: 'PASS',
    reason: '',
    additionalFailures: [],
    notes,
    unsolicited: [],
    profiles: ['Core'],
    csmsRequirement: 'M',
    durationMs: 1,
    exchange: [],
  }
}

test('the totals count PASS cases that relied on an operator action the official script does not have', () => {
  const summary = {
    runId: 'unit',
    version: '2.0.1',
    startedAt: '2026-11-30T00:00:00.000Z',
    finishedAt: '2026-11-30T00:00:01.000Z',
    csms: { backendDir: '/unit', instances: {} },
    options: { version: '2.0.1', includeMissing: false, parallel: 1, securityProfile: 2, variant: 'default', caseTimeoutMs: 1, messageTimeoutMs: 1 },
    results: [result('TC_A_19_CSMS', ['EXTRA MANUAL ACTION (step 5-6): x. The official script has no such action; this PASS depends on it.']), result('TC_B_01_CSMS', [])],
    counts: { PASS: 2, FAIL: 0, BLOCKED: 0, NOT_AUTOMATABLE: 0, ERROR: 0, NOT_IMPLEMENTED: 0 },
  } as RunSummary
  const text = markdown(summary)
  assert.match(text, /PASS cases that depend on an operator action the official script does not have: 1\. Each carries an EXTRA MANUAL ACTION note\./)
  assert.match(text, /- TC_A_19_CSMS: EXTRA MANUAL ACTION \(step 5-6\)/)
})

function summaryOf(results: CaseResult[]): RunSummary {
  const counts = { PASS: 0, FAIL: 0, BLOCKED: 0, NOT_AUTOMATABLE: 0, ERROR: 0, NOT_IMPLEMENTED: 0 }
  for (const r of results) counts[r.verdict]++
  return {
    runId: 'unit',
    version: '1.6',
    startedAt: '2026-11-30T00:00:00.000Z',
    finishedAt: '2026-11-30T00:00:01.000Z',
    csms: { backendDir: '/unit', instances: {} },
    options: { version: '1.6', includeMissing: false, parallel: 1, securityProfile: 2, variant: 'default', caseTimeoutMs: 1, messageTimeoutMs: 1 },
    results,
    counts,
  } as unknown as RunSummary
}

test('PASS-THROUGH cases are kept out of the PASS total: the request they validate was written by the harness', () => {
  const text = markdown(
    summaryOf([
      result('TC_056_CSMS', ['PASS-THROUGH: SetChargingProfile carried OCPP content written by the harness']),
      result('TC_001_CSMS', []),
      result('TC_003_CSMS', []),
      { ...result('TC_004_1_CSMS', []), verdict: 'FAIL', reason: 'x' },
    ]),
  )
  assert.match(text, /\| PASS \(message built by the CSMS\) \| 2 \|/)
  assert.match(text, /\| PASS-THROUGH \(validations only show that the CSMS relayed a harness-written payload\) \| 1 \|/)
  assert.match(text, /Of the 4 cases that reached a PASS\/FAIL verdict, 2 passed on messages the CSMS built and 1 passed only as PASS-THROUGH\./)
})

test('the case table and the block table show PASS-THROUGH apart from PASS', () => {
  const text = markdown(summaryOf([result('TC_056_CSMS', ['PASS-THROUGH: SetChargingProfile x']), result('TC_001_CSMS', [])]))
  assert.match(text, /\| TC_056_CSMS \| TC_056_CSMS \| M \| PASS-THROUGH \|/)
  assert.match(text, /\| TC_001_CSMS \| TC_001_CSMS \| M \| PASS \|/)
  assert.match(text, /\| A \| 1 \| 1 \| 0 \| 0 \| 0 \| 0 \| 0 \|/)
})

test('BLOCKED cases are listed next to FAIL as capabilities the CSMS lacks (backend non-conformances), apart from harness ERRORs', () => {
  const text = markdown(
    summaryOf([
      { ...result('TC_080_CSMS', []), verdict: 'BLOCKED', reason: 'SignedUpdateFirmware: UNSUPPORTED_SIGNED_FIRMWARE' },
      { ...result('TC_019_2_CSMS', []), verdict: 'BLOCKED', reason: 'operator-triggered GetConfiguration' },
      { ...result('TC_001_CSMS', []), verdict: 'FAIL', reason: 'x' },
      { ...result('TC_003_CSMS', []), verdict: 'ERROR', reason: 'Test CSMS misconfigured' },
    ]),
  )
  assert.match(text, /Backend non-conformances: 1 FAIL \(TC_001_CSMS\) and 2 BLOCKED, where the CSMS lacks the capability or refused it for the operator \(TC_080_CSMS, TC_019_2_CSMS\)\./)
})

test('PASS cases with a WARNING note (allowed by the script, but the vendor should be warned) are counted and named in the totals', () => {
  const text = markdown(summaryOf([result('TC_064_CSMS', ['WARNING (Step 2 note of the script): Accepted']), result('TC_001_CSMS', [])]))
  assert.match(text, /PASS cases with a WARNING \(allowed by the script, but the vendor should be warned\): 1 \(TC_064_CSMS\)\./)
})

test('the case table shows the WARNING of a PASS case in its reason column', () => {
  const text = markdown(summaryOf([result('TC_064_CSMS', ['WARNING (Step 2 note of the script): Accepted'])]))
  assert.match(text, /\| TC_064_CSMS \| TC_064_CSMS \| M \| PASS \|  \| WARNING \(Step 2 note of the script\): Accepted \|/)
})
