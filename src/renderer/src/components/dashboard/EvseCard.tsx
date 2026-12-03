import { useState, useRef, useCallback, useEffect } from 'react'
import { useInstanceStore } from '@/stores/instance-store'
import { useOcppConnection } from '@/hooks/useOcppConnection'
import { StatusBadge } from './StatusBadge'
import { SocBar } from './SocBar'
import { SessionTimer } from './SessionTimer'
import { TemperatureGauge } from './TemperatureGauge'
import { PowerChart } from './PowerChart'
import { QuickActions } from './QuickActions'
import { EvPresetSelector } from './EvPresetSelector'
import { formatPower, formatEnergy } from '@/lib/formatters'
import { CONNECTOR_LABELS } from '@/lib/constants'
import { cn } from '@/lib/cn'
import { Zap, Battery, Gauge, Cable, CalendarClock } from 'lucide-react'
import type { EvseState } from '@/types/evse'
import type { EvProfile } from '@/simulation/ev-profiles'

interface EvseCardProps {
  evseId: number
  instanceId: string
}

export function EvseCard({ evseId, instanceId }: EvseCardProps) {
  const evse = useInstanceStore((s) => s.instances[instanceId]?.evses[evseId])
  const evseConfig = useInstanceStore((s) =>
    s.instances[instanceId]?.config.evses.find((e) => e.id === evseId),
  )
  const { evseActors } = useOcppConnection(instanceId)
  const [powerHistory, setPowerHistory] = useState<{ time: number; power: number }[]>([])
  const lastPushRef = useRef(0)

  // Read reservation info from XState snapshot when Reserved
  const [reservationInfo, setReservationInfo] = useState<{
    reservationId: number | null
    idTag: string | null
  } | null>(null)

  useEffect(() => {
    if (evse?.status !== 'Reserved') {
      setReservationInfo(null)
      return
    }
    // Poll snapshot — XState actors don't have a subscribe-from-outside API here
    const read = () => {
      const snapshot = evseActors.getSnapshot(evseId)
      if (snapshot) {
        const ctx = snapshot.context as { reservationId: number | null; idTag: string | null }
        setReservationInfo({ reservationId: ctx.reservationId, idTag: ctx.idTag })
      }
    }
    read()
    const iv = setInterval(read, 2000)
    return () => clearInterval(iv)
  }, [evse?.status, evseId, evseActors])

  // Push power reading to history (throttled to 1s)
  const pushPower = useCallback((power: number) => {
    const now = Date.now()
    if (now - lastPushRef.current < 1000) return
    lastPushRef.current = now
    setPowerHistory((prev) => {
      const next = [...prev, { time: now, power }]
      return next.length > 120 ? next.slice(-120) : next
    })
  }, [])

  // Push current power on render if charging
  if (evse?.status === 'Charging' && evse.metrics.powerKw > 0) {
    pushPower(evse.metrics.powerKw)
  }

  if (!evse || !evseConfig) return null

  const connector = evseConfig.connectors[0]
  const connectorLabel = connector ? CONNECTOR_LABELS[connector.type] ?? connector.type : 'Unknown'
  const maxPower = connector?.maxPowerKw ?? 0
  const isCharging = evse.status === 'Charging'

  return (
    <div
      className={cn(
        'flex flex-col rounded-xl border bg-surface transition-all',
        isCharging ? 'border-primary/40 shadow-[0_0_20px_rgba(99,102,241,0.1)]' : 'border-border',
        evse.status === 'Faulted' && 'border-error/40 shadow-[0_0_20px_rgba(239,68,68,0.1)]'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <div className={cn(
            'flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold',
            isCharging ? 'bg-primary/15 text-primary' : 'bg-surface-active text-text-muted'
          )}>
            {evseId}
          </div>
          <div>
            <div className="text-sm font-medium text-text">EVSE {evseId}</div>
            <div className="flex items-center gap-1.5 text-[10px] text-text-muted">
              <Cable className="h-3 w-3" />
              {connectorLabel} · {maxPower} kW
            </div>
          </div>
        </div>
        <StatusBadge status={evse.status} />
      </div>

      {/* Power Chart (only when charging or has history) */}
      {powerHistory.length > 1 && (
        <PowerChart
          powerHistory={powerHistory}
          maxPowerKw={maxPower}
          className="h-20 border-b border-border"
        />
      )}

      {/* Metrics Grid */}
      <div className="grid grid-cols-3 gap-3 px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 text-[10px] text-text-muted">
            <Zap className="h-3 w-3" />
            Power
          </div>
          <div className={cn('text-sm font-semibold', isCharging ? 'text-primary' : 'text-text')}>
            {formatPower(evse.metrics.powerKw)}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 text-[10px] text-text-muted">
            <Battery className="h-3 w-3" />
            Energy
          </div>
          <div className="text-sm font-semibold text-text">
            {formatEnergy(evse.metrics.energyWh)}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 text-[10px] text-text-muted">
            <Gauge className="h-3 w-3" />
            Voltage
          </div>
          <div className="text-sm font-semibold text-text">
            {evse.metrics.voltage.toFixed(0)} V
          </div>
        </div>
      </div>

      {/* SOC Bar */}
      <div className="px-4 pb-2">
        <SocBar soc={evse.metrics.soc} />
      </div>

      {/* Session info + Temperature */}
      <div className="flex items-center justify-between px-4 pb-3">
        <SessionTimer startTime={evse.transaction?.startTime ? new Date(evse.transaction.startTime).getTime() : null} />
        <TemperatureGauge temperature={evse.metrics.temperature} />
      </div>

      {/* Reservation info */}
      {evse.status === 'Reserved' && reservationInfo && (
        <div className="border-t border-border px-4 py-2 flex items-center gap-2 text-[10px] text-status-reserved">
          <CalendarClock className="h-3 w-3" />
          <span>Reservation #{reservationInfo.reservationId}</span>
          <span className="mx-1">·</span>
          <span className="font-mono">{reservationInfo.idTag ?? '—'}</span>
        </div>
      )}

      {/* Transaction info */}
      {evse.transaction && (
        <div className="border-t border-border px-4 py-2 text-[10px] text-text-muted">
          <span>TX: {evse.transaction.transactionId}</span>
          <span className="mx-2">·</span>
          <span>ID: {evse.transaction.idTag}</span>
          <span className="mx-2">·</span>
          <span>Seq: {evse.transaction.seqNo}</span>
        </div>
      )}

      {/* EV Profile Selector + Initial SoC */}
      {!isCharging && (
        <div className="border-t border-border px-3 py-2 space-y-2">
          <EvPresetSelector
            selectedProfile={evse.evProfile}
            onSelect={(profile: EvProfile | undefined) => {
              useInstanceStore.getState().setEvProfile(instanceId, evseId, profile?.name)
            }}
          />
          <div className="flex items-center gap-2">
            <label className="text-[10px] text-text-muted whitespace-nowrap w-16">SoC {evse.initialSoc ?? '—'}%</label>
            <input
              type="range"
              min={5}
              max={95}
              step={5}
              value={evse.initialSoc ?? 20}
              onChange={(e) => {
                useInstanceStore.getState().setInitialSoc(instanceId, evseId, Number(e.target.value))
              }}
              className="flex-1 h-1.5 accent-primary cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="border-t border-border px-3 py-2">
        <QuickActions
          evseId={evseId}
          connectorId={connector?.id ?? 1}
          status={evse.status}
          hasTransaction={!!evse.transaction}
          instanceId={instanceId}
        />
      </div>
    </div>
  )
}
