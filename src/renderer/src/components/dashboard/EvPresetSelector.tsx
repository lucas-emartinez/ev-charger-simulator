import { useState, useRef, useEffect } from 'react'
import { Car, ChevronDown, Zap, Battery } from 'lucide-react'
import { EV_PROFILES, type EvProfile } from '@/simulation/ev-profiles'
import { cn } from '@/lib/cn'

interface EvPresetSelectorProps {
  /** Currently selected profile name (undefined = Custom) */
  selectedProfile?: string
  /** Callback when a preset is selected or cleared */
  onSelect: (profile: EvProfile | undefined) => void
}

export function EvPresetSelector({ selectedProfile, onSelect }: EvPresetSelectorProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const selected = EV_PROFILES.find((p) => p.name === selectedProfile)
  const label = selected?.name ?? 'Custom'

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full items-center gap-1.5 rounded border border-border bg-surface px-2 py-1.5 text-xs text-text transition-colors',
          'hover:bg-surface-hover focus:border-primary focus:outline-none',
          open && 'border-primary'
        )}
      >
        <Car className="h-3.5 w-3.5 text-text-muted shrink-0" />
        <span className="flex-1 truncate text-left">{label}</span>
        {selected && (
          <span className="text-[10px] text-text-muted shrink-0">{selected.batteryCapacityKwh} kWh</span>
        )}
        <ChevronDown className={cn('h-3 w-3 text-text-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
          {/* Custom / clear option */}
          <button
            type="button"
            onClick={() => { onSelect(undefined); setOpen(false) }}
            className={cn(
              'flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-surface-hover',
              !selected && 'bg-surface-active text-primary font-medium'
            )}
          >
            <Car className="h-3.5 w-3.5 text-text-muted" />
            <span className="flex-1">Custom (default)</span>
          </button>

          <div className="border-t border-border" />

          {EV_PROFILES.map((profile) => (
            <button
              key={profile.name}
              type="button"
              onClick={() => { onSelect(profile); setOpen(false) }}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-surface-hover',
                selectedProfile === profile.name && 'bg-surface-active text-primary font-medium'
              )}
            >
              <Car className="h-3.5 w-3.5 text-text-muted shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="truncate">{profile.name}</div>
                <div className="flex items-center gap-2 text-[10px] text-text-muted">
                  <span className="flex items-center gap-0.5">
                    <Battery className="h-2.5 w-2.5" />
                    {profile.batteryCapacityKwh} kWh
                  </span>
                  <span className="flex items-center gap-0.5">
                    <Zap className="h-2.5 w-2.5" />
                    {profile.maxChargePowerKw} kW
                  </span>
                  <span>{profile.nominalVoltage}V</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
