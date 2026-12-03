// Configuration Panel -- OCPP 1.6 key-value + OCPP 2.x Device Model browser
// Now backed by useDeviceConfigStore so protocol handlers read the same values.

import { useState, useMemo, useCallback, type ReactNode } from 'react'
import { useInstanceStore } from '@/stores/instance-store'
import { useDeviceConfigStore } from '@/stores/device-config-store'
import { Search, Plus, Trash2, ChevronRight, ChevronDown, Check, RotateCcw } from 'lucide-react'

// -- UI-only local types (changed / custom tracking) -----------------------

interface LocalConfigEntry {
  key: string
  changed: boolean
  custom: boolean
}

interface LocalDeviceVarEntry {
  component: string
  variable: string
  changed: boolean
}

// -- Shared UI helpers ------------------------------------------------------

const inputCls = 'h-7 w-full rounded border border-border bg-background px-2 text-xs text-text focus:border-primary focus:outline-none'
const searchCls = 'h-8 w-full rounded border border-border bg-background pl-8 pr-2.5 text-xs text-text placeholder:text-text-muted focus:border-primary focus:outline-none'

function ActionBar({ title, subtitle, pending, onReset, onApply, children }: {
  title: string; subtitle: string; pending: number
  onReset: () => void; onApply: () => void; children?: ReactNode
}) {
  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-text">{title}</h2>
          <p className="text-xs text-text-muted">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {pending > 0 && (
            <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-medium text-primary">
              {pending} pending
            </span>
          )}
          <button onClick={onReset} className="rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active transition-colors">
            <RotateCcw className="inline-block h-3 w-3 mr-1" />Reset
          </button>
          <button onClick={onApply} disabled={pending === 0} className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-hover disabled:opacity-40 transition-colors">
            <Check className="inline-block h-3 w-3 mr-1" />Apply All
          </button>
        </div>
      </div>
      {children}
    </>
  )
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
      <input type="text" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={searchCls} />
    </div>
  )
}

// -- OCPP 1.6 Configuration Table -------------------------------------------

function Config16Panel() {
  // Read config keys from shared store
  const configKeys = useDeviceConfigStore((s) => s.configKeys)
  const store = useDeviceConfigStore

  // Local UI-only state: tracks which keys have been changed / are custom
  const [localMeta, setLocalMeta] = useState<LocalConfigEntry[]>(() =>
    configKeys.map((k) => ({ key: k.key, changed: false, custom: false })),
  )
  const [search, setSearch] = useState('')
  const [newKey, setNewKey] = useState('')

  // Merge store data with local metadata for display
  const entries = useMemo(() => {
    return configKeys.map((k) => {
      const meta = localMeta.find((m) => m.key === k.key)
      return {
        ...k,
        changed: meta?.changed ?? false,
        custom: meta?.custom ?? false,
      }
    })
  }, [configKeys, localMeta])

  const filtered = useMemo(
    () => search ? entries.filter((e) => e.key.toLowerCase().includes(search.toLowerCase())) : entries,
    [entries, search],
  )
  const pendingCount = useMemo(() => localMeta.filter((e) => e.changed).length, [localMeta])

  const updateValue = useCallback((key: string, value: string) => {
    store.getState().setConfigValue(key, value)
    setLocalMeta((prev) => prev.map((e) => (e.key === key ? { ...e, changed: true } : e)))
  }, [store])

  const addKey = useCallback(() => {
    const trimmed = newKey.trim()
    if (!trimmed || configKeys.some((k) => k.key === trimmed)) return
    store.getState().addConfigKey(trimmed, '', false)
    setLocalMeta((prev) => [...prev, { key: trimmed, changed: true, custom: true }])
    setNewKey('')
  }, [newKey, configKeys, store])

  const removeKey = useCallback((key: string) => {
    store.getState().removeConfigKey(key)
    setLocalMeta((prev) => prev.filter((e) => e.key !== key))
  }, [store])

  const applyAll = useCallback(() => {
    setLocalMeta((prev) => prev.map((e) => ({ ...e, changed: false })))
  }, [])

  const resetAll = useCallback(() => {
    store.getState().resetConfigKeys()
    const defaults = store.getState().configKeys
    setLocalMeta(defaults.map((k) => ({ key: k.key, changed: false, custom: false })))
    setSearch('')
  }, [store])

  return (
    <div className="space-y-6">
      <ActionBar title="Configuration Keys" subtitle="OCPP 1.6 key-value configuration. Responds to GetConfiguration / ChangeConfiguration." pending={pendingCount} onReset={resetAll} onApply={applyAll} />
      {/* Search + Add */}
      <div className="flex items-center gap-2">
        <div className="flex-1"><SearchBox value={search} onChange={setSearch} placeholder="Search keys..." /></div>
        <input type="text" placeholder="New key name" value={newKey} onChange={(e) => setNewKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addKey()} className="h-8 w-48 rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none" />
        <button onClick={addKey} disabled={!newKey.trim()} className="flex h-8 items-center gap-1 rounded bg-surface-hover px-3 text-xs text-text-muted hover:bg-surface-active disabled:opacity-40 transition-colors">
          <Plus className="h-3 w-3" />Add
        </button>
      </div>
      {/* Table */}
      <div className="rounded-lg border border-border overflow-hidden">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_4rem_2rem] gap-2 bg-surface-active px-3 py-1.5">
          <span className="text-[10px] font-medium uppercase text-text-dim">Key</span>
          <span className="text-[10px] font-medium uppercase text-text-dim">Value</span>
          <span className="text-[10px] font-medium uppercase text-text-dim text-center">Access</span>
          <span />
        </div>
        <div className="max-h-[calc(100vh-340px)] overflow-y-auto">
          {filtered.map((entry, i) => (
            <div key={entry.key} className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_4rem_2rem] items-center gap-2 px-3 py-1.5 ${i % 2 === 0 ? 'bg-background' : 'bg-surface'}`}>
              <div className="flex items-center gap-1.5 min-w-0">
                {entry.changed && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                <span className="truncate text-xs font-medium text-text" title={entry.key}>{entry.key}</span>
              </div>
              <input type="text" value={entry.value} readOnly={entry.readonly} disabled={entry.readonly}
                onChange={(e) => updateValue(entry.key, e.target.value)} className={`${inputCls} disabled:opacity-50`} />
              <div className="flex justify-center">
                <span className={`text-[9px] rounded px-1 py-0.5 ${entry.readonly ? 'bg-surface-active text-text-dim' : 'bg-primary/10 text-primary'}`}>
                  {entry.readonly ? 'RO' : 'RW'}
                </span>
              </div>
              <div className="flex justify-center">
                {entry.custom && !entry.readonly && (
                  <button onClick={() => removeKey(entry.key)} className="text-text-dim hover:text-error transition-colors" title="Remove custom key">
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && <div className="px-3 py-6 text-center text-xs text-text-dim">No keys match &ldquo;{search}&rdquo;</div>}
        </div>
      </div>
      <p className="text-[10px] text-text-dim">{entries.length} keys total &middot; {entries.filter((e) => e.readonly).length} read-only</p>
    </div>
  )
}

// -- OCPP 2.x Device Model Tree ---------------------------------------------

// Extended local type that includes fields from the store + local changed flag
interface DeviceModelVariable {
  component: string
  variable: string
  value: string
  mutability: 'ReadOnly' | 'ReadWrite' | 'WriteOnly'
  type: 'string' | 'integer' | 'decimal' | 'boolean'
  unit?: string
  changed: boolean
}

function DeviceModelPanel({ version }: { version: string }) {
  // Read device variables from shared store
  const deviceVariables = useDeviceConfigStore((s) => s.deviceVariables)
  const store = useDeviceConfigStore

  // Local UI-only state: tracks which variables have been changed
  const [localMeta, setLocalMeta] = useState<LocalDeviceVarEntry[]>(() =>
    deviceVariables.map((v) => ({ component: v.component, variable: v.variable, changed: false })),
  )
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['ChargingStation']))

  // Merge store data with local metadata
  const variables: DeviceModelVariable[] = useMemo(() => {
    return deviceVariables.map((v) => {
      const meta = localMeta.find((m) => m.component === v.component && m.variable === v.variable)
      return { ...v, changed: meta?.changed ?? false }
    })
  }, [deviceVariables, localMeta])

  const components = useMemo(() => {
    const map = new Map<string, DeviceModelVariable[]>()
    for (const v of variables) { const list = map.get(v.component) ?? []; list.push(v); map.set(v.component, list) }
    return map
  }, [variables])

  const filteredComponents = useMemo(() => {
    if (!search) return components
    const q = search.toLowerCase()
    const result = new Map<string, DeviceModelVariable[]>()
    for (const [comp, vars] of components) {
      const m = vars.filter((v) => v.component.toLowerCase().includes(q) || v.variable.toLowerCase().includes(q) || v.value.toLowerCase().includes(q))
      if (m.length > 0) result.set(comp, m)
    }
    return result
  }, [components, search])

  const pendingCount = useMemo(() => localMeta.filter((v) => v.changed).length, [localMeta])

  const toggleComponent = useCallback((comp: string) => {
    setExpanded((prev) => { const next = new Set(prev); next.has(comp) ? next.delete(comp) : next.add(comp); return next })
  }, [])

  const updateVariable = useCallback((component: string, variable: string, value: string) => {
    store.getState().setVariable(component, variable, value)
    setLocalMeta((prev) => prev.map((v) =>
      v.component === component && v.variable === variable ? { ...v, changed: true } : v,
    ))
  }, [store])

  const applyAll = useCallback(() => {
    setLocalMeta((prev) => prev.map((v) => ({ ...v, changed: false })))
  }, [])

  const resetAll = useCallback(() => {
    store.getState().resetDeviceVariables()
    const defaults = store.getState().deviceVariables
    setLocalMeta(defaults.map((v) => ({ component: v.component, variable: v.variable, changed: false })))
    setSearch('')
    setExpanded(new Set(['ChargingStation']))
  }, [store])

  return (
    <div className="space-y-6">
      <ActionBar title={`Device Model (OCPP ${version})`} subtitle="Component/Variable model. Responds to GetVariables / SetVariables / GetBaseReport." pending={pendingCount} onReset={resetAll} onApply={applyAll} />
      <SearchBox value={search} onChange={setSearch} placeholder="Search components or variables..." />
      <div className="max-h-[calc(100vh-340px)] space-y-1 overflow-y-auto">
        {[...filteredComponents.entries()].map(([comp, vars]) => {
          const isOpen = expanded.has(comp) || search.length > 0
          const compPending = vars.filter((v) => v.changed).length
          return (
            <div key={comp} className="rounded-lg border border-border overflow-hidden">
              <button onClick={() => toggleComponent(comp)} className="flex w-full items-center gap-2 bg-surface px-3 py-2 text-left hover:bg-surface-hover transition-colors">
                {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-dim" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-dim" />}
                <span className="text-xs font-medium text-text">{comp}</span>
                <span className="text-[10px] text-text-dim">{vars.length} var{vars.length !== 1 && 's'}</span>
                {compPending > 0 && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}
              </button>
              {isOpen && (
                <div className="border-t border-border">
                  {vars.map((v, i) => <VariableRow key={`${v.component}-${v.variable}`} variable={v} even={i % 2 === 0} onUpdate={updateVariable} />)}
                </div>
              )}
            </div>
          )
        })}
        {filteredComponents.size === 0 && (
          <div className="rounded-lg border border-border border-dashed bg-surface px-3 py-8 text-center text-xs text-text-dim">
            No components or variables match &ldquo;{search}&rdquo;
          </div>
        )}
      </div>
      <p className="text-[10px] text-text-dim">{components.size} components &middot; {variables.length} variables total</p>
    </div>
  )
}

// -- Variable row -----------------------------------------------------------

function VariableRow({ variable: v, even, onUpdate }: {
  variable: DeviceModelVariable; even: boolean
  onUpdate: (component: string, variable: string, value: string) => void
}) {
  const isEditable = v.mutability === 'ReadWrite' || v.mutability === 'WriteOnly'
  const renderInput = () => {
    if (v.type === 'boolean' && isEditable) {
      return (
        <select value={v.value} onChange={(e) => onUpdate(v.component, v.variable, e.target.value)} className={inputCls}>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      )
    }
    return (
      <input type={v.type === 'integer' || v.type === 'decimal' ? 'number' : 'text'} value={v.value}
        readOnly={!isEditable} disabled={!isEditable} onChange={(e) => onUpdate(v.component, v.variable, e.target.value)}
        step={v.type === 'decimal' ? '0.01' : undefined} className={`${inputCls} disabled:opacity-50`} />
    )
  }

  const mutBadge = v.mutability === 'ReadOnly' ? ['bg-surface-active text-text-dim', 'RO']
    : v.mutability === 'WriteOnly' ? ['bg-amber-500/10 text-amber-400', 'WO']
    : ['bg-primary/10 text-primary', 'RW']

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.5rem_4rem] items-center gap-2 px-3 py-1.5 ${even ? 'bg-background' : 'bg-surface'}`}>
      <div className="flex items-center gap-1.5 min-w-0">
        {v.changed && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
        <span className="truncate text-xs text-text" title={v.variable}>{v.variable}</span>
        {v.unit && <span className="shrink-0 text-[9px] text-text-dim">({v.unit})</span>}
      </div>
      <div>{renderInput()}</div>
      <div className="flex justify-center"><span className={`text-[9px] rounded px-1 py-0.5 ${mutBadge[0]}`}>{mutBadge[1]}</span></div>
      <div className="flex justify-center"><span className="text-[9px] text-text-dim">{v.type}</span></div>
    </div>
  )
}

// -- Exported ConfigPanel ---------------------------------------------------

export function ConfigPanel({ instanceId }: { instanceId: string }) {
  const version = useInstanceStore((s) => s.instances[instanceId]?.config.ocppVersion ?? '2.0.1')
  if (version === '1.6') return <Config16Panel />
  return <DeviceModelPanel version={version} />
}
