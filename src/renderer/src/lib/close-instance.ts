// ---------------------------------------------------------------------------
// Closing a charger tab
// ---------------------------------------------------------------------------
// Removing a tab from the store alone left its WebSocket open in the main
// process and its heartbeat / meter-value timers running, so a "closed"
// charger kept talking to the CSMS. Closing now tears everything down first.
// ---------------------------------------------------------------------------

export interface CloseInstanceSteps {
  /** Close the WebSocket in the main process (no reconnect) */
  disconnect: (instanceId: string) => Promise<unknown>
  /** Stop heartbeat/metrics timers, reject pending calls, drop profiles */
  cleanupRefs: (instanceId: string) => void
  cleanupEvseActors: (instanceId: string) => void
  cleanupFirmwareActor: (instanceId: string) => void
  /** Remove the tab from the instance store */
  removeInstance: (instanceId: string) => void
}

export async function closeInstance(instanceId: string, steps: CloseInstanceSteps): Promise<void> {
  try {
    await steps.disconnect(instanceId)
  } finally {
    steps.cleanupRefs(instanceId)
    steps.cleanupEvseActors(instanceId)
    steps.cleanupFirmwareActor(instanceId)
    steps.removeInstance(instanceId)
  }
}
