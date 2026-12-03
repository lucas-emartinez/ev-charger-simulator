import { cn } from '@/lib/cn'
import { useInstanceStore } from '@/stores/instance-store'
import type { ConnectionStatus } from '@/stores/instance-store'
import { Plus, X, Circle } from 'lucide-react'
import { closeInstance } from '@/lib/close-instance'
import { cleanupInstanceRefs } from '@/hooks/useOcppConnection'
import { cleanupEvseActors } from '@/hooks/useEvseActors'
import { cleanupFirmwareActor } from '@/hooks/useFirmwareActors'

// ---------------------------------------------------------------------------
// Status dot color mapping
// ---------------------------------------------------------------------------

const STATUS_COLOR: Record<ConnectionStatus, string> = {
  connected: 'text-success',
  error: 'text-error',
  disconnected: 'text-text-dim',
  connecting: 'text-text-dim',
  reconnecting: 'text-warning',
}

// ---------------------------------------------------------------------------
// TabBar
// ---------------------------------------------------------------------------

export function TabBar() {
  const tabOrder = useInstanceStore((s) => s.tabOrder)
  const instances = useInstanceStore((s) => s.instances)
  const activeInstanceId = useInstanceStore((s) => s.activeInstanceId)
  const setActive = useInstanceStore((s) => s.setActive)
  const addInstance = useInstanceStore((s) => s.addInstance)
  const removeInstance = useInstanceStore((s) => s.removeInstance)

  const isLastTab = tabOrder.length <= 1

  return (
    <div className="flex items-end overflow-x-auto border-b border-border bg-surface scrollbar-none">
      {tabOrder.map((id) => {
        const instance = instances[id]
        if (!instance) return null

        const isActive = id === activeInstanceId
        const status = instance.connection.status
        const label =
          instance.config.chargePointId.length > 24
            ? instance.config.chargePointId.slice(0, 24) + '...'
            : instance.config.chargePointId

        return (
          <button
            key={id}
            onClick={() => setActive(id)}
            className={cn(
              'group relative flex shrink-0 items-center gap-2 px-4 py-2 text-xs transition-colors',
              isActive
                ? 'border-x border-t border-border bg-background text-text -mb-px'
                : 'text-text-muted hover:bg-surface-hover hover:text-text'
            )}
          >
            {/* Status dot */}
            <Circle
              className={cn('h-2 w-2 shrink-0 fill-current', STATUS_COLOR[status])}
            />

            {/* Charge Point ID */}
            <span className="truncate">{label}</span>

            {/* Close button (hidden on last tab, visible on hover) */}
            {!isLastTab && (
              <span
                role="button"
                onClick={(e) => {
                  e.stopPropagation()
                  void closeInstance(id, {
                    disconnect: (instanceId) => window.api?.ws.disconnect(instanceId) ?? Promise.resolve(),
                    cleanupRefs: cleanupInstanceRefs,
                    cleanupEvseActors,
                    cleanupFirmwareActor,
                    removeInstance,
                  }).catch((err) => console.error('[TabBar] closing charger tab failed:', err))
                }}
                className={cn(
                  'ml-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-text-dim transition-colors hover:bg-surface-active hover:text-text',
                  isActive ? 'opacity-60 hover:opacity-100' : 'opacity-0 group-hover:opacity-60 hover:!opacity-100'
                )}
              >
                <X className="h-3 w-3" />
              </span>
            )}
          </button>
        )
      })}

      {/* Add tab button */}
      <button
        onClick={() => addInstance()}
        className="flex shrink-0 items-center justify-center px-3 py-2 text-text-dim transition-colors hover:bg-surface-hover hover:text-text"
        title="Add charger instance"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
