import { useInstanceStore } from '@/stores/instance-store'
import { useOcppConnection } from '@/hooks/useOcppConnection'
import { EvseCard } from './EvseCard'
import { MetricsSummary } from './MetricsSummary'
import { Zap, Radio, Send, RotateCw } from 'lucide-react'

export function EvseDashboard({ instanceId }: { instanceId: string }) {
  const evses = useInstanceStore((s) => s.instances[instanceId]?.evses ?? {})
  const isConnected = useInstanceStore(
    (s) => s.instances[instanceId]?.connection.status === 'connected',
  )
  const {
    sendBootNotification,
    sendHeartbeat,
    sendAllStatusNotifications,
    toggleAutoMetrics,
    isAutoMetricsActive,
  } = useOcppConnection(instanceId)

  const evseIds = Object.keys(evses).map(Number).sort()

  return (
    <div className="space-y-6">
      {/* Station-level actions */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-text">EVSE Dashboard</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={sendBootNotification}
            disabled={!isConnected}
            className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text disabled:opacity-30 transition-colors"
          >
            <Zap className="h-3.5 w-3.5" />
            Boot
          </button>
          <button
            onClick={sendHeartbeat}
            disabled={!isConnected}
            className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text disabled:opacity-30 transition-colors"
          >
            <Radio className="h-3.5 w-3.5" />
            Heartbeat
          </button>
          <button
            onClick={sendAllStatusNotifications}
            disabled={!isConnected}
            className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text disabled:opacity-30 transition-colors"
          >
            <Send className="h-3.5 w-3.5" />
            Status All
          </button>
          <button
            onClick={toggleAutoMetrics}
            disabled={!isConnected}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs transition-colors disabled:opacity-30 ${
              isAutoMetricsActive
                ? 'bg-primary/15 text-primary'
                : 'bg-surface-hover text-text-muted hover:bg-surface-active hover:text-text'
            }`}
          >
            <RotateCw className={`h-3.5 w-3.5 ${isAutoMetricsActive ? 'animate-spin' : ''}`} />
            Auto Metrics
          </button>
        </div>
      </div>

      {/* Station-level summary */}
      <MetricsSummary instanceId={instanceId} />

      {/* EVSE Grid */}
      {evseIds.length === 0 ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-border border-dashed bg-surface text-sm text-text-muted">
          No EVSEs configured. Go to Charger Config to add EVSEs.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {evseIds.map((evseId) => (
            <EvseCard key={evseId} evseId={evseId} instanceId={instanceId} />
          ))}
        </div>
      )}
    </div>
  )
}
