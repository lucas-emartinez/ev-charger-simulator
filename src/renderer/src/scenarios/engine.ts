// ---------------------------------------------------------------------------
// Scenario Engine
// ---------------------------------------------------------------------------
// Executes a ScenarioDefinition step-by-step, dispatching actions through an
// adapter interface (ScenarioActions). The engine owns execution lifecycle
// (run / pause / resume / cancel) and emits state changes via callback.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition, ScenarioStep } from '@/types/scenario'

// -- Public types -----------------------------------------------------------

export type ScenarioStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface ScenarioLogEntry {
  timestamp: number
  stepIndex: number
  message: string
  type: 'info' | 'success' | 'error' | 'warning'
}

export interface ScenarioState {
  definition: ScenarioDefinition | null
  status: ScenarioStatus
  currentStepIndex: number
  totalSteps: number
  logs: ScenarioLogEntry[]
  startedAt: number | null
  error: string | null
}

/**
 * Action dispatcher interface.
 *
 * The engine is decoupled from concrete OCPP logic -- it delegates every
 * step action to the adapter provided at construction time.
 */
export interface ScenarioActions {
  connect: () => Promise<void>
  disconnect: () => Promise<void>
  sendBootNotification: () => Promise<void>
  sendHeartbeat: () => Promise<void>
  sendStatusNotification: (
    evseId: number,
    connectorId: number,
    status: string,
  ) => Promise<void>
  sendAllStatusNotifications: () => Promise<void>
  startCharging: (
    evseId: number,
    connectorId: number,
    idTag?: string,
  ) => Promise<boolean>
  stopCharging: (evseId: number) => Promise<boolean>
  sendMeterValues: (
    evseId: number,
    connectorId: number,
  ) => Promise<void>
  setFault: (evseId: number, errorCode: string) => void
  clearFault: (evseId: number) => void
  setUnavailable: (evseId: number) => void
  setAvailable: (evseId: number) => void
}

// -- Helpers ----------------------------------------------------------------

function initialState(): ScenarioState {
  return {
    definition: null,
    status: 'idle',
    currentStepIndex: -1,
    totalSteps: 0,
    logs: [],
    startedAt: null,
    error: null,
  }
}

// -- Engine -----------------------------------------------------------------

export class ScenarioEngine {
  private state: ScenarioState = initialState()
  private actions: ScenarioActions
  private abortController: AbortController | null = null
  private pausePromise: { resolve: () => void } | null = null
  private onStateChange: (state: ScenarioState) => void

  constructor(
    actions: ScenarioActions,
    onStateChange: (state: ScenarioState) => void,
  ) {
    this.actions = actions
    this.onStateChange = onStateChange
  }

  // -- Public API -----------------------------------------------------------

  /** Start executing a scenario from the beginning. */
  async run(definition: ScenarioDefinition): Promise<void> {
    // Reset state
    this.abortController?.abort()
    this.abortController = new AbortController()

    this.state = {
      definition,
      status: 'running',
      currentStepIndex: 0,
      totalSteps: definition.steps.length,
      logs: [],
      startedAt: Date.now(),
      error: null,
    }
    this.emit()

    this.log(-1, `Starting scenario: ${definition.name}`, 'info')

    try {
      do {
        for (let i = 0; i < definition.steps.length; i++) {
          // Check abort before each step
          this.throwIfAborted()

          // If paused, wait until resumed
          await this.waitIfPaused()

          this.state.currentStepIndex = i
          this.emit()

          const step = definition.steps[i]
          await this.executeStep(step, i)
        }
      } while (definition.loop && this.state.status === 'running')

      // Completed successfully
      if (this.state.status === 'running') {
        this.state.status = 'completed'
        this.log(-1, `Scenario completed: ${definition.name}`, 'success')
        this.emit()
      }
    } catch (err) {
      if (this.state.status === 'cancelled') {
        // Cancelled by user -- already logged
        return
      }
      const message = err instanceof Error ? err.message : String(err)
      this.state.status = 'failed'
      this.state.error = message
      this.log(-1, `Scenario failed: ${message}`, 'error')
      this.emit()
    } finally {
      this.abortController = null
      this.pausePromise = null
    }
  }

  /** Pause execution (resumes from the next step). */
  pause(): void {
    if (this.state.status !== 'running') return
    this.state.status = 'paused'
    this.log(this.state.currentStepIndex, 'Scenario paused', 'warning')
    this.emit()
  }

  /** Resume from a paused state. */
  resume(): void {
    if (this.state.status !== 'paused') return
    this.state.status = 'running'
    this.log(this.state.currentStepIndex, 'Scenario resumed', 'info')
    this.emit()

    // Unblock the waiting promise
    if (this.pausePromise) {
      this.pausePromise.resolve()
      this.pausePromise = null
    }
  }

  /** Cancel execution entirely. */
  cancel(): void {
    if (
      this.state.status !== 'running' &&
      this.state.status !== 'paused'
    ) {
      return
    }

    this.state.status = 'cancelled'
    this.log(-1, 'Scenario cancelled by user', 'warning')
    this.emit()

    // Unblock pause wait, then abort
    if (this.pausePromise) {
      this.pausePromise.resolve()
      this.pausePromise = null
    }
    this.abortController?.abort()
  }

  /** Return a snapshot of the current state. */
  getState(): ScenarioState {
    return { ...this.state, logs: [...this.state.logs] }
  }

  // -- Private helpers ------------------------------------------------------

  /** Execute a single scenario step. */
  private async executeStep(step: ScenarioStep, index: number): Promise<void> {
    // Honour the step's pre-delay
    if (step.delayMs > 0) {
      this.log(index, `Waiting ${step.delayMs}ms`, 'info')
      await this.delay(step.delayMs)
    }

    this.log(index, step.label, 'info')

    const p = step.params
    const evseId = (p.evseId as number) ?? 1
    const connectorId = (p.connectorId as number) ?? 1

    switch (step.type) {
      // -- Delays / no-ops --------------------------------------------------
      case 'delay':
        // Delay already handled above via delayMs; an explicit 'delay' step
        // can carry an extra duration in params.
        if (typeof p.ms === 'number' && p.ms > 0) {
          this.log(index, `Extra delay ${p.ms}ms`, 'info')
          await this.delay(p.ms)
        }
        break

      // -- Connection lifecycle ---------------------------------------------
      case 'reconnect':
        await this.actions.connect()
        this.log(index, 'Connected to CSMS', 'success')
        break

      case 'disconnect':
        await this.actions.disconnect()
        this.log(index, 'Disconnected from CSMS', 'success')
        break

      // -- OCPP messages ----------------------------------------------------
      case 'boot':
        await this.actions.sendBootNotification()
        this.log(index, 'BootNotification sent', 'success')
        break

      case 'heartbeat':
        await this.actions.sendHeartbeat()
        this.log(index, 'Heartbeat sent', 'success')
        break

      case 'statusNotification': {
        const status = (p.status as string) ?? 'Available'
        if (p.all === true) {
          await this.actions.sendAllStatusNotifications()
          this.log(index, 'StatusNotification sent for all EVSEs', 'success')
        } else {
          await this.actions.sendStatusNotification(evseId, connectorId, status)
          this.log(
            index,
            `StatusNotification(EVSE ${evseId}, connector ${connectorId}, ${status})`,
            'success',
          )
        }
        break
      }

      case 'authorize':
        // Authorization is implicit in startCharging for this simulator.
        // Log it so the user sees the flow.
        this.log(
          index,
          `Authorize request for idTag "${(p.idTag as string) ?? 'N/A'}"`,
          'info',
        )
        break

      case 'startTransaction': {
        const idTag = p.idTag as string | undefined
        const started = await this.actions.startCharging(evseId, connectorId, idTag)
        if (!started) {
          throw new Error(
            `StartTransaction rejected for EVSE ${evseId}, connector ${connectorId}`,
          )
        }
        this.log(
          index,
          `StartTransaction(EVSE ${evseId}, connector ${connectorId}${idTag ? `, idTag: ${idTag}` : ''})`,
          'success',
        )
        break
      }

      case 'stopTransaction': {
        const stopped = await this.actions.stopCharging(evseId)
        if (!stopped) {
          throw new Error(`StopTransaction failed for EVSE ${evseId}`)
        }
        this.log(index, `StopTransaction(EVSE ${evseId})`, 'success')
        break
      }

      case 'meterValues':
        await this.actions.sendMeterValues(evseId, connectorId)
        this.log(
          index,
          `MeterValues sent (EVSE ${evseId}, connector ${connectorId})`,
          'success',
        )
        break

      case 'dataTransfer':
        // Data-transfer is vendor-specific; just log it.
        this.log(
          index,
          `DataTransfer: vendorId=${p.vendorId ?? 'N/A'}, messageId=${p.messageId ?? 'N/A'}`,
          'info',
        )
        break

      // -- EVSE state mutations ---------------------------------------------
      case 'plugIn':
        this.log(index, `Cable plugged in (EVSE ${evseId})`, 'info')
        break

      case 'plugOut':
        this.log(index, `Cable unplugged (EVSE ${evseId})`, 'info')
        break

      case 'setStatus': {
        const targetStatus = p.status as string | undefined
        if (targetStatus === 'Unavailable') {
          this.actions.setUnavailable(evseId)
          this.log(index, `EVSE ${evseId} set to Unavailable`, 'warning')
        } else if (targetStatus === 'Available') {
          this.actions.setAvailable(evseId)
          this.log(index, `EVSE ${evseId} set to Available`, 'success')
        } else {
          this.log(
            index,
            `setStatus "${targetStatus}" not handled by engine`,
            'warning',
          )
        }
        break
      }

      case 'setMetrics':
        // Metric override -- log only; consumers can extend the adapter.
        this.log(
          index,
          `setMetrics(EVSE ${evseId}): ${JSON.stringify(p)}`,
          'info',
        )
        break

      // -- Fault injection --------------------------------------------------
      case 'triggerFault': {
        const errorCode = (p.errorCode as string) ?? 'InternalError'
        this.actions.setFault(evseId, errorCode)
        this.log(
          index,
          `Fault injected on EVSE ${evseId}: ${errorCode}`,
          'warning',
        )
        break
      }

      case 'clearFault':
        this.actions.clearFault(evseId)
        this.log(index, `Fault cleared on EVSE ${evseId}`, 'success')
        break

      default: {
        // Exhaustive guard -- if a new step type is added but not handled,
        // we log a warning instead of crashing the scenario.
        const _exhaustive: never = step.type
        this.log(
          index,
          `Unknown step type: ${_exhaustive as string}`,
          'warning',
        )
      }
    }
  }

  /** Append a log entry and emit state. */
  private log(
    stepIndex: number,
    message: string,
    type: ScenarioLogEntry['type'],
  ): void {
    this.state.logs.push({
      timestamp: Date.now(),
      stepIndex,
      message,
      type,
    })
    this.emit()
  }

  /** Sleep for `ms` while respecting the abort signal. */
  private delay(ms: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const signal = this.abortController?.signal
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'))
        return
      }

      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      }, ms)

      const onAbort = (): void => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      }

      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  /** Block execution while the engine is paused. */
  private waitIfPaused(): Promise<void> {
    if (this.state.status !== 'paused') return Promise.resolve()
    return new Promise<void>((resolve) => {
      this.pausePromise = { resolve }
    })
  }

  /** Throw if the abort controller has been signalled. */
  private throwIfAborted(): void {
    if (this.abortController?.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
  }

  /** Notify the subscriber of a state change. */
  private emit(): void {
    this.onStateChange(this.getState())
  }
}
