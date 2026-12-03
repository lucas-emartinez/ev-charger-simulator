import { useState, useRef, useEffect } from 'react'
import { Cpu, ChevronDown, Zap, Plug } from 'lucide-react'
import {
  CHARGER_PRESETS,
  CATEGORY_LABELS,
  type ChargerPreset,
} from '@/simulation/charger-presets'
import { cn } from '@/lib/cn'

interface ChargerPresetSelectorProps {
  /** Currently selected preset name (undefined = Custom) */
  selectedPreset?: string
  /** Callback when a preset is selected or cleared */
  onSelect: (preset: ChargerPreset | undefined) => void
}

export function ChargerPresetSelector({
  selectedPreset,
  onSelect,
}: ChargerPresetSelectorProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const selected = CHARGER_PRESETS.find((p) => p.name === selectedPreset)

  // Group presets by category
  const grouped = Object.entries(CATEGORY_LABELS).map(([cat, label]) => ({
    category: cat as ChargerPreset['category'],
    label,
    presets: CHARGER_PRESETS.filter(
      (p) => p.category === (cat as ChargerPreset['category']),
    ),
  }))

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full items-center gap-1.5 rounded border border-border bg-surface px-2 py-1.5 text-xs text-text transition-colors',
          'hover:bg-surface-hover focus:border-primary focus:outline-none',
          open && 'border-primary',
        )}
      >
        <Cpu className="h-3.5 w-3.5 text-text-muted shrink-0" />
        <span className="flex-1 truncate text-left">
          {selected ? selected.name : 'Custom (Simulator)'}
        </span>
        {selected && (
          <span className="text-[10px] text-text-muted shrink-0">
            {selected.totalPowerKw} kW
          </span>
        )}
        <ChevronDown
          className={cn(
            'h-3 w-3 text-text-muted transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
          {/* Custom / clear option */}
          <button
            type="button"
            onClick={() => {
              onSelect(undefined)
              setOpen(false)
            }}
            className={cn(
              'flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-surface-hover',
              !selected && 'bg-surface-active text-primary font-medium',
            )}
          >
            <Cpu className="h-3.5 w-3.5 text-text-muted" />
            <span className="flex-1">Custom (Simulator)</span>
          </button>

          {grouped.map(({ category, label, presets }) => (
            <div key={category}>
              <div className="sticky top-0 bg-background px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted border-t border-border">
                {label}
              </div>
              {presets.map((preset) => {
                const evseCount = preset.evses.length
                const connCount = preset.evses.reduce(
                  (sum, e) => sum + e.connectors.length,
                  0,
                )
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      onSelect(preset)
                      setOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-surface-hover',
                      selectedPreset === preset.name &&
                        'bg-surface-active text-primary font-medium',
                    )}
                  >
                    <Cpu className="h-3.5 w-3.5 text-text-muted shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="truncate">
                        {preset.vendor}{' '}
                        <span className="text-text-muted font-normal">
                          {preset.model}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-text-muted">
                        <span className="flex items-center gap-0.5">
                          <Zap className="h-2.5 w-2.5" />
                          {preset.totalPowerKw} kW
                        </span>
                        <span className="flex items-center gap-0.5">
                          <Plug className="h-2.5 w-2.5" />
                          {evseCount} EVSE · {connCount} conn
                        </span>
                        <span className="uppercase text-[9px]">
                          {preset.chargerType}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
