import { useRef, useEffect, useCallback } from 'react'
import { useInstanceStore, type MessageLogEntry } from '@/stores/instance-store'
import { useUiStore } from '@/stores/ui-store'
import { cn } from '@/lib/cn'
import { Trash2, Search } from 'lucide-react'

function MessageEntry({ entry }: { entry: MessageLogEntry }) {
  const time = new Date(entry.timestamp).toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  })

  const directionColors = {
    sent: 'text-msg-sent',
    received: 'text-msg-received',
    error: 'text-msg-error',
    info: 'text-msg-info',
  }

  const directionLabels = {
    sent: '→',
    received: '←',
    error: '✕',
    info: 'ℹ',
  }

  return (
    <div className="group flex items-start gap-2 px-4 py-1 text-[11px] font-mono hover:bg-surface-hover">
      <span className="shrink-0 text-text-dim">{time}</span>
      <span className={cn('shrink-0 w-3', directionColors[entry.direction])}>
        {directionLabels[entry.direction]}
      </span>
      <span className={cn('shrink-0 font-medium', directionColors[entry.direction])}>
        {entry.action || '—'}
      </span>
      <span className="truncate text-text-muted">
        {typeof entry.payload === 'object' ? JSON.stringify(entry.payload) : String(entry.payload)}
      </span>
      <button
        onClick={() => navigator.clipboard.writeText(entry.raw)}
        className="ml-auto shrink-0 opacity-0 group-hover:opacity-100 text-text-dim hover:text-text transition-opacity text-[10px]"
        title="Copy raw message"
      >
        copy
      </button>
    </div>
  )
}

export function ConsolePanel({ instanceId }: { instanceId: string }) {
  const messages = useInstanceStore((s) => s.instances[instanceId]?.messages ?? [])
  const clearMessages = useCallback(
    () => useInstanceStore.getState().clearMessages(instanceId),
    [instanceId],
  )
  const { consolePanelHeight, setConsolePanelHeight, messageFilter, setMessageFilter } = useUiStore()

  const scrollRef = useRef<HTMLDivElement>(null)
  const isResizing = useRef(false)

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages.length])

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault()
    isResizing.current = true
    const startY = e.clientY
    const startHeight = consolePanelHeight

    const onMove = (ev: MouseEvent) => {
      if (!isResizing.current) return
      const delta = startY - ev.clientY
      setConsolePanelHeight(Math.max(100, Math.min(600, startHeight + delta)))
    }

    const onUp = () => {
      isResizing.current = false
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const filteredMessages = messages.filter((m) => {
    if (messageFilter.direction && m.direction !== messageFilter.direction) return false
    if (messageFilter.action && !m.action.toLowerCase().includes(messageFilter.action.toLowerCase())) return false
    if (messageFilter.search && !m.raw.toLowerCase().includes(messageFilter.search.toLowerCase())) return false
    return true
  })

  return (
    <div
      className="flex flex-col border-t border-border bg-background"
      style={{ height: consolePanelHeight }}
    >
      {/* Resize handle */}
      <div
        onMouseDown={handleResizeStart}
        className="h-1 cursor-row-resize bg-border hover:bg-primary/50 transition-colors"
      />

      {/* Console toolbar */}
      <div className="flex items-center gap-2 border-b border-border px-4 py-1.5">
        <span className="text-xs font-medium text-text-muted">Console</span>
        <span className="text-[10px] text-text-dim">({filteredMessages.length})</span>

        <div className="flex-1" />

        {/* Quick filters */}
        <div className="flex items-center gap-1">
          {(['sent', 'received', 'error'] as const).map((dir) => (
            <button
              key={dir}
              onClick={() => setMessageFilter({
                ...messageFilter,
                direction: messageFilter.direction === dir ? undefined : dir,
              })}
              className={cn(
                'rounded px-1.5 py-0.5 text-[10px] transition-colors',
                messageFilter.direction === dir
                  ? dir === 'sent' ? 'bg-msg-sent/20 text-msg-sent'
                    : dir === 'received' ? 'bg-msg-received/20 text-msg-received'
                    : 'bg-msg-error/20 text-msg-error'
                  : 'text-text-dim hover:text-text-muted'
              )}
            >
              {dir}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={messageFilter.search ?? ''}
            onChange={(e) => setMessageFilter({ ...messageFilter, search: e.target.value || undefined })}
            placeholder="Filter..."
            className="h-6 w-32 rounded border border-border bg-surface pl-5 pr-2 text-[10px] text-text placeholder:text-text-muted focus:border-primary focus:outline-none"
          />
        </div>

        {/* Clear */}
        <button
          onClick={clearMessages}
          className="text-text-dim hover:text-error transition-colors"
          title="Clear console"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Message list */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden">
        {filteredMessages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-text-dim">
            No messages
          </div>
        ) : (
          filteredMessages.map((entry) => (
            <MessageEntry key={entry.id} entry={entry} />
          ))
        )}
      </div>
    </div>
  )
}
