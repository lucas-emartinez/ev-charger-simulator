/**
 * ConnectionManager - Multi-instance WebSocket orchestrator
 *
 * Holds a Map of OcppClient instances keyed by instanceId.
 * Each charger simulator tab gets its own client so you can
 * run multiple simulated chargers against the same (or different) CSMS.
 *
 * Includes store-and-forward: when a client is disconnected, eligible
 * OCPP messages (MeterValues, TransactionEvent, Start/StopTransaction)
 * are queued and flushed automatically on reconnect after BootNotification.
 */

import { OcppClient, OcppConnectionConfig, OcppEventCallback } from './ocpp-client'
import { OfflineMessageQueue } from './message-queue'

/** OCPP actions that should be queued when offline (transaction-critical data) */
const QUEUEABLE_ACTIONS = new Set([
  'MeterValues',
  'TransactionEvent',
  'StartTransaction',
  'StopTransaction',
])

/** Parse OCPP CALL JSON [2, messageId, action, payload] and return the action name */
function parseOcppAction(message: string): string | null {
  try {
    const parsed = JSON.parse(message)
    if (Array.isArray(parsed) && parsed[0] === 2 && typeof parsed[2] === 'string') {
      return parsed[2]
    }
  } catch {
    // Not valid JSON or not an OCPP CALL
  }
  return null
}

export class ConnectionManager {
  private clients: Map<string, OcppClient> = new Map()
  private eventCallback: OcppEventCallback
  private queue: OfflineMessageQueue = new OfflineMessageQueue()

  constructor(eventCallback: OcppEventCallback) {
    this.eventCallback = eventCallback
  }

  async connect(
    instanceId: string,
    config: OcppConnectionConfig
  ): Promise<{ success: boolean; error?: string }> {
    // If there's an existing client for this instance, disconnect it first
    const existing = this.clients.get(instanceId)
    if (existing) {
      existing.disconnect()
    }

    const client = new OcppClient(instanceId, this.eventCallback)
    this.clients.set(instanceId, client)

    return client.connect(config)
  }

  send(
    instanceId: string,
    message: string
  ): { success: boolean; error?: string; queued?: boolean } {
    const client = this.clients.get(instanceId)
    if (!client) {
      return { success: false, error: `No connection for instance "${instanceId}"` }
    }

    const result = client.send(message)
    if (!result.success && result.error === 'Not connected') {
      // Attempt to queue if it's a queueable action
      const action = parseOcppAction(message)
      if (action && QUEUEABLE_ACTIONS.has(action)) {
        this.queue.enqueue(instanceId, message)
        return { success: true, queued: true }
      }
      // Non-queueable actions (Heartbeat, BootNotification) are dropped
      return { success: false, error: `Not connected (${action ?? 'unknown'} dropped, not queueable)` }
    }

    return result
  }

  /**
   * Flush all queued messages for an instance, sending each in FIFO order.
   * Stops on first send failure and re-queues remaining messages.
   */
  async flushQueue(
    instanceId: string
  ): Promise<{ success: boolean; flushed: number; failed: number }> {
    const messages = this.queue.flush(instanceId)
    if (messages.length === 0) {
      return { success: true, flushed: 0, failed: 0 }
    }

    let flushed = 0
    for (let i = 0; i < messages.length; i++) {
      const client = this.clients.get(instanceId)
      if (!client) {
        // Re-queue remaining
        for (let j = i; j < messages.length; j++) {
          this.queue.enqueue(instanceId, messages[j])
        }
        return { success: false, flushed, failed: messages.length - i }
      }

      const result = client.send(messages[i])
      if (result.success) {
        flushed++
        // Small delay between messages to avoid overwhelming the CSMS
        if (i < messages.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
      } else {
        // Re-queue this message and all remaining
        for (let j = i; j < messages.length; j++) {
          this.queue.enqueue(instanceId, messages[j])
        }
        return { success: false, flushed, failed: messages.length - i }
      }
    }

    return { success: true, flushed, failed: 0 }
  }

  queueSize(instanceId: string): number {
    return this.queue.size(instanceId)
  }

  disconnect(instanceId: string): void {
    const client = this.clients.get(instanceId)
    if (client) {
      client.disconnect()
      // Keep client in map for reconnect detection — don't delete
    }
  }

  disconnectAll(): void {
    for (const [, client] of this.clients) {
      client.disconnect()
    }
    this.clients.clear()
    this.queue.clearAll()
  }

  isConnected(instanceId: string): boolean {
    const client = this.clients.get(instanceId)
    return client?.connected ?? false
  }

  get activeCount(): number {
    let count = 0
    for (const client of this.clients.values()) {
      if (client.connected) count++
    }
    return count
  }
}
