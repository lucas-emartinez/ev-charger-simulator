/**
 * OfflineMessageQueue - Per-instance FIFO queue for offline buffering
 *
 * When a charger instance is temporarily disconnected, messages can be
 * queued here and flushed once the connection is re-established.
 * In-memory only -- no file persistence needed for the simulator MVP.
 */

export class OfflineMessageQueue {
  private queues: Map<string, string[]> = new Map()

  /**
   * Add a message to the end of the instance queue.
   */
  enqueue(instanceId: string, message: string): void {
    const queue = this.queues.get(instanceId)
    if (queue) {
      queue.push(message)
    } else {
      this.queues.set(instanceId, [message])
    }
  }

  /**
   * Remove and return the first message from the instance queue.
   * Returns undefined if the queue is empty or doesn't exist.
   */
  dequeue(instanceId: string): string | undefined {
    const queue = this.queues.get(instanceId)
    if (!queue || queue.length === 0) return undefined
    return queue.shift()
  }

  /**
   * Return all queued messages for the instance and clear the queue.
   */
  flush(instanceId: string): string[] {
    const queue = this.queues.get(instanceId)
    if (!queue) return []
    const messages = [...queue]
    queue.length = 0
    return messages
  }

  /**
   * Number of messages waiting in the instance queue.
   */
  size(instanceId: string): number {
    return this.queues.get(instanceId)?.length ?? 0
  }

  /**
   * Clear the queue for a specific instance.
   */
  clear(instanceId: string): void {
    this.queues.delete(instanceId)
  }

  /**
   * Clear all queues across all instances.
   */
  clearAll(): void {
    this.queues.clear()
  }
}
