// ---------------------------------------------------------------------------
// Display Message Store (OCPP 2.0.1+ B11/B12)
// ---------------------------------------------------------------------------
// In-memory CRUD for display messages managed via SetDisplayMessage,
// GetDisplayMessages, ClearDisplayMessage. Module-level singleton — no
// Zustand needed since no React component subscribes to this data.
// ---------------------------------------------------------------------------

export interface DisplayMessage {
  id: number
  priority: string
  state?: string
  startDateTime?: string
  endDateTime?: string
  transactionId?: string
  message: {
    format: string
    language?: string
    content: string
  }
}

const messages: Map<number, DisplayMessage> = new Map()

function setMessage(msg: DisplayMessage): void {
  messages.set(msg.id, msg)
}

function getMessage(id: number): DisplayMessage | undefined {
  return messages.get(id)
}

function getMessages(filter?: { priority?: string; state?: string }): DisplayMessage[] {
  let result = Array.from(messages.values())
  if (filter?.priority) result = result.filter((m) => m.priority === filter.priority)
  if (filter?.state) result = result.filter((m) => m.state === filter.state)
  return result
}

function clearMessage(id: number): boolean {
  return messages.delete(id)
}

function clearAll(): void {
  messages.clear()
}

export const displayMessageStore = {
  setMessage,
  getMessage,
  getMessages,
  clearMessage,
  clearAll,
}
