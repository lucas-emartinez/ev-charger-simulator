import { useCallback, useMemo } from 'react'
import {
  Wifi,
  WifiOff,
  Clock,
  AlertTriangle,
  Unplug,
  Gauge,
  Zap,
  Satellite,
  Smartphone,
  SignalLow,
  RotateCcw,
} from 'lucide-react'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useInstanceStore, type NetworkSettings } from '@/stores/instance-store'

// ---------------------------------------------------------------------------
// Network condition presets
// ---------------------------------------------------------------------------

const PRESETS: Record<string, { label: string; icon: typeof Wifi; settings: Omit<NetworkSettings, 'autoDisconnectEnabled'> }> = {
  perfect: {
    label: 'Perfect',
    icon: Wifi,
    settings: { latencyMs: 0, packetLossPct: 0, autoDisconnectMs: 0, bandwidthMsgPerSec: 100 },
  },
  mobile3g: {
    label: '3G Mobile',
    icon: Smartphone,
    settings: { latencyMs: 300, packetLossPct: 5, autoDisconnectMs: 0, bandwidthMsgPerSec: 10 },
  },
  flakyWifi: {
    label: 'Flaky WiFi',
    icon: SignalLow,
    settings: { latencyMs: 100, packetLossPct: 15, autoDisconnectMs: 30000, bandwidthMsgPerSec: 25 },
  },
  satellite: {
    label: 'Satellite',
    icon: Satellite,
    settings: { latencyMs: 600, packetLossPct: 2, autoDisconnectMs: 0, bandwidthMsgPerSec: 5 },
  },
}

// ---------------------------------------------------------------------------
// Connection quality helpers
// ---------------------------------------------------------------------------

type Quality = 'good' | 'degraded' | 'poor'

const DEFAULT_SETTINGS_FALLBACK: NetworkSettings = {
  latencyMs: 0,
  packetLossPct: 0,
  autoDisconnectMs: 0,
  bandwidthMsgPerSec: 100,
  autoDisconnectEnabled: false,
}

const DEFAULT_STATS_FALLBACK = {
  droppedPackets: 0,
  totalPackets: 0,
  connectionDrops: 0,
  avgLatencyMs: 0,
}

function getConnectionQuality(settings: NetworkSettings): Quality {
  const { latencyMs, packetLossPct, autoDisconnectEnabled } = settings
  if (packetLossPct >= 10 || latencyMs >= 500 || (autoDisconnectEnabled && settings.autoDisconnectMs > 0 && settings.autoDisconnectMs <= 15000)) {
    return 'poor'
  }
  if (packetLossPct >= 3 || latencyMs >= 150 || (autoDisconnectEnabled && settings.autoDisconnectMs > 0)) {
    return 'degraded'
  }
  return 'good'
}

const QUALITY_CONFIG: Record<Quality, { label: string; color: string; bg: string; ring: string }> = {
  good: { label: 'Excellent', color: 'text-emerald-400', bg: 'bg-emerald-400', ring: 'ring-emerald-400/20' },
  degraded: { label: 'Degraded', color: 'text-amber-400', bg: 'bg-amber-400', ring: 'ring-amber-400/20' },
  poor: { label: 'Poor', color: 'text-red-400', bg: 'bg-red-400', ring: 'ring-red-400/20' },
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function NetworkPanel({ instanceId }: { instanceId: string }) {
  const settings = useInstanceStore(
    (s) => s.instances[instanceId]?.network.settings ?? DEFAULT_SETTINGS_FALLBACK,
  )
  const stats = useInstanceStore(
    (s) => s.instances[instanceId]?.network.stats ?? DEFAULT_STATS_FALLBACK,
  )

  const updateSettings = useCallback(
    (partial: Partial<NetworkSettings>) => {
      useInstanceStore.getState().updateNetworkSettings(instanceId, partial)
    },
    [instanceId],
  )

  const quality = useMemo(() => getConnectionQuality(settings), [settings])
  const qualityInfo = QUALITY_CONFIG[quality]

  const applyPreset = useCallback((presetKey: string) => {
    const preset = PRESETS[presetKey]
    if (!preset) return
    updateSettings({
      ...preset.settings,
      autoDisconnectEnabled: preset.settings.autoDisconnectMs > 0,
    })
  }, [updateSettings])

  const resetStats = useCallback(() => {
    useInstanceStore.getState().resetNetworkStats(instanceId)
  }, [instanceId])

  const resetAll = useCallback(() => {
    useInstanceStore.getState().resetNetworkSettings(instanceId)
    useInstanceStore.getState().resetNetworkStats(instanceId)
  }, [instanceId])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-text">Network Simulation</h2>
          <p className="text-xs text-text-muted mt-0.5">
            Simulate degraded network conditions to test charger resilience.
          </p>
        </div>
        <button
          onClick={resetAll}
          className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text transition-colors"
        >
          <RotateCcw className="h-3 w-3" />
          Reset All
        </button>
      </div>

      <div className="max-w-4xl space-y-6">
        {/* Connection Quality Indicator */}
        <div className="rounded-lg border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ring-4 ${qualityInfo.ring} bg-surface-active`}>
                {quality === 'poor' ? (
                  <WifiOff className={`h-5 w-5 ${qualityInfo.color}`} />
                ) : (
                  <Wifi className={`h-5 w-5 ${qualityInfo.color}`} />
                )}
              </div>
              <div>
                <div className={`text-sm font-semibold ${qualityInfo.color}`}>{qualityInfo.label}</div>
                <div className="text-[10px] text-text-muted">Connection Quality</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className={`h-2.5 w-2.5 rounded-full ${qualityInfo.bg} animate-pulse`} />
              <span className="text-xs text-text-muted">
                {settings.latencyMs}ms / {settings.packetLossPct}% loss
              </span>
            </div>
          </div>
        </div>

        {/* Presets */}
        <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
          <label className="text-[10px] uppercase text-text-muted">Quick Presets</label>
          <div className="grid grid-cols-4 gap-2">
            {Object.entries(PRESETS).map(([key, preset]) => {
              const isActive =
                settings.latencyMs === preset.settings.latencyMs &&
                settings.packetLossPct === preset.settings.packetLossPct &&
                settings.bandwidthMsgPerSec === preset.settings.bandwidthMsgPerSec
              return (
                <button
                  key={key}
                  onClick={() => applyPreset(key)}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 text-xs transition-colors ${
                    isActive
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-text-muted hover:border-primary/50 hover:text-text'
                  }`}
                >
                  <preset.icon className="h-4 w-4" />
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Controls Grid */}
        <div className="grid grid-cols-2 gap-4">
          {/* Latency Control */}
          <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-active text-text-muted">
                <Clock className="h-3.5 w-3.5" />
              </div>
              <div className="flex-1">
                <div className="text-xs font-medium text-text">Latency</div>
                <div className="text-[10px] text-text-muted">Delay per message</div>
              </div>
              <input
                type="number"
                min={0}
                max={5000}
                value={settings.latencyMs}
                onChange={(e) => updateSettings({ latencyMs: Math.max(0, Math.min(5000, Number(e.target.value) || 0)) })}
                className="h-8 w-20 rounded border border-border bg-background px-2.5 text-xs text-text text-right focus:border-primary focus:outline-none"
              />
              <span className="text-[10px] text-text-dim w-5">ms</span>
            </div>
            <Slider
              value={[settings.latencyMs]}
              onValueChange={([v]) => updateSettings({ latencyMs: v })}
              min={0}
              max={5000}
              step={10}
            />
          </div>

          {/* Packet Loss Control */}
          <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-active text-text-muted">
                <AlertTriangle className="h-3.5 w-3.5" />
              </div>
              <div className="flex-1">
                <div className="text-xs font-medium text-text">Packet Loss</div>
                <div className="text-[10px] text-text-muted">Random drop chance</div>
              </div>
              <input
                type="number"
                min={0}
                max={100}
                value={settings.packetLossPct}
                onChange={(e) => updateSettings({ packetLossPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                className="h-8 w-16 rounded border border-border bg-background px-2.5 text-xs text-text text-right focus:border-primary focus:outline-none"
              />
              <span className="text-[10px] text-text-dim w-5">%</span>
            </div>
            <Slider
              value={[settings.packetLossPct]}
              onValueChange={([v]) => updateSettings({ packetLossPct: v })}
              min={0}
              max={100}
              step={1}
            />
          </div>

          {/* Auto-Disconnect Control */}
          <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-active text-text-muted">
                <Unplug className="h-3.5 w-3.5" />
              </div>
              <div className="flex-1">
                <div className="text-xs font-medium text-text">Auto-Disconnect</div>
                <div className="text-[10px] text-text-muted">Simulate connection drops</div>
              </div>
              <Switch
                checked={settings.autoDisconnectEnabled}
                onCheckedChange={(checked) => updateSettings({ autoDisconnectEnabled: checked })}
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1000}
                max={300000}
                step={1000}
                disabled={!settings.autoDisconnectEnabled}
                value={settings.autoDisconnectMs}
                onChange={(e) => updateSettings({ autoDisconnectMs: Math.max(0, Number(e.target.value) || 0) })}
                className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none disabled:opacity-40"
              />
              <span className="text-[10px] text-text-dim shrink-0">ms timeout</span>
            </div>
          </div>

          {/* Bandwidth Throttle */}
          <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-active text-text-muted">
                <Gauge className="h-3.5 w-3.5" />
              </div>
              <div className="flex-1">
                <div className="text-xs font-medium text-text">Bandwidth Throttle</div>
                <div className="text-[10px] text-text-muted">Max message throughput</div>
              </div>
              <input
                type="number"
                min={1}
                max={100}
                value={settings.bandwidthMsgPerSec}
                onChange={(e) => updateSettings({ bandwidthMsgPerSec: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })}
                className="h-8 w-16 rounded border border-border bg-background px-2.5 text-xs text-text text-right focus:border-primary focus:outline-none"
              />
              <span className="text-[10px] text-text-dim w-10">msg/s</span>
            </div>
            <Slider
              value={[settings.bandwidthMsgPerSec]}
              onValueChange={([v]) => updateSettings({ bandwidthMsgPerSec: v })}
              min={1}
              max={100}
              step={1}
            />
          </div>
        </div>

        {/* Simulated Stats */}
        <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-text-muted" />
              <span className="text-xs font-medium text-text">Simulation Stats</span>
            </div>
            <button
              onClick={resetStats}
              className="rounded bg-surface-hover px-2 py-1 text-[10px] text-text-muted hover:bg-surface-active hover:text-text transition-colors"
            >
              Clear
            </button>
          </div>
          <div className="grid grid-cols-4 gap-3">
            {[
              {
                label: 'Dropped Packets',
                value: stats.droppedPackets,
                color: stats.droppedPackets > 0 ? 'text-red-400' : 'text-text',
              },
              {
                label: 'Total Packets',
                value: stats.totalPackets,
                color: 'text-text',
              },
              {
                label: 'Conn. Drops',
                value: stats.connectionDrops,
                color: stats.connectionDrops > 0 ? 'text-amber-400' : 'text-text',
              },
              {
                label: 'Avg Latency',
                value: `${stats.avgLatencyMs}ms`,
                color: 'text-text',
              },
            ].map((stat) => (
              <div key={stat.label} className="rounded-md bg-background px-3 py-2 text-center">
                <div className={`text-sm font-semibold tabular-nums ${stat.color}`}>{stat.value}</div>
                <div className="text-[10px] text-text-muted">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
