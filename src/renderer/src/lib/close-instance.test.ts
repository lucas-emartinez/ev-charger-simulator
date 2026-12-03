import assert from 'node:assert/strict'
import { test } from 'node:test'

import { closeInstance, type CloseInstanceSteps } from './close-instance'

function recorder(fail = false): { calls: string[]; steps: CloseInstanceSteps } {
  const calls: string[] = []
  return {
    calls,
    steps: {
      disconnect: async (id) => {
        calls.push(`disconnect:${id}`)
        if (fail) throw new Error('ipc down')
      },
      cleanupRefs: (id) => calls.push(`refs:${id}`),
      cleanupEvseActors: (id) => calls.push(`evse:${id}`),
      cleanupFirmwareActor: (id) => calls.push(`fw:${id}`),
      removeInstance: (id) => calls.push(`remove:${id}`),
    },
  }
}

test('closing a tab disconnects and stops its timers before removing it', async () => {
  const { calls, steps } = recorder()
  await closeInstance('a', steps)
  assert.deepEqual(calls, ['disconnect:a', 'refs:a', 'evse:a', 'fw:a', 'remove:a'])
})

test('the tab is still cleaned up when the disconnect fails', async () => {
  const { calls, steps } = recorder(true)
  await assert.rejects(closeInstance('b', steps))
  assert.deepEqual(calls, ['disconnect:b', 'refs:b', 'evse:b', 'fw:b', 'remove:b'])
})
