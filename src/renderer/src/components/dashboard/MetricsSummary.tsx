import { useInstanceStore } from '@/stores/instance-store'
import { formatPower, formatEnergy } from '@/lib/formatters'
import { Zap, Battery, Activity, Thermometer } from 'lucide-react'

export function MetricsSummary({ instanceId }: { instanceId: string }) {
  const evses = useInstanceStore((s) => s.instances[instanceId]?.evses ?? {})
  const evseArray = Object.values(evses)

  const totalPower = evseArray.reduce((sum, e) => sum + e.metrics.powerKw, 0)
  const totalEnergy = evseArray.reduce((sum, e) => sum + e.metrics.energyWh, 0)
  const activeCount = evseArray.filter((e) => e.status === 'Charging').length
  const maxTemp = evseArray.reduce((max, e) => Math.max(max, e.metrics.temperature), 0)

  const stats = [
    { icon: Zap, label: 'Total Power', value: formatPower(totalPower), color: 'text-primary' },
    { icon: Battery, label: 'Total Energy', value: formatEnergy(totalEnergy), color: 'text-info' },
    { icon: Activity, label: 'Active Sessions', value: `${activeCount}`, color: 'text-success' },
    { icon: Thermometer, label: 'Max Temp', value: `${maxTemp.toFixed(0)}°C`, color: maxTemp > 45 ? 'text-warning' : 'text-text-muted' },
  ]

  return (
    <div className="grid grid-cols-4 gap-3">
      {stats.map((stat) => (
        <div key={stat.label} className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3">
          <stat.icon className={`h-5 w-5 shrink-0 ${stat.color}`} />
          <div>
            <div className="text-xs text-text-muted">{stat.label}</div>
            <div className="text-sm font-semibold text-text">{stat.value}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
