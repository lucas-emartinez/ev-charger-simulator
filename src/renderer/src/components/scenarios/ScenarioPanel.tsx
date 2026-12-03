import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  Check,
  Clock,
  AlertCircle,
  ChevronRight,
  ListOrdered,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { useOcppConnection } from '@/hooks/useOcppConnection'
import { useInstanceStore } from '@/stores/instance-store'
import {
  ScenarioEngine,
  SCENARIOS,
} from '@/scenarios'
import type {
  ScenarioActions,
  ScenarioState,
  ScenarioStatus,
  ScenarioLogEntry,
} from '@/scenarios'
import type { ScenarioDefinition } from '@/types/scenario'
import type { EvseStatus } from '@/types/evse'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Sum all delayMs values in a scenario to estimate total runtime. */
function estimateDuration(scenario: ScenarioDefinition): number {
  return scenario.steps.reduce((acc, step) => acc + step.delayMs, 0)
}

/** Format ms to a human-readable string like "35s" or "1m 20s". */
function formatMs(ms: number): string {
  const totalSec = Math.ceil(ms / 1000)
  if (totalSec < 60) return `~${totalSec}s`
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return sec > 0 ? `~${min}m ${sec}s` : `~${min}m`
}

/** Format a log timestamp to HH:MM:SS.mmm */
function formatTimestamp(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  const ms = String(d.getMilliseconds()).padStart(3, '0')
  return `${hh}:${mm}:${ss}.${ms}`
}

// -- Status badge config ----------------------------------------------------

const STATUS_CONFIG: Record<
  ScenarioStatus,
  { label: string; className: string }
> = {
  idle: { label: 'Idle', className: 'bg-surface-active text-text-dim' },
  running: { label: 'Running', className: 'bg-primary/15 text-primary' },
  paused: { label: 'Paused', className: 'bg-yellow-500/15 text-yellow-400' },
  completed: {
    label: 'Completed',
    className: 'bg-green-500/15 text-green-400',
  },
  failed: { label: 'Failed', className: 'bg-red-500/15 text-red-400' },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-orange-500/15 text-orange-400',
  },
}

// -- Log entry color map ----------------------------------------------------

const LOG_COLOR: Record<ScenarioLogEntry['type'], string> = {
  info: 'text-text-muted',
  success: 'text-green-400',
  error: 'text-red-400',
  warning: 'text-yellow-400',
}

// -- Step type badge color map (keeps the timeline visually scannable) -------

const STEP_TYPE_COLOR: Record<string, string> = {
  boot: 'bg-blue-500/15 text-blue-400',
  heartbeat: 'bg-cyan-500/15 text-cyan-400',
  statusNotification: 'bg-indigo-500/15 text-indigo-400',
  authorize: 'bg-purple-500/15 text-purple-400',
  startTransaction: 'bg-green-500/15 text-green-400',
  stopTransaction: 'bg-red-500/15 text-red-400',
  meterValues: 'bg-teal-500/15 text-teal-400',
  dataTransfer: 'bg-pink-500/15 text-pink-400',
  delay: 'bg-surface-active text-text-dim',
  plugIn: 'bg-emerald-500/15 text-emerald-400',
  plugOut: 'bg-orange-500/15 text-orange-400',
  setStatus: 'bg-amber-500/15 text-amber-400',
  setMetrics: 'bg-lime-500/15 text-lime-400',
  disconnect: 'bg-red-500/15 text-red-400',
  reconnect: 'bg-green-500/15 text-green-400',
  triggerFault: 'bg-red-500/15 text-red-400',
  clearFault: 'bg-emerald-500/15 text-emerald-400',
}

// ---------------------------------------------------------------------------
// ScenarioPanel
// ---------------------------------------------------------------------------

export function ScenarioPanel({ instanceId }: { instanceId: string }) {
  // -- Local state ----------------------------------------------------------
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [engineState, setEngineState] = useState<ScenarioState>({
    definition: null,
    status: 'idle',
    currentStepIndex: -1,
    totalSteps: 0,
    logs: [],
    startedAt: null,
    error: null,
  })

  // -- Refs ----------------------------------------------------------------
  const logEndRef = useRef<HTMLDivElement>(null)

  // -- Hooks ---------------------------------------------------------------
  const ocpp = useOcppConnection(instanceId)

  // -- Build ScenarioActions adapter (stable across renders) ---------------
  // We wrap in useMemo so the adapter captures the latest `ocpp` closures
  // without re-creating the engine itself.
  const actionsRef = useRef<ScenarioActions | null>(null)

  // Keep actionsRef always up to date with latest closures
  actionsRef.current = {
    connect: async () => {
      await ocpp.connect()
    },
    disconnect: async () => {
      await ocpp.disconnect()
    },
    sendBootNotification: async () => {
      await ocpp.sendBootNotification()
    },
    sendHeartbeat: async () => {
      await ocpp.sendHeartbeat()
    },
    sendStatusNotification: async (
      evseId: number,
      connectorId: number,
      status: string,
    ) => {
      await ocpp.sendStatusNotification(
        evseId,
        connectorId,
        status as EvseStatus,
      )
    },
    sendAllStatusNotifications: async () => {
      await ocpp.sendAllStatusNotifications()
    },
    startCharging: async (
      evseId: number,
      connectorId: number,
      idTag?: string,
    ) => {
      // Scenario steps emit their own deterministic MeterValues samples.
      return ocpp.startCharging(evseId, connectorId, idTag, false)
    },
    stopCharging: async (evseId: number) => {
      return ocpp.stopCharging(evseId)
    },
    sendMeterValues: async (evseId: number, connectorId: number) => {
      await ocpp.sendMeterValues(evseId, connectorId)
    },
    setFault: (evseId: number, errorCode: string) => {
      useInstanceStore.getState().setEvseFault(instanceId, evseId, errorCode)
    },
    clearFault: (evseId: number) => {
      useInstanceStore.getState().clearEvseFault(instanceId, evseId)
    },
    setUnavailable: (evseId: number) => {
      useInstanceStore.getState().updateEvseStatus(instanceId, evseId, 'Unavailable')
    },
    setAvailable: (evseId: number) => {
      useInstanceStore.getState().updateEvseStatus(instanceId, evseId, 'Available')
    },
  }

  // -- Engine (persisted across renders via ref) ----------------------------
  // We create a proxy ScenarioActions that delegates to actionsRef.current
  // so the engine instance stays the same but always calls the latest hooks.
  const engineRef = useRef<ScenarioEngine | null>(null)

  if (!engineRef.current) {
    const proxyActions: ScenarioActions = {
      connect: (...args) => actionsRef.current!.connect(...args),
      disconnect: (...args) => actionsRef.current!.disconnect(...args),
      sendBootNotification: (...args) =>
        actionsRef.current!.sendBootNotification(...args),
      sendHeartbeat: (...args) => actionsRef.current!.sendHeartbeat(...args),
      sendStatusNotification: (...args) =>
        actionsRef.current!.sendStatusNotification(...args),
      sendAllStatusNotifications: (...args) =>
        actionsRef.current!.sendAllStatusNotifications(...args),
      startCharging: (...args) => actionsRef.current!.startCharging(...args),
      stopCharging: (...args) => actionsRef.current!.stopCharging(...args),
      sendMeterValues: (...args) =>
        actionsRef.current!.sendMeterValues(...args),
      setFault: (...args) => actionsRef.current!.setFault(...args),
      clearFault: (...args) => actionsRef.current!.clearFault(...args),
      setUnavailable: (...args) => actionsRef.current!.setUnavailable(...args),
      setAvailable: (...args) => actionsRef.current!.setAvailable(...args),
    }

    engineRef.current = new ScenarioEngine(proxyActions, (state) => {
      setEngineState(state)
    })
  }

  // -- Derived state -------------------------------------------------------
  const selectedScenario = useMemo(
    () => SCENARIOS.find((s) => s.id === selectedId) ?? null,
    [selectedId],
  )

  const isActive =
    engineState.status === 'running' || engineState.status === 'paused'

  // -- Auto-scroll logs to bottom ------------------------------------------
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [engineState.logs.length])

  // -- Handlers ------------------------------------------------------------
  const handleSelect = useCallback(
    (id: string) => {
      // Don't allow switching while a scenario is active
      if (isActive) return
      setSelectedId((prev) => (prev === id ? null : id))
    },
    [isActive],
  )

  const handleRun = useCallback(() => {
    if (!selectedScenario || !engineRef.current) return
    engineRef.current.run(selectedScenario)
  }, [selectedScenario])

  const handlePause = useCallback(() => {
    engineRef.current?.pause()
  }, [])

  const handleResume = useCallback(() => {
    engineRef.current?.resume()
  }, [])

  const handleCancel = useCallback(() => {
    engineRef.current?.cancel()
  }, [])

  const handleReset = useCallback(() => {
    setEngineState({
      definition: null,
      status: 'idle',
      currentStepIndex: -1,
      totalSteps: 0,
      logs: [],
      startedAt: null,
      error: null,
    })
  }, [])

  // -- Progress computation -------------------------------------------------
  const progress = useMemo(() => {
    if (engineState.totalSteps === 0) return 0
    if (engineState.status === 'completed') return 100
    return Math.round(
      ((engineState.currentStepIndex + 1) / engineState.totalSteps) * 100,
    )
  }, [engineState.currentStepIndex, engineState.totalSteps, engineState.status])

  // -- Render ---------------------------------------------------------------
  return (
    <div className="flex h-full gap-6">
      {/* ----------------------------------------------------------------- */}
      {/* Left Panel: Scenario List                                         */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto">
        <h2 className="text-sm font-semibold text-text">Scenarios</h2>

        {SCENARIOS.map((scenario) => {
          const isSelected = scenario.id === selectedId
          const duration = estimateDuration(scenario)

          return (
            <button
              key={scenario.id}
              type="button"
              onClick={() => handleSelect(scenario.id)}
              disabled={isActive}
              className={cn(
                'w-full rounded-lg border bg-surface p-4 text-left transition-colors',
                isSelected
                  ? 'border-primary'
                  : 'border-border hover:border-border-hover',
                isActive && !isSelected && 'cursor-not-allowed opacity-50',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium text-text">
                  {scenario.name}
                </span>
                <span className="flex shrink-0 items-center gap-1 text-[10px] text-text-dim">
                  <Clock className="h-3 w-3" />
                  {formatMs(duration)}
                </span>
              </div>

              <p className="mt-1 text-[11px] leading-relaxed text-text-muted">
                {scenario.description}
              </p>

              <div className="mt-2 flex flex-wrap gap-1">
                {scenario.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-surface-active px-1.5 py-0.5 text-[9px] text-text-dim"
                  >
                    {tag}
                  </span>
                ))}
                <span className="rounded bg-surface-active px-1.5 py-0.5 text-[9px] text-text-dim">
                  {scenario.steps.length} steps
                </span>
              </div>
            </button>
          )
        })}
      </div>

      {/* ----------------------------------------------------------------- */}
      {/* Right Panel: Scenario Runner                                      */}
      {/* ----------------------------------------------------------------- */}
      <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-hidden">
        {!selectedScenario ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border bg-surface/50">
            <div className="text-center">
              <ListOrdered className="mx-auto mb-2 h-8 w-8 text-text-dim" />
              <p className="text-sm text-text-muted">
                Select a scenario to begin
              </p>
              <p className="mt-1 text-[11px] text-text-dim">
                Click on any scenario from the left panel
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* -- Header: Name + Description + Status Badge + Controls -- */}
            <div className="rounded-lg border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-text">
                      {selectedScenario.name}
                    </h3>
                    <span
                      className={cn(
                        'rounded px-2 py-0.5 text-[10px] font-medium',
                        STATUS_CONFIG[engineState.status].className,
                      )}
                    >
                      {STATUS_CONFIG[engineState.status].label}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-text-muted">
                    {selectedScenario.description}
                  </p>
                </div>

                {/* -- Control Buttons -- */}
                <div className="flex shrink-0 items-center gap-1.5">
                  {/* Run */}
                  {(engineState.status === 'idle' ||
                    engineState.status === 'completed' ||
                    engineState.status === 'failed' ||
                    engineState.status === 'cancelled') && (
                    <button
                      type="button"
                      onClick={handleRun}
                      className="flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Run
                    </button>
                  )}

                  {/* Pause */}
                  {engineState.status === 'running' && (
                    <button
                      type="button"
                      onClick={handlePause}
                      className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted transition-colors hover:bg-surface-active"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </button>
                  )}

                  {/* Resume */}
                  {engineState.status === 'paused' && (
                    <button
                      type="button"
                      onClick={handleResume}
                      className="flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Resume
                    </button>
                  )}

                  {/* Cancel */}
                  {isActive && (
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="flex items-center gap-1.5 rounded bg-red-500/10 px-3 py-1.5 text-xs text-red-400 transition-colors hover:bg-red-500/20"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  )}

                  {/* Reset (only when not active and there are logs) */}
                  {!isActive && engineState.logs.length > 0 && (
                    <button
                      type="button"
                      onClick={handleReset}
                      className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted transition-colors hover:bg-surface-active"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {/* -- Progress Bar -- */}
              {engineState.totalSteps > 0 && (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-text-dim">
                    <span>
                      Step {Math.min(engineState.currentStepIndex + 1, engineState.totalSteps)} / {engineState.totalSteps}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-active">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-300',
                        engineState.status === 'completed'
                          ? 'bg-green-500'
                          : engineState.status === 'failed'
                            ? 'bg-red-500'
                            : engineState.status === 'cancelled'
                              ? 'bg-orange-500'
                              : 'bg-primary',
                      )}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* -- Step Timeline + Log Panel (split vertically) -- */}
            <div className="flex min-h-0 flex-1 gap-4 overflow-hidden">
              {/* -- Step Timeline -- */}
              <div className="flex w-1/2 flex-col overflow-hidden rounded-lg border border-border bg-surface">
                <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
                  <ListOrdered className="h-3.5 w-3.5 text-text-dim" />
                  <span className="text-xs font-medium text-text">Steps</span>
                </div>

                <div className="flex-1 overflow-y-auto p-2">
                  {selectedScenario.steps.map((step, idx) => {
                    const isCurrent =
                      engineState.status !== 'idle' &&
                      idx === engineState.currentStepIndex
                    const isCompleted =
                      engineState.status !== 'idle' &&
                      idx < engineState.currentStepIndex
                    const isFuture =
                      engineState.status === 'idle' ||
                      idx > engineState.currentStepIndex

                    return (
                      <div
                        key={idx}
                        className={cn(
                          'flex items-start gap-2.5 rounded-md px-3 py-2 transition-colors',
                          isCurrent && 'border-l-2 border-l-primary bg-primary/5',
                          isCompleted && 'opacity-50',
                          isFuture && engineState.status !== 'idle' && 'opacity-40',
                        )}
                      >
                        {/* Step number / check */}
                        <div
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium',
                            isCurrent
                              ? 'bg-primary text-white'
                              : isCompleted
                                ? 'bg-green-500/15 text-green-400'
                                : 'bg-surface-active text-text-dim',
                          )}
                        >
                          {isCompleted ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            idx + 1
                          )}
                        </div>

                        {/* Step content */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'text-xs',
                                isCurrent
                                  ? 'font-medium text-text'
                                  : 'text-text-muted',
                              )}
                            >
                              {step.label}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center gap-1.5">
                            {/* Type badge */}
                            <span
                              className={cn(
                                'rounded px-1.5 py-0.5 text-[9px] font-medium',
                                STEP_TYPE_COLOR[step.type] ??
                                  'bg-surface-active text-text-dim',
                              )}
                            >
                              {step.type}
                            </span>

                            {/* Delay indicator */}
                            {step.delayMs > 0 && (
                              <span className="flex items-center gap-0.5 text-[9px] text-text-dim">
                                <Clock className="h-2.5 w-2.5" />
                                {step.delayMs}ms
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Current step indicator */}
                        {isCurrent && (
                          <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-pulse text-primary" />
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* -- Log Panel -- */}
              <div className="flex w-1/2 flex-col overflow-hidden rounded-lg border border-border bg-surface">
                <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
                  <AlertCircle className="h-3.5 w-3.5 text-text-dim" />
                  <span className="text-xs font-medium text-text">Logs</span>
                  {engineState.logs.length > 0 && (
                    <span className="rounded bg-surface-active px-1.5 py-0.5 text-[9px] text-text-dim">
                      {engineState.logs.length}
                    </span>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-2 font-mono">
                  {engineState.logs.length === 0 ? (
                    <div className="flex h-full items-center justify-center">
                      <p className="text-[11px] text-text-dim">
                        Logs will appear here when a scenario runs
                      </p>
                    </div>
                  ) : (
                    engineState.logs.map((entry, idx) => (
                      <div
                        key={idx}
                        className="flex gap-2 px-2 py-0.5 text-[11px] leading-relaxed"
                      >
                        <span className="shrink-0 text-text-dim">
                          {formatTimestamp(entry.timestamp)}
                        </span>
                        {entry.stepIndex >= 0 && (
                          <span className="shrink-0 text-text-dim">
                            [{entry.stepIndex + 1}]
                          </span>
                        )}
                        <span className={LOG_COLOR[entry.type]}>
                          {entry.message}
                        </span>
                      </div>
                    ))
                  )}
                  <div ref={logEndRef} />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
