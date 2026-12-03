import { cn } from '@/lib/cn'
import type { EvseStatus } from '@/types/evse'
import { STATUS_COLORS, STATUS_LABELS } from '@/lib/constants'

interface StatusBadgeProps {
  status: EvseStatus
  className?: string
  size?: 'sm' | 'default'
}

export function StatusBadge({ status, className, size = 'default' }: StatusBadgeProps) {
  const colorMap: Record<EvseStatus, string> = {
    Available: 'bg-status-available/15 text-status-available border-status-available/30',
    Preparing: 'bg-status-preparing/15 text-status-preparing border-status-preparing/30',
    Charging: 'bg-status-charging/15 text-status-charging border-status-charging/30',
    SuspendedEVSE: 'bg-status-suspended/15 text-status-suspended border-status-suspended/30',
    SuspendedEV: 'bg-status-suspended/15 text-status-suspended border-status-suspended/30',
    Finishing: 'bg-status-finishing/15 text-status-finishing border-status-finishing/30',
    Reserved: 'bg-status-reserved/15 text-status-reserved border-status-reserved/30',
    Unavailable: 'bg-status-unavailable/15 text-status-unavailable border-status-unavailable/30',
    Faulted: 'bg-status-faulted/15 text-status-faulted border-status-faulted/30',
    Occupied: 'bg-status-occupied/15 text-status-occupied border-status-occupied/30',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        colorMap[status],
        className
      )}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: STATUS_COLORS[status] }}
      />
      {STATUS_LABELS[status]}
    </span>
  )
}
