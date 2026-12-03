import { useInstanceStore } from '@/stores/instance-store'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/formatters'

export function StatusBar({ instanceId }: { instanceId: string }) {
  const status = useInstanceStore((s) => s.instances[instanceId]?.connection.status ?? 'disconnected')
  const connectedAt = useInstanceStore((s) => s.instances[instanceId]?.connection.connectedAt ?? null)
  const lastHeartbeat = useInstanceStore((s) => s.instances[instanceId]?.connection.lastHeartbeat ?? null)
  const reconnectAttempt = useInstanceStore((s) => s.instances[instanceId]?.connection.reconnectAttempt ?? 0)
  const nextRetryMs = useInstanceStore((s) => s.instances[instanceId]?.connection.nextRetryMs ?? null)
  const pendingCount = useInstanceStore(
    (s) => Object.keys(s.instances[instanceId]?.connection.pendingRequests ?? {}).length,
  )
  const ocppVersion = useInstanceStore((s) => s.instances[instanceId]?.config.ocppVersion ?? '2.0.1')
  const evses = useInstanceStore((s) => s.instances[instanceId]?.evses ?? {})

  const evseArray = Object.values(evses)
  const chargingCount = evseArray.filter((e) => e.status === 'Charging').length
  const totalPower = evseArray.reduce((sum, e) => sum + e.metrics.powerKw, 0)

  const uptime = connectedAt ? Date.now() - connectedAt : 0

  return (
    <footer className="flex items-center gap-4 border-t border-border bg-surface px-6 py-2 text-[10px] text-text-muted">
      {/* Connection status */}
      <div className="flex items-center gap-1.5">
        <div
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            status === 'connected' ? 'bg-success' :
            status === 'reconnecting' ? 'bg-warning animate-pulse' :
            status === 'error' ? 'bg-error' : 'bg-text-dim'
          )}
        />
        <span className="uppercase">{status}</span>
      </div>

      {/* Reconnect info */}
      {status === 'reconnecting' && (
        <span className="text-warning">
          attempt #{reconnectAttempt} · retry in {nextRetryMs ? `${(nextRetryMs / 1000).toFixed(1)}s` : '...'}
        </span>
      )}

      {/* OCPP Version */}
      <span>OCPP {ocppVersion}</span>

      {/* Uptime */}
      {status === 'connected' && (
        <span>Uptime: {formatDuration(uptime)}</span>
      )}

      {/* Last heartbeat */}
      {lastHeartbeat && (
        <span>
          HB: {Math.round((Date.now() - lastHeartbeat) / 1000)}s ago
        </span>
      )}

      {/* Pending requests */}
      {pendingCount > 0 && (
        <span className="text-warning">Pending: {pendingCount}</span>
      )}

      <div className="flex-1" />

      {/* Charging summary */}
      {chargingCount > 0 && (
        <span className="text-info">
          {chargingCount} charging · {totalPower.toFixed(1)} kW
        </span>
      )}

      {/* EVSE count */}
      <span>{evseArray.length} EVSEs</span>
    </footer>
  )
}
