import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { ScenarioDefinition } from '@/types/scenario'
import { ScenarioEngine, type ScenarioActions, type ScenarioState } from './engine'

function actions(started: boolean, stopped = true): ScenarioActions {
  return {
    connect: async () => undefined,
    disconnect: async () => undefined,
    sendBootNotification: async () => undefined,
    sendHeartbeat: async () => undefined,
    sendStatusNotification: async () => undefined,
    sendAllStatusNotifications: async () => undefined,
    startCharging: async () => started,
    stopCharging: async () => stopped,
    sendMeterValues: async () => undefined,
    setFault: () => undefined,
    clearFault: () => undefined,
    setUnavailable: () => undefined,
    setAvailable: () => undefined,
  }
}

const scenario: ScenarioDefinition = {
  id: 'transaction-result',
  name: 'Transaction result',
  description: 'Verifies that a rejected transaction cannot become a successful scenario.',
  evseId: 1,
  loop: false,
  tags: ['test'],
  steps: [
    {
      type: 'startTransaction',
      label: 'Start transaction',
      delayMs: 0,
      params: { evseId: 1, connectorId: 1, idTag: 'SIM-LOCAL-001' },
    },
  ],
}

const stopScenario: ScenarioDefinition = {
  ...scenario,
  id: 'stop-result',
  steps: [
    {
      type: 'stopTransaction',
      label: 'Stop transaction',
      delayMs: 0,
      params: { evseId: 1 },
    },
  ],
}

describe('ScenarioEngine transaction result', () => {
  test('fails when the charger transaction is rejected', async () => {
    let state: ScenarioState | undefined
    const engine = new ScenarioEngine(actions(false), (next) => {
      state = next
    })

    await engine.run(scenario)

    assert.equal(state?.status, 'failed')
    assert.match(state?.error ?? '', /StartTransaction rejected/)
  })

  test('completes only after a transaction starts', async () => {
    let state: ScenarioState | undefined
    const engine = new ScenarioEngine(actions(true), (next) => {
      state = next
    })

    await engine.run(scenario)

    assert.equal(state?.status, 'completed')
    assert.equal(state?.error, null)
  })

  test('fails when the charger has no transaction to stop', async () => {
    let state: ScenarioState | undefined
    const engine = new ScenarioEngine(actions(true, false), (next) => {
      state = next
    })

    await engine.run(stopScenario)

    assert.equal(state?.status, 'failed')
    assert.match(state?.error ?? '', /StopTransaction failed/)
  })
})
