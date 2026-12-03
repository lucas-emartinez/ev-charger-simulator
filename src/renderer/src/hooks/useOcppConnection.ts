import { useCallback, useEffect } from 'react'
import { useInstanceStore, type ChargerInstance } from '@/stores/instance-store'
import { useEvseActors } from './useEvseActors'
import { createProtocolHandler } from '@/protocol'
import { buildCall, buildCallResult, parseMessage } from '@/protocol/message-builder'
import { VERSION_SUBPROTOCOL, CALL, CALL_RESULT, CALL_ERROR } from '@/types/ocpp'
import { REQUEST_TIMEOUT_MS } from '@/lib/constants'
import { MeterSimulator } from '@/simulation/meter-simulator'
import { EV_PROFILES } from '@/simulation/ev-profiles'
import type { OcppProtocolHandler, ProtocolContext, SideEffect } from '@/protocol/base'
import {
  getChargingProfileRegistry,
  removeChargingProfileRegistry,
  type ChargingProfile,
  type LimitOptions,
} from '@/stores/charging-profile-store'
import { connectorLimitOptions, evseRatedPowerKw, isDcConnector, ratedPowerKw } from '@/simulation/power-limit'
import type { EvseState, EvseStatus } from '@/types/evse'
import type { ChargerConfig, ConnectorConfig } from '@/types/charger'
import { useDeviceConfigStore } from '@/stores/device-config-store'
import { localAuthStore } from '@/stores/local-auth-store'
import { buildNotifyReport } from '@/protocol/v201/outgoing'
import { buildReportData } from '@/protocol/v201/incoming'
import { getFirmwareActor } from '@/hooks/useFirmwareActors'
import { basicAuthKeyChange } from '@/protocol/auth-key'

/**
 * Local pending-request entry with resolve/reject callbacks.
 * The instance store's PendingRequest is metadata-only (no callbacks),
 * so we track our own Map for promise resolution.
 */
interface LocalPendingRequest {
  resolve: (payload: Record<string, unknown>) => void
  reject: (error: Error) => void
  timeout: ReturnType<typeof setTimeout>
}

// ---------------------------------------------------------------------------
// Per-instance refs — one set of mutable refs per charger instance
// ---------------------------------------------------------------------------

interface InstanceRefs {
  protocol: OcppProtocolHandler | null
  bootRetry: ReturnType<typeof setTimeout> | null
  resumeMetrics: (() => void) | null
  heartbeatInterval: ReturnType<typeof setInterval> | null
  metricsInterval: ReturnType<typeof setInterval> | null
  metricsSimulators: Map<number, MeterSimulator>
  /** Connector each charging EVSE delivers through */
  chargingConnectors: Map<number, ConnectorConfig>
  isAutoMetrics: boolean
  pendingCallbacks: Map<string, LocalPendingRequest>
  /** Called when WS connects — triggers auto-boot if enabled */
  onConnected: (() => void) | null
  /** Called when WS disconnects — stops heartbeat/metrics */
  onDisconnected: (() => void) | null
  /** Called when a WS message arrives — routes to protocol handler */
  onMessage: ((raw: string) => void) | null
}

function createInstanceRefs(): InstanceRefs {
  return {
    protocol: null,
    bootRetry: null,
    resumeMetrics: null,
    heartbeatInterval: null,
    metricsInterval: null,
    metricsSimulators: new Map(),
    chargingConnectors: new Map(),
    isAutoMetrics: false,
    pendingCallbacks: new Map(),
    onConnected: null,
    onDisconnected: null,
    onMessage: null,
  }
}

type SimulatorGlobal = typeof globalThis & {
  __evSimOcppInstanceRefs?: Map<string, InstanceRefs>
}

// Keep request callbacks across Vite HMR. IPC listeners from the previous
// module instance can still receive a response during replacement; sharing the
// map prevents a valid OCPP response from becoming a false 30-second timeout.
const simulatorGlobal = globalThis as SimulatorGlobal
const allInstanceRefs =
  simulatorGlobal.__evSimOcppInstanceRefs ?? new Map<string, InstanceRefs>()
simulatorGlobal.__evSimOcppInstanceRefs = allInstanceRefs

/**
 * How the charging profiles of an EVSE are evaluated: its transaction start,
 * how amp limits convert on its connector, and (unless `withPeers` is false)
 * what the other charging EVSEs want, so the station maximum is shared.
 */
function evseLimitOptions(instanceId: string, evseId: number, now?: Date, withPeers = true): LimitOptions {
  const instance = useInstanceStore.getState().instances[instanceId]
  const refs = allInstanceRefs.get(instanceId)
  const connector = refs?.chargingConnectors.get(evseId)
    ?? instance?.config.evses.find((e) => e.id === evseId)?.connectors[0]
  const startTime = instance?.evses[evseId]?.transaction?.startTime
  const options: LimitOptions = {
    ...(now ? { now } : {}),
    ...(startTime ? { transactionStart: new Date(startTime) } : {}),
    ...(connector ? connectorLimitOptions(connector, refs?.metricsSimulators.get(evseId)?.getVoltage()) : {}),
  }
  if (withPeers && refs) {
    const registry = getChargingProfileRegistry(instanceId)
    options.peerDemandsKw = [...refs.metricsSimulators.entries()]
      .filter(([id]) => id !== evseId)
      .map(([id, peer]) => {
        const txLimit = registry.getTxLimitKw(id, evseLimitOptions(instanceId, id, now, false))
        return txLimit === null ? peer.ceilingKw() : Math.min(peer.ceilingKw(), txLimit)
      })
  }
  return options
}

/** Per-charger context for the protocol handlers: its own profiles and ratings. */
function protocolContextFor(instanceId: string): ProtocolContext {
  return {
    profiles: getChargingProfileRegistry(instanceId),
    ratedPowerKw: (evseId) =>
      evseRatedPowerKw(useInstanceStore.getState().instances[instanceId]?.config, evseId),
    // The whole station (evseId 0) gets the station maximum itself, not a share
    limitOptions: (evseId, now) => evseLimitOptions(instanceId, evseId, now, evseId !== 0),
    activeTransactionId: (evseId) =>
      useInstanceStore.getState().instances[instanceId]?.evses[evseId]?.transaction?.transactionId ?? null,
  }
}

function getInstanceRefs(instanceId: string): InstanceRefs {
  let refs = allInstanceRefs.get(instanceId)
  if (!refs) {
    refs = createInstanceRefs()
    allInstanceRefs.set(instanceId, refs)
  }
  return refs
}

/**
 * Clean up all refs for a given instance. Call this when a charger tab
 * is permanently removed so we don't leak timers/simulators.
 */
export function cleanupInstanceRefs(instanceId: string): void {
  const refs = allInstanceRefs.get(instanceId)
  if (refs) {
    if (refs.bootRetry) clearTimeout(refs.bootRetry)
    if (refs.heartbeatInterval) clearInterval(refs.heartbeatInterval)
    if (refs.metricsInterval) clearInterval(refs.metricsInterval)
    refs.pendingCallbacks.forEach((pending) => {
      clearTimeout(pending.timeout)
      pending.reject(new Error('Charger instance removed'))
    })
    refs.pendingCallbacks.clear()
    refs.metricsSimulators.clear()
    refs.chargingConnectors.clear()
    allInstanceRefs.delete(instanceId)
  }
  removeChargingProfileRegistry(instanceId)
}

// ---------------------------------------------------------------------------
// IPC Listener Management (ref-counted singleton)
// ---------------------------------------------------------------------------
// Multiple components mount useOcppConnection() simultaneously (Header,
// QuickActions, EvseDashboard, ScenarioPanel). We use a reference count so
// the FIRST mount registers listeners and the LAST unmount cleans them up.
// On HMR module re-evaluation, the ref count resets to 0 and stale listeners
// are torn down before new ones are registered.
// ---------------------------------------------------------------------------

let ipcRefCount = 0
let ipcCleanups: Array<() => void> = []
const IPC_LISTENER_GENERATION = Symbol('ev-sim-ipc-listener-generation')

function acquireIpcListeners(): void {
  ipcRefCount++
  if (ipcRefCount > 1) return // Already registered

  // Tear down stale listeners from a previous HMR cycle
  ipcCleanups.forEach((fn) => fn())
  ipcCleanups = []

  const api = window.api
  if (!api) return

  const removeMessage = api.ws.onMessage((data: unknown) => {
    const { instanceId, raw } = data as { instanceId: string; raw: string }
    const refs = allInstanceRefs.get(instanceId)
    refs?.onMessage?.(raw)
  })

  const removeStatus = api.ws.onStatus((data: unknown) => {
    const { instanceId, connected, reconnecting, attempt, nextRetryMs } = data as {
      instanceId: string
      connected: boolean
      reconnecting?: boolean
      attempt?: number
      nextRetryMs?: number
    }
    const store = useInstanceStore.getState()
    if (connected) {
      store.setConnectionStatus(instanceId, 'connected')
      store.setConnectedAt(instanceId, Date.now())
      const refs = allInstanceRefs.get(instanceId)
      refs?.onConnected?.()
    } else if (reconnecting) {
      // OCPP 2.0.1 §5.4: exponential backoff reconnection in progress
      store.setReconnecting(instanceId, attempt ?? 0, nextRetryMs ?? 0)
    } else {
      store.setConnectionStatus(instanceId, 'disconnected')
      const refs = allInstanceRefs.get(instanceId)
      refs?.onDisconnected?.()
    }
  })

  const removeError = api.ws.onError((data: unknown) => {
    const { instanceId, error } = data as { instanceId: string; error: string }
    const store = useInstanceStore.getState()
    store.setConnectionError(instanceId, error)
    store.setConnectionStatus(instanceId, 'error')
  })

  ipcCleanups = [removeMessage, removeStatus, removeError]
}

function releaseIpcListeners(): void {
  ipcRefCount = Math.max(0, ipcRefCount - 1)
  if (ipcRefCount > 0) return // Other consumers still active

  ipcCleanups.forEach((fn) => fn())
  ipcCleanups = []
}

// Typed empty record to avoid `?? {}` widening to `{}`
const EMPTY_EVSES: Record<number, EvseState> = {}

export function useOcppConnection(instanceId: string) {
  const config: ChargerConfig | undefined = useInstanceStore(
    (s: { instances: Record<string, ChargerInstance> }) => s.instances[instanceId]?.config,
  )
  const evseActors = useEvseActors(instanceId)
  const refs = getInstanceRefs(instanceId)

  // Stable accessor helpers (avoid subscribing to full store in closures)
  const getStore = useInstanceStore.getState
  const getInstance = (): ChargerInstance | undefined => getStore().instances[instanceId]
  const getEvses = (): Record<number, EvseState> => getInstance()?.evses ?? EMPTY_EVSES

  // Initialize protocol handler on version change
  useEffect(() => {
    if (!config) return
    refs.protocol = createProtocolHandler(config.ocppVersion, protocolContextFor(instanceId))
  }, [config?.ocppVersion])

  // Register IPC listeners with ref-counted cleanup (StrictMode + HMR safe)
  useEffect(() => {
    acquireIpcListeners()
    return () => releaseIpcListeners()
  }, [IPC_LISTENER_GENERATION])

  // Send a CALL message and wait for response
  const sendCall = useCallback(async (action: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const api = window.api
    if (!api) throw new Error('API not available')

    const { raw, messageId } = buildCall(action, payload)
    const store = getStore()

    // ---- Network simulation ------------------------------------------------
    const netSettings = getInstance()?.network.settings

    // 1. Packet loss simulation
    store.incrementTotal(instanceId)
    if (netSettings && netSettings.packetLossPct > 0) {
      if (Math.random() * 100 < netSettings.packetLossPct) {
        store.incrementDropped(instanceId)
        store.addMessage(instanceId, {
          direction: 'error',
          action: `${action} [DROPPED]`,
          messageId,
          payload,
          raw: `[Network Sim] Packet dropped (${netSettings.packetLossPct}% loss rate)`,
        })
        // Simulate the message being lost -- reject after a short delay
        return new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Network simulation: packet dropped')), 1000)
        })
      }
    }

    // 2. Latency simulation -- delay before the actual send
    if (netSettings && netSettings.latencyMs > 0) {
      const jitter = Math.random() * netSettings.latencyMs * 0.2 // 20% jitter
      const delay = netSettings.latencyMs + jitter - netSettings.latencyMs * 0.1
      await new Promise((resolve) => setTimeout(resolve, delay))
      store.updateAvgLatency(instanceId, Math.round(delay))
    }
    // ---- End network simulation --------------------------------------------

    store.addMessage(instanceId, {
      direction: 'sent',
      action,
      messageId,
      payload,
      raw,
    })

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        refs.pendingCallbacks.delete(messageId)
        getStore().resolvePendingRequest(instanceId, messageId)
        reject(new Error(`Timeout for ${action}`))
      }, REQUEST_TIMEOUT_MS)

      // Track in instance store (metadata only)
      getStore().addPendingRequest(instanceId, {
        messageId,
        action,
        sentAt: Date.now(),
      })

      // Track locally with callbacks
      refs.pendingCallbacks.set(messageId, {
        resolve: (response: Record<string, unknown>) => {
          clearTimeout(timeout)
          resolve(response)
        },
        reject: (error: Error) => {
          clearTimeout(timeout)
          reject(error)
        },
        timeout,
      })

      api.ws.send(instanceId, raw).then((result: Record<string, unknown>) => {
        if (result.queued) {
          // Message was queued for later delivery -- resolve immediately
          refs.pendingCallbacks.delete(messageId)
          getStore().resolvePendingRequest(instanceId, messageId)
          clearTimeout(timeout)
          getStore().addMessage(instanceId, {
            direction: 'info',
            action: `${action} [QUEUED]`,
            messageId,
            payload,
            raw: `[Offline] ${action} queued for delivery on reconnect`,
          })
          resolve({ queued: true })
        }
      }).catch((err: Error) => {
        refs.pendingCallbacks.delete(messageId)
        getStore().resolvePendingRequest(instanceId, messageId)
        clearTimeout(timeout)
        reject(err)
      })
    })
  }, [instanceId])

  // Send a CALL_RESULT response
  const sendCallResult = useCallback((messageId: string, payload: Record<string, unknown>) => {
    const api = window.api
    if (!api) return

    const raw = buildCallResult(messageId, payload)
    api.ws.send(instanceId, raw)

    getStore().addMessage(instanceId, {
      direction: 'sent',
      action: 'Response',
      messageId,
      payload,
      raw,
    })
  }, [instanceId])

  // Handle incoming WS message
  const handleIncomingMessage = useCallback((raw: string) => {
    const protocol = refs.protocol
    if (!protocol) return

    try {
      const { type, messageId, data } = parseMessage(raw)

      if (type === CALL_RESULT) {
        // Response to our request
        const payload = data[2] as Record<string, unknown>
        const pendingRequests = getInstance()?.connection.pendingRequests ?? {}
        const pending = pendingRequests[messageId]
        const localPending = refs.pendingCallbacks.get(messageId)

        getStore().addMessage(instanceId, {
          direction: 'received',
          action: pending?.action ? `${pending.action}Response` : 'Response',
          messageId,
          payload,
          raw,
        })

        if (localPending) {
          localPending.resolve(payload)
          refs.pendingCallbacks.delete(messageId)
          getStore().resolvePendingRequest(instanceId, messageId)
        }
      } else if (type === CALL_ERROR) {
        const [, , errorCode, errorDescription] = data as [number, string, string, string]
        const pendingRequests = getInstance()?.connection.pendingRequests ?? {}
        const pending = pendingRequests[messageId]
        const localPending = refs.pendingCallbacks.get(messageId)

        getStore().addMessage(instanceId, {
          direction: 'error',
          action: pending?.action ? `${pending.action}Error` : 'Error',
          messageId,
          payload: { errorCode, errorDescription },
          raw,
        })

        if (localPending) {
          localPending.reject(new Error(`${errorCode}: ${errorDescription}`))
          refs.pendingCallbacks.delete(messageId)
          getStore().rejectPendingRequest(instanceId, messageId, `${errorCode}: ${errorDescription}`)
        }
      } else if (type === CALL) {
        // Server-initiated request
        const action = data[2] as string
        const payload = data[3] as Record<string, unknown>

        getStore().addMessage(instanceId, {
          direction: 'received',
          action,
          messageId,
          payload,
          raw,
        })

        // Handle the incoming call
        const result = protocol.handleIncomingCall(action, payload)
        sendCallResult(messageId, result.response)

        // Process typed side effects (version-normalized by the protocol handler)
        if (result.sideEffects?.length) {
          handleSideEffects(result.sideEffects).catch((err) => {
            console.error(`[SideEffect] Error processing ${action}:`, err)
          })
        }
      }
    } catch (err) {
      getStore().addMessage(instanceId, {
        direction: 'error',
        action: 'ParseError',
        messageId: '',
        payload: { error: String(err) },
        raw,
      })
    }
  }, [instanceId])

  // Handle typed side effects from protocol handlers (version-normalized)
  const handleSideEffects = useCallback(async (effects: SideEffect[]) => {
    for (const effect of effects) {
      // A new basic-auth key from the CSMS must be used on the next connection
      // and survive a restart, so it goes into the (persisted) charger config.
      const newAuthKey = basicAuthKeyChange(effect)
      if (newAuthKey !== null) {
        getStore().updateConfig(instanceId, { authPassword: newAuthKey })
        getStore().addMessage(instanceId, {
          direction: 'info',
          action: 'ConfigApplied',
          messageId: '',
          payload: { key: effect.type === 'CONFIG_CHANGED' ? 'AuthorizationKey' : 'SecurityCtrlr.BasicAuthPassword' },
          raw: 'Basic-auth key changed by the CSMS; it is used from the next connection',
        })
      }

      switch (effect.type) {
        case 'REMOTE_START': {
          const { evseId, idTag, chargingProfile } = effect.data
          evseActors.sendEvent(evseId, { type: 'REMOTE_START', idTag })
          startCharging(evseId, evseId, idTag, true, chargingProfile)
          break
        }
        case 'REMOTE_STOP': {
          const { transactionId } = effect.data
          const evses = getEvses()
          const evseId = Object.values(evses).find(
            (e) => e.transaction?.transactionId === transactionId
              || String(e.transaction?.transactionId) === String(transactionId),
          )?.evseId
          if (evseId) {
            evseActors.sendEvent(evseId, { type: 'REMOTE_STOP' })
            stopCharging(evseId)
          }
          break
        }
        case 'CHANGE_AVAILABILITY': {
          const { operationalStatus } = effect.data
          const evseId = effect.data.evseId ?? 0
          const targetStatus: EvseStatus =
            operationalStatus === 'Inoperative' || operationalStatus === 'Unavailable'
              ? 'Unavailable'
              : 'Available'
          const machineEvent = targetStatus === 'Unavailable' ? 'SET_UNAVAIL' : 'SET_AVAIL'

          if (evseId === 0) {
            evseActors.sendToAll({ type: machineEvent })
            const evses = getEvses()
            for (const evse of Object.values(evses)) {
              const connCfg = getInstance()?.config.evses.find((e) => e.id === evse.evseId)
              const connId = connCfg?.connectors[0]?.id ?? 1
              await sendStatusNotification(evse.evseId, connId, targetStatus)
            }
          } else {
            evseActors.sendEvent(evseId, { type: machineEvent })
            const connCfg = getInstance()?.config.evses.find((e) => e.id === evseId)
            const connId = connCfg?.connectors[0]?.id ?? 1
            await sendStatusNotification(evseId, connId, targetStatus)
          }
          break
        }
        case 'TRIGGER_MESSAGE': {
          const { requestedMessage } = effect.data
          if (requestedMessage === 'BootNotification') sendBootNotification()
          else if (requestedMessage === 'Heartbeat') sendHeartbeat()
          else if (requestedMessage === 'StatusNotification') sendAllStatusNotifications()
          else if (requestedMessage === 'MeterValues') {
            const evses = getEvses()
            const chargerConfig = getInstance()?.config
            Object.values(evses).forEach((evse) => {
              if (evse.status === 'Charging') {
                const conn = chargerConfig?.evses.find((e) => e.id === evse.evseId)?.connectors[0]
                if (conn) sendMeterValues(evse.evseId, conn.id)
              }
            })
          } else if (requestedMessage === 'TransactionEvent') {
            const evses = getEvses()
            const chargerConfig = getInstance()?.config
            Object.values(evses).forEach((evse) => {
              if (evse.status === 'Charging' && evse.transaction) {
                const conn = chargerConfig?.evses.find((e) => e.id === evse.evseId)?.connectors[0]
                if (conn) sendMeterValues(evse.evseId, conn.id)
              }
            })
          }
          break
        }
        case 'UNLOCK_CONNECTOR': {
          const { evseId } = effect.data
          const evses = getEvses()
          const evse = evses[evseId]
          if (evse?.status === 'Charging') {
            evseActors.sendEvent(evseId, { type: 'REMOTE_STOP' })
            stopCharging(evseId)
          }
          evseActors.sendEvent(evseId, { type: 'SET_AVAIL' })
          getStore().addMessage(instanceId, {
            direction: 'info',
            action: 'UnlockConnector',
            messageId: '',
            payload: { evseId },
            raw: `Connector ${evseId} unlocked`,
          })
          break
        }
        case 'CLEAR_CACHE': {
          getStore().addMessage(instanceId, {
            direction: 'info',
            action: 'ClearCache',
            messageId: '',
            payload: {},
            raw: 'Authorization cache cleared',
          })
          break
        }
        case 'GET_BASE_REPORT': {
          const ocppVersion = getInstance()?.config?.ocppVersion
          if (ocppVersion && ocppVersion !== '1.6') {
            const allVars = useDeviceConfigStore.getState().getAllVariables()
            const reportData = buildReportData(allVars)

            const notifyPayload = buildNotifyReport(effect.data.requestId, 0, reportData, false)
            sendCall('NotifyReport', notifyPayload).catch(() => {
              // NotifyReport response is empty, ignore errors
            })
          }
          break
        }
        case 'CONFIG_CHANGED': {
          const { key, value } = effect.data
          // Runtime side effects for critical configuration keys
          if (key === 'HeartbeatInterval') {
            const newInterval = parseInt(value, 10)
            if (!isNaN(newInterval) && newInterval > 0) {
              stopHeartbeat()
              startHeartbeat(newInterval)
              getStore().addMessage(instanceId, {
                direction: 'info',
                action: 'ConfigApplied',
                messageId: '',
                payload: { key, value: newInterval },
                raw: `HeartbeatInterval changed to ${newInterval}s — timer restarted`,
              })
            }
          } else if (key === 'MeterValueSampleInterval') {
            const newInterval = parseInt(value, 10)
            if (!isNaN(newInterval) && newInterval > 0) {
              getStore().updateConfig(instanceId, { meterValueIntervalSec: newInterval })
              if (refs.isAutoMetrics) {
                stopAutoMetrics()
                startAutoMetrics()
              }
              getStore().addMessage(instanceId, {
                direction: 'info',
                action: 'ConfigApplied',
                messageId: '',
                payload: { key, value: newInterval },
                raw: `MeterValueSampleInterval changed to ${newInterval}s — metrics timer restarted`,
              })
            }
          }
          break
        }

        case 'SET_VARIABLES': {
          // Check for runtime-affecting variables after they've been stored
          const configState = useDeviceConfigStore.getState()

          // HeartbeatInterval (component: ChargingStation)
          const hbVar = configState.getVariable('ChargingStation', 'HeartbeatInterval')
          if (hbVar?.value) {
            const newInterval = parseInt(hbVar.value, 10)
            if (!isNaN(newInterval) && newInterval > 0) {
              stopHeartbeat()
              startHeartbeat(newInterval)
            }
          }

          // MeterValueSampleInterval (component: SampledDataCtrlr or TxCtrlr)
          const mvVar = configState.getVariable('SampledDataCtrlr', 'TxUpdatedInterval')
            ?? configState.getVariable('TxCtrlr', 'TxUpdatedInterval')
          if (mvVar?.value) {
            const newInterval = parseInt(mvVar.value, 10)
            if (!isNaN(newInterval) && newInterval > 0) {
              getStore().updateConfig(instanceId, { meterValueIntervalSec: newInterval })
              if (refs.isAutoMetrics) {
                stopAutoMetrics()
                startAutoMetrics()
              }
            }
          }
          break
        }

        case 'RESERVE_NOW': {
          const { reservationId, idTag, expiryDate, expiryDateTime, connectorId: resConnId, evseId: resEvseId } =
            effect.data as {
              reservationId: number
              idTag?: string
              expiryDate?: string
              expiryDateTime?: string
              connectorId?: number
              evseId?: number
            }
          const targetEvseId = resEvseId ?? resConnId ?? 1

          evseActors.sendEvent(targetEvseId, {
            type: 'RESERVE',
            reservationId,
            idTag: idTag ?? '',
          })

          const connCfg = getInstance()?.config.evses.find((e) => e.id === targetEvseId)
          const connId = connCfg?.connectors[0]?.id ?? 1
          await sendStatusNotification(targetEvseId, connId, 'Reserved')

          // Schedule expiration timer
          const expiry = expiryDateTime ?? expiryDate
          if (expiry) {
            const msUntilExpiry = new Date(expiry).getTime() - Date.now()
            if (msUntilExpiry > 0) {
              setTimeout(() => {
                // Only expire if still reserved
                const snapshot = evseActors.getSnapshot(targetEvseId)
                if (snapshot && String(snapshot.value) === 'Reserved') {
                  evseActors.sendEvent(targetEvseId, { type: 'RESERVATION_EXPIRED' })
                  sendStatusNotification(targetEvseId, connId, 'Available')
                  getStore().addMessage(instanceId, {
                    direction: 'info',
                    action: 'ReservationExpired',
                    messageId: '',
                    payload: { reservationId, evseId: targetEvseId },
                    raw: `Reservation ${reservationId} on EVSE ${targetEvseId} expired`,
                  })
                }
              }, msUntilExpiry)
            }
          }

          getStore().addMessage(instanceId, {
            direction: 'info',
            action: 'ReserveNow',
            messageId: '',
            payload: { reservationId, evseId: targetEvseId, idTag },
            raw: `EVSE ${targetEvseId} reserved (id: ${reservationId}) for ${idTag ?? 'unknown'}`,
          })
          break
        }

        case 'CANCEL_RESERVATION': {
          const { reservationId } = effect.data
          // Find the reserved EVSE by checking XState actor snapshots
          const instance = getInstance()
          const evseConfigs = instance?.config.evses ?? []
          let cancelledEvseId: number | null = null

          for (const evseCfg of evseConfigs) {
            const snapshot = evseActors.getSnapshot(evseCfg.id)
            if (snapshot && String(snapshot.value) === 'Reserved') {
              const ctx = snapshot.context as { reservationId: number | null }
              if (ctx.reservationId === reservationId) {
                cancelledEvseId = evseCfg.id
                break
              }
            }
          }

          if (cancelledEvseId !== null) {
            evseActors.sendEvent(cancelledEvseId, { type: 'CANCEL_RESERVATION' })
            const connCfg = instance?.config.evses.find((e) => e.id === cancelledEvseId)
            const connId = connCfg?.connectors[0]?.id ?? 1
            await sendStatusNotification(cancelledEvseId, connId, 'Available')
          }
          getStore().addMessage(instanceId, {
            direction: 'info',
            action: 'CancelReservation',
            messageId: '',
            payload: { reservationId, evseId: cancelledEvseId },
            raw: `Reservation ${reservationId} cancelled${cancelledEvseId ? ` (EVSE ${cancelledEvseId})` : ''}`,
          })
          break
        }

        case 'UPDATE_FIRMWARE': {
          const fwPayload = effect.data as Record<string, unknown>
          const location = (fwPayload.location as string) ?? ''
          const fwVersion = (fwPayload.firmware as Record<string, unknown>)?.version as string ?? 'unknown'

          // Use the shared firmware actor so the UI (FirmwareTab) sees progress
          const fwActor = getFirmwareActor(instanceId)

          const sendFwStatus = async (status: string) => {
            await sendCall('FirmwareStatusNotification', { status }).catch(() => {})
            getStore().addMessage(instanceId, {
              direction: 'info',
              action: 'FirmwareStatus',
              messageId: '',
              payload: { status },
              raw: `Firmware status: ${status}`,
            })
          }

          // Subscribe to firmware state transitions for OCPP notifications
          const fwSub = fwActor.subscribe((snapshot) => {
            const sName = String(snapshot.value)

            const statusMap: Record<string, string> = {
              Downloading: 'Downloading',
              Downloaded: 'Downloaded',
              Installing: 'Installing',
              Installed: 'Installed',
              DownloadFailed: 'DownloadFailed',
              InstallationFailed: 'InstallationFailed',
            }
            if (statusMap[sName]) {
              sendFwStatus(statusMap[sName])
            }

            // Auto-trigger install after download completes
            if (sName === 'Downloaded') {
              setTimeout(() => fwActor.send({ type: 'INSTALL_REQUEST' }), 1000)
            }

            // Auto-reboot after install completes
            if (sName === 'Installed') {
              setTimeout(async () => {
                fwActor.send({ type: 'REBOOT' })
                fwSub.unsubscribe()
                // Simulate reboot: disconnect → reconnect → boot
                await disconnect()
                setTimeout(() => connect(), 3000)
              }, 2000)
            }

            // Clean up on failure
            if (sName === 'DownloadFailed' || sName === 'InstallationFailed') {
              fwSub.unsubscribe()
            }
          })

          // Trigger download on the shared actor
          fwActor.send({ type: 'DOWNLOAD_REQUEST', location, version: fwVersion })
          break
        }

        case 'RESET': {
          const resetType = effect.data.resetType ?? 'Immediate'

          getStore().addMessage(instanceId, {
            direction: 'info',
            action: 'Reset',
            messageId: '',
            payload: { type: resetType },
            raw: `Reset requested: ${resetType}`,
          })

          // Stop all active transactions first (like a real charger)
          const evses = getEvses()
          for (const evse of Object.values(evses)) {
            if (evse.status === 'Charging' || evse.status === 'SuspendedEV' || evse.status === 'SuspendedEVSE') {
              await stopCharging(evse.evseId)
            }
          }

          if (resetType === 'Immediate' || resetType === 'Hard') {
            // Hard/Immediate: disconnect immediately, reconnect after delay
            stopHeartbeat()
            stopAutoMetrics()
            await disconnect()
            setTimeout(async () => {
              await connect()
            }, 3000)
          } else {
            // Soft/OnIdle: transactions already stopped, reboot after short delay
            setTimeout(async () => {
              stopHeartbeat()
              stopAutoMetrics()
              await disconnect()
              setTimeout(() => connect(), 2000)
            }, 1000)
          }
          break
        }

        // Remaining side effect types are no-ops in the simulator
        default:
          break
      }
    }
  }, [instanceId])

  // Connection
  const connect = useCallback(async () => {
    const api = window.api
    if (!api) return
    if (!config) return

    const store = getStore()
    store.setConnectionStatus(instanceId, 'connecting')
    store.setConnectionError(instanceId, null)

    // Preserve the EVSE transaction state across a WebSocket reconnect. Recreating
    // actors here made the offline scenario forget its transaction before it could
    // send the queued MeterValues and StopTransaction.
    const hasConfiguredActors = config.evses.every((evse) => evseActors.hasActor(evse.id))
    const currentEvses = store.instances[instanceId]?.evses ?? {}
    const hasMatchingEvses = Object.keys(currentEvses).length === config.evses.length
    if (!hasConfiguredActors || !hasMatchingEvses) {
      evseActors.initActors()
    }

    // Load certificate file contents for TLS profiles
    // P2/P3: CA cert for server verification. P3 only: client cert/key for mutual TLS.
    let tlsCaCert: string | undefined
    let tlsClientCert: string | undefined
    let tlsClientKey: string | undefined

    if (config.securityProfile >= 2 && config.tlsCaCertPath && api.certs) {
      const certResult = await api.certs.readCertFile(config.tlsCaCertPath)
      if (certResult.success) tlsCaCert = certResult.content
    }
    if (config.securityProfile === 3 && api.certs) {
      if (config.tlsClientCertPath) {
        const certResult = await api.certs.readCertFile(config.tlsClientCertPath)
        if (certResult.success) tlsClientCert = certResult.content
      }
      if (config.tlsClientKeyPath) {
        const certResult = await api.certs.readCertFile(config.tlsClientKeyPath)
        if (certResult.success) tlsClientKey = certResult.content
      }
    }

    const result = await api.ws.connect(instanceId, {
      url: config.serverUrl,
      chargePointId: config.chargePointId,
      username: config.authUsername,
      password: config.authPassword,
      subprotocol: VERSION_SUBPROTOCOL[config.ocppVersion],
      isAuthKeyHex: config.isAuthKeyHex,
      securityProfile: config.securityProfile,
      tlsCaCert,
      tlsClientCert,
      tlsClientKey,
    })

    if (!result.success) {
      store.setConnectionStatus(instanceId, 'error')
      store.setConnectionError(instanceId, result.error ?? 'Connection failed')
    } else {
      // Network simulation: schedule auto-disconnect if enabled
      const netSettings = getInstance()?.network.settings
      if (netSettings?.autoDisconnectEnabled && netSettings.autoDisconnectMs > 0) {
        setTimeout(() => {
          getStore().addMessage(instanceId, {
            direction: 'error',
            action: 'AutoDisconnect',
            messageId: '',
            payload: {},
            raw: `[Network Sim] Connection dropped after ${netSettings.autoDisconnectMs}ms`,
          })
          getStore().incrementConnectionDrops(instanceId)
          disconnect()
        }, netSettings.autoDisconnectMs)
      }
    }
  }, [config, instanceId])

  const disconnect = useCallback(async () => {
    const api = window.api
    if (!api) return

    stopHeartbeat()
    stopAutoMetrics()
    await api.ws.disconnect(instanceId)
    getStore().setConnectionStatus(instanceId, 'disconnected')
  }, [instanceId])

  // OCPP Messages -- StatusNotification helpers defined first so sendBootNotification can call them

  const sendHeartbeat = useCallback(async () => {
    const protocol = refs.protocol
    if (!protocol) return

    try {
      const payload = protocol.buildHeartbeat()
      await sendCall('Heartbeat', payload)
      getStore().heartbeatReceived(instanceId)
    } catch {
      // Heartbeat failures are expected during reconnection
    }
  }, [instanceId])

  const startHeartbeat = useCallback((intervalSec: number) => {
    stopHeartbeat()
    if (!Number.isFinite(intervalSec) || intervalSec <= 0) return
    refs.heartbeatInterval = setInterval(() => {
      sendHeartbeat()
    }, intervalSec * 1000)
  }, [sendHeartbeat])

  const stopHeartbeat = useCallback(() => {
    if (refs.heartbeatInterval) {
      clearInterval(refs.heartbeatInterval)
      refs.heartbeatInterval = null
    }
  }, [instanceId])

  const sendStatusNotification = useCallback(async (evseId: number, connectorId: number, status: EvseStatus) => {
    const protocol = refs.protocol
    if (!protocol) return

    try {
      const payload = protocol.buildStatusNotification(evseId, connectorId, status)
      await sendCall('StatusNotification', payload)
    } catch (err) {
      console.error('StatusNotification failed:', err)
    }
  }, [instanceId])

  const sendAllStatusNotifications = useCallback(async () => {
    const instance = getInstance()
    if (!instance) return

    const evses = instance.evses
    const chargerConfig = instance.config

    for (const evse of Object.values(evses)) {
      const evseConfig = chargerConfig.evses.find((e) => e.id === evse.evseId)
      const connectorId = evseConfig?.connectors[0]?.id ?? 1
      await sendStatusNotification(evse.evseId, connectorId, evse.status)
    }
  }, [sendStatusNotification, instanceId])

  const sendBootNotification = useCallback(async function boot(): Promise<void> {
    if (refs.bootRetry) clearTimeout(refs.bootRetry)
    refs.bootRetry = null
    const currentConfig = getInstance()?.config
    if (!currentConfig) return

    // Ensure protocol handler matches current config version (prevent race condition
    // where useEffect hasn't fired yet but WS onConnected already triggered)
    const currentVersion = currentConfig.ocppVersion
    if (!refs.protocol || refs.protocol.version !== currentVersion) {
      refs.protocol = createProtocolHandler(currentVersion, protocolContextFor(instanceId))
    }
    const protocol = refs.protocol
    if (!protocol) return

    try {
      const payload = protocol.buildBootNotification(currentConfig)
      const response = await sendCall('BootNotification', payload)

      const status = response.status
      const interval = Number(response.interval ?? currentConfig.heartbeatIntervalSec)
      if (status !== 'Accepted') {
        stopHeartbeat()
        if (status !== 'Pending' && status !== 'Rejected') throw new Error('Invalid boot status')
        const retrySeconds = Number.isFinite(interval) && interval > 0 ? interval : 60
        getStore().addMessage(instanceId, {
          direction: 'info', action: `Boot${status}`, messageId: '',
          payload: response, raw: `Boot ${status}, retry in ${retrySeconds}s`,
        })
        refs.bootRetry = setTimeout(() => { void boot() }, retrySeconds * 1000)
        return
      }

      startHeartbeat(interval)
      getStore().addMessage(instanceId, {
        direction: 'info', action: 'BootAccepted', messageId: '',
        payload: response, raw: `Boot accepted, heartbeat interval: ${interval}s`,
      })
      await sendAllStatusNotifications()
      refs.resumeMetrics?.()
      const flushResult = await window.api.ws.flushQueue(instanceId)
      if (flushResult.flushed && flushResult.flushed > 0) {
        getStore().addMessage(instanceId, {
          direction: 'info', action: 'QueueFlushed', messageId: '',
          payload: flushResult, raw: `Flushed ${flushResult.flushed} queued messages from offline period`,
        })
      }
    } catch (err) {
      getStore().addMessage(instanceId, {
        direction: 'error',
        action: 'BootError',
        messageId: '',
        payload: { error: String(err) },
        raw: String(err),
      })
    }
  }, [instanceId, sendAllStatusNotifications, startHeartbeat, stopHeartbeat])

  // Keep the instance ref in sync so the singleton IPC handler can call auto-boot
  refs.onConnected = async () => {
    const currentConfig = getInstance()?.config
    if (currentConfig?.autoBootOnConnect) {
      await sendBootNotification()
    } else {
      refs.resumeMetrics?.()
    }
  }

  refs.resumeMetrics = () => {
    // Resume metrics for EVSEs that were charging before disconnect.
    // After backend restart, the Zustand store still holds transaction data
    // and MeterSimulator instances survive in refs — we just need to restart
    // the interval that ticks them so MeterValues/TransactionEvent flow again.
    const evses = getEvses()
    const hasActiveCharging = Object.values(evses).some(
      (e) => e.status === 'Charging' && e.transaction,
    )
    if (hasActiveCharging && !refs.isAutoMetrics) {
      startAutoMetrics()
    }
  }

  // Wire up disconnect handler for heartbeat/metrics cleanup
  refs.onDisconnected = () => {
    if (refs.bootRetry) clearTimeout(refs.bootRetry)
    refs.bootRetry = null
    stopHeartbeat()
    stopAutoMetrics()
    refs.pendingCallbacks.forEach((pending, messageId) => {
      clearTimeout(pending.timeout)
      pending.reject(new Error('WebSocket disconnected before OCPP response'))
      getStore().rejectPendingRequest(
        instanceId,
        messageId,
        'WebSocket disconnected before OCPP response',
      )
    })
    refs.pendingCallbacks.clear()
  }

  // Wire up message handler
  refs.onMessage = handleIncomingMessage

  /** A TxProfile applies only to its transaction (OCPP 1.6 3.13.1, 2.0.1 K01) */
  const endTransactionProfiles = (evseId: number): void => {
    getChargingProfileRegistry(instanceId).clear({ evseId, purpose: 'TxProfile' })
  }

  const startCharging = useCallback(async (
    evseId: number,
    connectorId: number,
    idTag?: string,
    autoMetrics = true,
    /** TxProfile sent with RemoteStartTransaction / RequestStartTransaction */
    txProfile?: ChargingProfile,
  ) => {
    const protocol = refs.protocol
    if (!protocol) return false

    const currentConfig = getInstance()?.config
    if (!currentConfig) return false

    // Read version from instance state directly to avoid stale closure
    const ocppVersion = currentConfig.ocppVersion

    const tag = idTag ?? 'SIM-LOCAL-001'
    const evseConfig = currentConfig.evses.find((e) => e.id === evseId)
    const connector = evseConfig?.connectors.find((c) => c.id === connectorId) ?? evseConfig?.connectors[0]
    if (!connector) {
      getStore().addMessage(instanceId, {
        direction: 'error',
        action: 'StartError',
        messageId: '',
        payload: { evseId, connectorId },
        raw: `EVSE ${evseId} has no connector ${connectorId} configured`,
      })
      return false
    }

    // If EVSE is still in Finishing from a previous session, clean up stale
    // transaction data in Zustand before starting the new session. The XState
    // machine handles its own cleanup via assignTransactionClear on PLUG_IN.
    const evseSnapshot = evseActors.getSnapshot(evseId)
    if (evseSnapshot && String(evseSnapshot.value) === 'Finishing') {
      getStore().stopTransaction(instanceId, evseId)
      endTransactionProfiles(evseId)
      getStore().updateEvseMetrics(instanceId, evseId, { powerKw: 0, energyWh: 0, soc: 0, voltage: 0, current: 0 })
      refs.metricsSimulators.delete(evseId)
      refs.chargingConnectors.delete(evseId)
    }

    // Check if EVSE is reserved for a different user
    if (evseSnapshot && String(evseSnapshot.value) === 'Reserved') {
      const ctx = evseSnapshot.context as { idTag: string | null }
      if (ctx.idTag && ctx.idTag !== tag) {
        getStore().addMessage(instanceId, {
          direction: 'error',
          action: 'ReservationBlocked',
          messageId: '',
          payload: { evseId, reservedFor: ctx.idTag, attempted: tag },
          raw: `EVSE ${evseId} reserved for ${ctx.idTag}, not ${tag} — rejected`,
        })
        return false
      }
    }

    // Set status to Preparing via XState (syncs to Zustand via subscription)
    evseActors.sendEvent(evseId, { type: 'PLUG_IN' })
    await sendStatusNotification(evseId, connectorId, 'Preparing')

    try {
      // Authorize — fall back to local auth list if offline
      let authStatus: string | undefined = 'Accepted'
      try {
        const authPayload = protocol.buildAuthorize(tag)
        const authResponse = await sendCall('Authorize', authPayload)
        authStatus = ((authResponse.idTagInfo as Record<string, unknown>)?.status as string) ??
                     ((authResponse.idTokenInfo as Record<string, unknown>)?.status as string)
      } catch {
        // Offline — try local authorization list
        const localAuth = localAuthStore.authorize(tag)
        if (localAuth) {
          authStatus = localAuth.status
          getStore().addMessage(instanceId, {
            direction: 'info',
            action: 'LocalAuth',
            messageId: '',
            payload: { idTag: tag, status: localAuth.status },
            raw: `Offline auth via local list: ${tag} → ${localAuth.status}`,
          })
        } else {
          authStatus = 'Invalid'
          getStore().addMessage(instanceId, {
            direction: 'error',
            action: 'LocalAuthFailed',
            messageId: '',
            payload: { idTag: tag },
            raw: `Offline: ${tag} not in local auth list — rejected`,
          })
        }
      }

      if (authStatus !== 'Accepted' && authStatus !== 'ConcurrentTx') {
        evseActors.sendEvent(evseId, { type: 'AUTH_FAIL' })
        await sendStatusNotification(evseId, connectorId, 'Available')
        getStore().addMessage(instanceId, {
          direction: 'error',
          action: 'AuthRejected',
          messageId: '',
          payload: { status: authStatus },
          raw: `Authorization rejected: ${authStatus}`,
        })
        return false
      }

      // Start transaction
      const startPayload = protocol.buildStartTransaction(evseId, connectorId, tag, 0)
      const txAction = ocppVersion === '1.6' ? 'StartTransaction' : 'TransactionEvent'
      const startResponse = await sendCall(txAction, startPayload)

      // In v1.6, the CSMS assigns the transactionId in the response.
      // In v2.0.1+, the charger generates it — extract from the payload we sent.
      const rawTransactionId = ocppVersion === '1.6'
        ? ((startResponse.transactionId as string | number) ?? `SIM-TX-${Date.now()}`)
        : ((startPayload.transactionInfo as Record<string, unknown>)?.transactionId ?? `SIM-TX-${Date.now()}`)
      const transactionId = typeof rawTransactionId === 'string' || typeof rawTransactionId === 'number'
        ? rawTransactionId
        : `SIM-TX-${Date.now()}`

      // Update EVSE state: XState handles status transition, Zustand tracks transaction data
      getStore().startTransaction(instanceId, evseId, {
        transactionId,
        idTag: tag,
        startTime: new Date().toISOString(),
        startMeterWh: 0,
        seqNo: 0,
      })
      // The remote start's profile limits this transaction only
      if (txProfile) {
        getChargingProfileRegistry(instanceId).install(evseId, { ...txProfile, transactionId })
      }
      evseActors.sendEvent(evseId, {
        type: 'AUTH_OK',
        idTag: tag,
        transactionId: String(transactionId),
      })
      await sendStatusNotification(evseId, connectorId, 'Charging')

      // Initialize meter simulator (use EV profile + initial SoC if configured)
      const currentEvses = getEvses()
      const evProfileName = currentEvses[evseId]?.evProfile
      const evProfile = evProfileName ? EV_PROFILES.find((p) => p.name === evProfileName) : undefined
      const batteryKwh = evProfile?.batteryCapacityKwh ?? 60
      const nominalVoltage = evProfile?.nominalVoltage
      const isDC = isDcConnector(connector)
      const initialSoc = currentEvses[evseId]?.initialSoc
      const profiles = getChargingProfileRegistry(instanceId)
      const { phases } = connectorLimitOptions(connector)
      // Delivered power = min(connector rating, charging profile limit, EV limit).
      // Amp limits convert with the live DC bus voltage on DC, and the station
      // maximum is shared with the other charging EVSEs.
      const sim = new MeterSimulator({
        ratedPowerKw: ratedPowerKw(connector),
        evMaxPowerKw: evProfile?.maxChargePowerKw ?? null,
        profileLimitKw: () => profiles.getEffectiveLimitKw(evseId, evseLimitOptions(instanceId, evseId)),
        batteryCapacityKwh: batteryKwh,
        isAC: !isDC,
        phases,
        nominalVoltage,
        initialSoc,
      })
      refs.metricsSimulators.set(evseId, sim)
      refs.chargingConnectors.set(evseId, connector)

      // Auto-start periodic MeterValues -- real chargers always do this
      if (autoMetrics && !refs.isAutoMetrics) {
        startAutoMetrics()
      }

      return true

    } catch (err) {
      getStore().updateEvseStatus(instanceId, evseId, 'Available')
      getStore().addMessage(instanceId, {
        direction: 'error',
        action: 'StartError',
        messageId: '',
        payload: { error: String(err) },
        raw: String(err),
      })
      return false
    }
  }, [instanceId])

  const stopCharging = useCallback(async (evseId: number): Promise<boolean> => {
    const protocol = refs.protocol
    if (!protocol) return false

    const currentConfig = getInstance()?.config
    if (!currentConfig) return false

    // Read version from instance state directly to avoid stale closure
    const ocppVersion = currentConfig.ocppVersion

    const evses = getEvses()
    const evse = evses[evseId]
    if (!evse?.transaction) return false

    const evseConfig = currentConfig.evses.find((e) => e.id === evseId)
    const connectorId = evseConfig?.connectors[0]?.id ?? 1

    try {
      const stopPayload = protocol.buildStopTransaction(
        evse.transaction.transactionId,
        Math.round(evse.metrics.energyWh),
        'Local',
        evse.transaction.idTag
      )
      const txAction = ocppVersion === '1.6' ? 'StopTransaction' : 'TransactionEvent'
      await sendCall(txAction, stopPayload)

      // XState handles status transition (Charging -> Finishing -> Available)
      evseActors.sendEvent(evseId, { type: 'STOP', reason: 'Local' })
      // Instance store handles transaction data cleanup
      getStore().stopTransaction(instanceId, evseId)
      endTransactionProfiles(evseId)
      getStore().updateEvseMetrics(instanceId, evseId, { powerKw: 0, soc: 0, voltage: 0, current: 0 })
      refs.metricsSimulators.delete(evseId)
      refs.chargingConnectors.delete(evseId)

      // Stop auto metrics if no EVSEs are still charging
      const currentEvses = getEvses()
      const remainingCharging = Object.values(currentEvses)
        .some((e) => e.status === 'Charging' && e.evseId !== evseId)
      if (!remainingCharging) {
        stopAutoMetrics()
      }

      await sendStatusNotification(evseId, connectorId, 'Available')
      return true
    } catch (err) {
      getStore().addMessage(instanceId, {
        direction: 'error',
        action: 'StopError',
        messageId: '',
        payload: { error: String(err) },
        raw: String(err),
      })
      return false
    }
  }, [instanceId])

  const sendMeterValues = useCallback(async (evseId: number, connectorId: number) => {
    const protocol = refs.protocol
    if (!protocol) return

    const evses = getEvses()
    const evse = evses[evseId]
    if (!evse) return

    // Tick simulator if available
    const sim = refs.metricsSimulators.get(evseId)
    if (sim) {
      const currentConfig = getInstance()?.config
      const meterValueIntervalSec = currentConfig?.meterValueIntervalSec ?? 30
      const newMetrics = sim.tick(meterValueIntervalSec)
      getStore().updateEvseMetrics(instanceId, evseId, newMetrics)

      // Update seqNo for v2.0.1+
      if (evse.transaction) {
        const freshEvses = getEvses()
        const freshEvse = freshEvses[evseId]
        if (freshEvse?.transaction) {
          getStore().startTransaction(instanceId, evseId, {
            ...freshEvse.transaction,
            seqNo: freshEvse.transaction.seqNo + 1,
          })
        }
      }
    }

    const freshEvses = getEvses()
    const currentEvse = freshEvses[evseId]
    if (!currentEvse) return

    try {
      // Read version from instance state directly to avoid stale closure in setInterval
      const ocppVersion = getInstance()?.config?.ocppVersion ?? '2.0.1'

      const payload = protocol.buildMeterValues(
        evseId,
        connectorId,
        currentEvse.metrics,
        currentEvse.transaction?.transactionId
      )

      if (ocppVersion === '1.6') {
        await sendCall('MeterValues', payload)
      } else {
        // For 2.0.1+, send as TransactionEvent(Updated) with embedded meterValues
        if (currentEvse.transaction) {
          const txPayload = protocol.buildTransactionEventUpdated(
            evseId,
            connectorId,
            currentEvse.metrics,
            String(currentEvse.transaction.transactionId),
            currentEvse.transaction.seqNo ?? 1,
          )
          await sendCall('TransactionEvent', txPayload)
        } else {
          await sendCall('MeterValues', payload)
        }
      }
    } catch (err) {
      // Meter value failures are non-critical
      console.error('MeterValues failed:', err)
    }
  }, [instanceId])

  // Auto metrics
  const toggleAutoMetrics = useCallback(() => {
    if (refs.isAutoMetrics) {
      stopAutoMetrics()
    } else {
      startAutoMetrics()
    }
  }, [instanceId])

  const startAutoMetrics = useCallback(() => {
    stopAutoMetrics()
    refs.isAutoMetrics = true
    getStore().setAutoMetrics(instanceId, true)
    const currentConfig = getInstance()?.config
    const intervalMs = (currentConfig?.meterValueIntervalSec ?? 30) * 1000

    refs.metricsInterval = setInterval(() => {
      const evses = getEvses()
      const chargerConfig = getInstance()?.config

      Object.values(evses).forEach((evse) => {
        if (evse.status === 'Charging') {
          const evseConfig = chargerConfig?.evses.find((e) => e.id === evse.evseId)
          const connectorId = evseConfig?.connectors[0]?.id ?? 1
          sendMeterValues(evse.evseId, connectorId)
        }
      })
    }, intervalMs)
  }, [instanceId, sendMeterValues])

  const stopAutoMetrics = useCallback(() => {
    refs.isAutoMetrics = false
    getStore().setAutoMetrics(instanceId, false)
    if (refs.metricsInterval) {
      clearInterval(refs.metricsInterval)
      refs.metricsInterval = null
    }
  }, [instanceId])

  const isAutoMetricsActive = useInstanceStore(
    (s) => s.instances[instanceId]?.isAutoMetrics ?? false,
  )

  /**
   * Handle EV cable disconnect. Checks the StopTransactionOnEVSideDisconnect
   * config (v1.6) or StopTxOnEVSideDisconnect variable (v2.0.1+) to decide
   * whether to stop the transaction or just suspend.
   */
  const handleEvDisconnect = useCallback(async (evseId: number) => {
    const configStore = useDeviceConfigStore.getState()

    // Check v1.6 config key
    const stopOnDisconnectV16 = configStore.getConfigValue('StopTransactionOnEVSideDisconnect')
    // Check v2.0.1+ variable
    const stopOnDisconnectVar = configStore.getVariable('TxCtrlr', 'StopTxOnEVSideDisconnect')

    // Default: true per OCPP spec — stop transaction on EV disconnect
    const shouldStop = stopOnDisconnectV16 === 'true'
      || stopOnDisconnectVar?.value === 'true'
      || (stopOnDisconnectV16 === undefined && !stopOnDisconnectVar)

    if (shouldStop) {
      evseActors.sendEvent(evseId, { type: 'EV_DISCONNECT' })
      await stopCharging(evseId)
    } else {
      evseActors.sendEvent(evseId, { type: 'SUSPEND_EV' })
      const connCfg = getInstance()?.config.evses.find((e) => e.id === evseId)
      const connId = connCfg?.connectors[0]?.id ?? 1
      await sendStatusNotification(evseId, connId, 'SuspendedEV')
      getStore().addMessage(instanceId, {
        direction: 'info',
        action: 'EVSuspended',
        messageId: '',
        payload: { evseId },
        raw: `EV disconnected on EVSE ${evseId} — suspended (StopTxOnEVSideDisconnect=false)`,
      })
    }
  }, [instanceId])

  return {
    connect,
    disconnect,
    sendBootNotification,
    sendHeartbeat,
    sendStatusNotification,
    sendAllStatusNotifications,
    startCharging,
    stopCharging,
    handleEvDisconnect,
    sendMeterValues,
    toggleAutoMetrics,
    isAutoMetricsActive,
    evseActors,
  }
}
