import { cn } from '@/lib/cn'

interface SocBarProps {
  soc: number
  className?: string
}

export function SocBar({ soc, className }: SocBarProps) {
  const clampedSoc = Math.max(0, Math.min(100, soc))

  const getColor = () => {
    if (clampedSoc >= 80) return 'bg-success'
    if (clampedSoc >= 40) return 'bg-info'
    if (clampedSoc >= 20) return 'bg-warning'
    return 'bg-error'
  }

  return (
    <div className={cn('space-y-1', className)}>
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-text-muted">SoC</span>
        <span className="font-medium text-text">{clampedSoc.toFixed(0)}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-active">
        <div
          className={cn('h-full rounded-full transition-all duration-500', getColor())}
          style={{ width: `${clampedSoc}%` }}
        />
      </div>
    </div>
  )
}
