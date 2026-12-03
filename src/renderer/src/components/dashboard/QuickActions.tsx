import { useOcppConnection } from '@/hooks/useOcppConnection'
import { useInstanceStore } from '@/stores/instance-store'
import { cn } from '@/lib/cn'
import {
  Play,
  Square,
  AlertTriangle,
  Unplug,
  Zap,
  Activity,
  Send,
  Radio,
} from 'lucide-react'
import type { EvseStatus } from '@/types/evse'

interface QuickActionsProps {
  evseId: number
  connectorId: number
  status: EvseStatus
  hasTransaction: boolean
  instanceId: string
}

export function QuickActions({ evseId, connectorId, status, hasTransaction, instanceId }: QuickActionsProps) {
  const isConnected = useInstanceStore(
    (s) => s.instances[instanceId]?.connection.status === 'connected',
  )
  const {
    sendBootNotification,
    sendHeartbeat,
    sendStatusNotification,
    startCharging,
    stopCharging,
    handleEvDisconnect,
    sendMeterValues,
  } = useOcppConnection(instanceId)

  const actions = [
    {
      icon: Zap,
      label: 'Boot',
      onClick: sendBootNotification,
      disabled: !isConnected,
      show: true,
    },
    {
      icon: Radio,
      label: 'Heartbeat',
      onClick: sendHeartbeat,
      disabled: !isConnected,
      show: true,
    },
    {
      icon: Send,
      label: 'Status',
      onClick: () => sendStatusNotification(evseId, connectorId, status),
      disabled: !isConnected,
      show: true,
    },
    {
      icon: Play,
      label: 'Start',
      onClick: () => startCharging(evseId, connectorId),
      disabled: !isConnected || hasTransaction,
      show: !hasTransaction,
      accent: 'text-success',
    },
    {
      icon: Square,
      label: 'Stop',
      onClick: () => stopCharging(evseId),
      disabled: !isConnected || !hasTransaction,
      show: hasTransaction,
      accent: 'text-error',
    },
    {
      icon: Unplug,
      label: 'Unplug',
      onClick: () => handleEvDisconnect(evseId),
      disabled: !isConnected || !hasTransaction,
      show: hasTransaction,
      accent: 'text-warning',
    },
    {
      icon: Activity,
      label: 'Meters',
      onClick: () => sendMeterValues(evseId, connectorId),
      disabled: !isConnected,
      show: true,
    },
    {
      icon: AlertTriangle,
      label: 'Fault',
      onClick: () => {
        if (status === 'Faulted') {
          useInstanceStore.getState().clearEvseFault(instanceId, evseId)
          sendStatusNotification(evseId, connectorId, 'Available')
        } else {
          useInstanceStore.getState().setEvseFault(instanceId, evseId, 'InternalError')
          sendStatusNotification(evseId, connectorId, 'Faulted')
        }
      },
      disabled: !isConnected,
      show: true,
      accent: status === 'Faulted' ? 'text-success' : 'text-warning',
    },
  ]

  return (
    <div className="flex flex-wrap gap-1">
      {actions
        .filter((a) => a.show)
        .map((action) => (
          <button
            key={action.label}
            onClick={action.onClick}
            disabled={action.disabled}
            title={action.label}
            className={cn(
              'flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium transition-colors',
              'bg-surface-hover hover:bg-surface-active disabled:opacity-30 disabled:cursor-not-allowed',
              action.accent ?? 'text-text-muted hover:text-text'
            )}
          >
            <action.icon className="h-3 w-3" />
            {action.label}
          </button>
        ))}
    </div>
  )
}
