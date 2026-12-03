import { cn } from '@/lib/cn'
import { Thermometer } from 'lucide-react'

interface TemperatureGaugeProps {
  temperature: number
  className?: string
}

export function TemperatureGauge({ temperature, className }: TemperatureGaugeProps) {
  const getColor = () => {
    if (temperature >= 60) return 'text-error'
    if (temperature >= 45) return 'text-warning'
    return 'text-text-muted'
  }

  return (
    <div className={cn('flex items-center gap-1 text-[10px]', getColor(), className)}>
      <Thermometer className="h-3 w-3" />
      <span className="font-mono">{temperature.toFixed(0)}°C</span>
    </div>
  )
}
