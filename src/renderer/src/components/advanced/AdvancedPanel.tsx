import { useState, useCallback, useEffect, useSyncExternalStore } from 'react'
import { Shield, Cpu, List, MessageSquare, FileText, Plus, Trash2, RotateCcw, Upload, Download, X, RefreshCw } from 'lucide-react'
import { useInstanceStore } from '@/stores/instance-store'
import { useFirmwareActors } from '@/hooks/useFirmwareActors'
import { displayMessageStore } from '@/stores/display-message-store'
import { getChargingProfileRegistry, profileId } from '@/stores/charging-profile-store'
import { evseRatedPowerKw, maxScheduleLimit } from '@/simulation/power-limit'

// -- Types ------------------------------------------------------------------

type TabId = 'smart' | 'firmware' | 'auth' | 'display' | 'diagnostics'

type ProfilePurpose = 'TxDefaultProfile' | 'TxProfile' | 'ChargePointMaxProfile'
type ProfileKind = 'Absolute' | 'Relative' | 'Recurring'
type AuthStatus = 'Accepted' | 'Blocked' | 'Expired' | 'Invalid' | 'ConcurrentTx'
interface AuthEntry { idTag: string; status: AuthStatus; expiryDate: string }
interface DisplayMsg {
  id: number; priority: 'AlwaysFront' | 'InFront' | 'NormalCycle' | 'BelowNormal'
  state: 'Charging' | 'Faulted' | 'Idle' | 'Unavailable'; content: string; language: string
}
type DiagStatus = 'Idle' | 'Uploading' | 'Uploaded' | 'UploadFailed'

const TABS: { id: TabId; label: string; icon: typeof Shield }[] = [
  { id: 'smart', label: 'Smart Charging', icon: Shield },
  { id: 'firmware', label: 'Firmware', icon: Cpu },
  { id: 'auth', label: 'Local Auth', icon: List },
  { id: 'display', label: 'Display Msgs', icon: MessageSquare },
  { id: 'diagnostics', label: 'Diagnostics', icon: FileText },
]

let _mid = 0
const nextMid = () => ++_mid

// -- Shared class strings ---------------------------------------------------

const C = {
  card: 'rounded-lg border border-border bg-surface p-4',
  inp: 'h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text placeholder:text-text-muted focus:border-primary focus:outline-none',
  sel: 'h-8 w-full rounded border border-border bg-background px-2 text-xs text-text focus:border-primary focus:outline-none',
  bp: 'rounded bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90 transition-colors',
  bs: 'rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text transition-colors',
  bd: 'rounded bg-red-500/10 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/20 transition-colors',
  lb: 'text-[10px] uppercase text-text-muted',
  th: 'px-3 py-2 text-left text-[10px] uppercase text-text-muted font-medium',
  td: 'px-3 py-2 text-xs text-text',
}

function ProgressBar({ value, color = 'bg-blue-500', label }: { value: number; color?: string; label: string }) {
  return (
    <div>
      <div className="flex justify-between text-[10px] text-text-muted mb-1">
        <span>{label}</span><span>{value}%</span>
      </div>
      <div className="h-2 rounded-full bg-surface-active overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}

// -- Smart Charging ---------------------------------------------------------

function SmartChargingTab({ instanceId }: { instanceId: string }) {
  const registry = getChargingProfileRegistry(instanceId)
  const profiles = useSyncExternalStore(
    (listener) => registry.subscribe(listener),
    () => registry.list(),
  )
  const config = useInstanceStore((s) => s.instances[instanceId]?.config)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({
    evseId: 0, stackLevel: 0, purpose: 'TxDefaultProfile' as ProfilePurpose,
    kind: 'Absolute' as ProfileKind, recurrencyKind: null as 'Daily' | 'Weekly' | null,
    startSchedule: new Date().toISOString().slice(0, 16), duration: 3600,
    unit: 'W' as 'W' | 'A', limit: 11000, phases: 3,
  })
  // The limit can never be set above what the selected EVSE (or station) is rated for
  const ratedKw = evseRatedPowerKw(config, f.evseId) ?? 0
  const maxLimit = maxScheduleLimit(ratedKw, f.unit, f.phases)
  const limit = Math.min(Math.max(0, f.limit), maxLimit)

  const add = useCallback(() => {
    const nextId = profiles.reduce((max, p) => Math.max(max, profileId(p.profile) ?? 0), 0) + 1
    registry.install(f.evseId, {
      chargingProfileId: nextId, id: nextId, stackLevel: f.stackLevel,
      chargingProfilePurpose: f.purpose, chargingProfileKind: f.kind,
      ...(f.kind === 'Recurring' ? { recurrencyKind: f.recurrencyKind ?? 'Daily' } : {}),
      chargingSchedule: {
        chargingRateUnit: f.unit,
        duration: f.duration,
        ...(f.kind === 'Relative' ? {} : { startSchedule: new Date(f.startSchedule).toISOString() }),
        chargingSchedulePeriod: [{ startPeriod: 0, limit, numberPhases: f.phases }],
      },
    })
    setOpen(false)
  }, [f, limit, profiles, registry])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-text-muted">Profiles installed on this charger (by the CSMS or added here) limit the delivered power.</p>
        <div className="flex gap-2">
          <button className={C.bp} onClick={() => setOpen(!open)}>
            <span className="flex items-center gap-1"><Plus className="h-3 w-3" /> Add Profile</span>
          </button>
          <button className={C.bd} onClick={() => registry.clear()}>Clear All</button>
        </div>
      </div>
      {open && (
        <div className={`${C.card} grid grid-cols-2 gap-3`}>
          <div><label className={C.lb}>EVSE</label>
            <select className={C.sel} value={f.evseId} onChange={(e) => setF((s) => ({ ...s, evseId: +e.target.value }))}>
              <option value={0}>Whole station</option>
              {config?.evses.map((evse) => <option key={evse.id} value={evse.id}>EVSE {evse.id}</option>)}
            </select></div>
          <div><label className={C.lb}>Stack Level</label>
            <input type="number" min={0} className={C.inp} value={f.stackLevel} onChange={(e) => setF((s) => ({ ...s, stackLevel: +e.target.value }))} /></div>
          <div><label className={C.lb}>Purpose</label>
            <select className={C.sel} value={f.purpose} onChange={(e) => setF((s) => ({ ...s, purpose: e.target.value as ProfilePurpose }))}>
              <option>TxDefaultProfile</option><option>TxProfile</option><option>ChargePointMaxProfile</option></select></div>
          <div><label className={C.lb}>Kind</label>
            <select className={C.sel} value={f.kind} onChange={(e) => setF((s) => ({ ...s, kind: e.target.value as ProfileKind }))}>
              <option>Absolute</option><option>Relative</option><option>Recurring</option></select></div>
          {f.kind === 'Recurring' && <div><label className={C.lb}>Recurrency</label>
            <select className={C.sel} value={f.recurrencyKind ?? 'Daily'} onChange={(e) => setF((s) => ({ ...s, recurrencyKind: e.target.value as 'Daily' | 'Weekly' }))}>
              <option>Daily</option><option>Weekly</option></select></div>}
          <div><label className={C.lb}>Start Schedule</label>
            <input type="datetime-local" className={C.inp} value={f.startSchedule} onChange={(e) => setF((s) => ({ ...s, startSchedule: e.target.value }))} /></div>
          <div><label className={C.lb}>Duration (s)</label>
            <input type="number" min={0} className={C.inp} value={f.duration} onChange={(e) => setF((s) => ({ ...s, duration: +e.target.value }))} /></div>
          <div><label className={C.lb}>Rate Unit</label>
            <select className={C.sel} value={f.unit} onChange={(e) => setF((s) => ({ ...s, unit: e.target.value as 'W' | 'A' }))}>
              <option>W</option><option>A</option></select></div>
          <div><label className={C.lb}>Limit ({f.unit}, max {maxLimit})</label>
            <input type="number" min={0} max={maxLimit} className={C.inp} value={limit}
              onChange={(e) => setF((s) => ({ ...s, limit: Math.min(Math.max(0, +e.target.value), maxLimit) }))} /></div>
          <div><label className={C.lb}>Phases</label>
            <input type="number" min={1} max={3} className={C.inp} value={f.phases} onChange={(e) => setF((s) => ({ ...s, phases: Math.min(3, Math.max(1, +e.target.value)) }))} /></div>
          <div className="col-span-2 flex justify-end gap-2 pt-1">
            <button className={C.bs} onClick={() => setOpen(false)}>Cancel</button>
            <button className={C.bp} onClick={add}>Save Profile</button></div>
        </div>
      )}
      {profiles.length === 0 ? (
        <div className={`${C.card} text-center text-xs text-text-dim py-8`}>No active charging profiles.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left">
            <thead className="bg-surface"><tr>
              <th className={C.th}>EVSE</th><th className={C.th}>Lvl</th><th className={C.th}>Purpose</th><th className={C.th}>Kind</th>
              <th className={C.th}>Rate</th><th className={C.th}>Limit</th><th className={C.th}>Dur</th><th className={C.th} />
            </tr></thead>
            <tbody className="divide-y divide-border">
              {profiles.map(({ evseId, profile }) => {
                const schedule = Array.isArray(profile.chargingSchedule) ? profile.chargingSchedule[0] : profile.chargingSchedule
                const id = profileId(profile)
                return (
                  <tr key={`${evseId}-${id}`} className="hover:bg-surface-hover/50">
                    <td className={C.td}>{evseId === 0 ? 'All' : evseId}</td>
                    <td className={C.td}>{profile.stackLevel}</td><td className={C.td}>{profile.chargingProfilePurpose}</td>
                    <td className={C.td}>{profile.chargingProfileKind}{profile.recurrencyKind ? ` (${profile.recurrencyKind})` : ''}</td>
                    <td className={C.td}>{schedule?.chargingRateUnit ?? '-'}</td><td className={C.td}>{schedule?.chargingSchedulePeriod[0]?.limit ?? '-'}</td>
                    <td className={C.td}>{schedule?.duration !== undefined ? `${schedule.duration}s` : '-'}</td>
                    <td className="px-3 py-2"><button className={C.bd} onClick={() => registry.clear({ id, evseId })}><Trash2 className="h-3 w-3" /></button></td>
                  </tr>)
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// -- Firmware ---------------------------------------------------------------

function FirmwareTab({ instanceId }: { instanceId: string }) {
  const fwVersion = useInstanceStore((s) => s.instances[instanceId]?.config.firmwareVersion ?? '1.0.0')
  const { state: fw, stateName, send } = useFirmwareActors(instanceId)

  // Local state for user inputs only
  const [fwUrl, setFwUrl] = useState('https://firmware.example.com/update.bin')
  const [fwVersion2, setFwVersion2] = useState('2.0.0')

  const fwStatus = fw.firmwareStatus
  const isFailed = fwStatus === 'DownloadFailed' || fwStatus === 'InstallationFailed'

  const sColor: Record<string, string> = {
    Idle: 'text-text-muted', Downloading: 'text-blue-400', Downloaded: 'text-blue-400',
    Installing: 'text-amber-400', Installed: 'text-green-400',
    DownloadFailed: 'text-red-400', InstallationFailed: 'text-red-400',
  }

  const handleReboot = () => {
    useInstanceStore.getState().updateConfig(instanceId, { firmwareVersion: fwVersion2 })
    send({ type: 'REBOOT' })
  }

  return (
    <div className="space-y-4">
      <div className={`${C.card} flex items-center justify-between`}>
        <div><span className={C.lb}>Current Firmware</span><p className="text-sm font-medium text-text mt-0.5">v{fwVersion}</p></div>
        <div className="text-right"><span className={C.lb}>Status</span><p className={`text-sm font-medium mt-0.5 ${sColor[fwStatus] ?? 'text-text-muted'}`}>{fwStatus}</p></div>
      </div>
      <div className={`${C.card} space-y-3`}>
        <span className={C.lb}>Request Update</span>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={C.lb}>Firmware URL</label><input className={C.inp} value={fwUrl} onChange={(e) => setFwUrl(e.target.value)} /></div>
          <div><label className={C.lb}>Target Version</label><input className={C.inp} value={fwVersion2} onChange={(e) => setFwVersion2(e.target.value)} /></div>
        </div>
        {(fwStatus === 'Downloading' || fwStatus === 'Downloaded') && <ProgressBar value={fw.downloadProgress} label="Download" />}
        {(fwStatus === 'Installing' || fwStatus === 'Installed') && <ProgressBar value={fw.installProgress} color="bg-amber-500" label="Install" />}
        {fw.lastError && <p className="text-xs text-red-400">Error: {fw.lastError}</p>}
        <div className="flex gap-2 pt-1">
          <button className={C.bp} disabled={fwStatus !== 'Idle'} onClick={() => send({ type: 'DOWNLOAD_REQUEST', location: fwUrl, version: fwVersion2 })}>
            <span className="flex items-center gap-1"><Download className="h-3 w-3" /> Download</span></button>
          <button className={C.bp} disabled={fwStatus !== 'Downloaded'} onClick={() => send({ type: 'INSTALL_REQUEST' })}>
            <span className="flex items-center gap-1"><Cpu className="h-3 w-3" /> Install</span></button>
          <button className={C.bs} disabled={fwStatus !== 'Installed'} onClick={handleReboot}>
            <span className="flex items-center gap-1"><RotateCcw className="h-3 w-3" /> Reboot</span></button>
          <button className={C.bd} disabled={fwStatus === 'Idle'} onClick={() => send({ type: 'CANCEL' })}>Cancel</button>
          {isFailed && (
            <button className={C.bs} onClick={() => send({ type: 'RETRY' })}>
              <span className="flex items-center gap-1"><RefreshCw className="h-3 w-3" /> Retry ({fw.retryCount}/{fw.maxRetries})</span></button>
          )}
          {fwStatus !== 'Idle' && (
            <button className={C.bs} onClick={() => send({ type: 'RESET' })}>Reset</button>
          )}
        </div>
      </div>
      <div className={C.card}>
        <span className={C.lb}>Lifecycle</span>
        <div className="mt-2 flex items-center gap-1 text-[10px] flex-wrap">
          {(['Idle', 'Downloading', 'Downloaded', 'Installing', 'Installed', 'Reboot'] as const).map((s, i, a) => (
            <span key={s} className="flex items-center gap-1">
              <span className={`rounded px-1.5 py-0.5 ${stateName === s || (s === 'Reboot' && stateName === 'Installed') ? 'bg-primary/20 text-primary font-medium' : 'bg-surface-active text-text-dim'}`}>{s}</span>
              {i < a.length - 1 && <span className="text-text-dim">&rarr;</span>}
            </span>))}
        </div>
      </div>
    </div>
  )
}

// -- Local Auth List --------------------------------------------------------

function LocalAuthTab() {
  const [entries, setEntries] = useState<AuthEntry[]>([
    { idTag: 'TAG-001', status: 'Accepted', expiryDate: '2026-12-31' },
    { idTag: 'TAG-002', status: 'Blocked', expiryDate: '' },
  ])
  const [ver, setVer] = useState(1)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ idTag: '', status: 'Accepted' as AuthStatus, expiryDate: '' })

  const add = () => {
    if (!f.idTag.trim()) return
    setEntries((p) => [...p, { ...f }]); setVer((v) => v + 1)
    setF({ idTag: '', status: 'Accepted', expiryDate: '' }); setOpen(false)
  }
  const remove = (i: number) => { setEntries((es) => es.filter((_, idx) => idx !== i)); setVer((v) => v + 1) }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <p className="text-xs text-text-muted">Simulates SendLocalList / GetLocalListVersion.</p>
          <span className="rounded bg-surface-active px-2 py-0.5 text-[10px] text-text-dim">v{ver}</span>
        </div>
        <div className="flex gap-2">
          <button className={C.bp} onClick={() => setOpen(!open)}>
            <span className="flex items-center gap-1"><Plus className="h-3 w-3" /> Add Entry</span></button>
          <button className={C.bd} onClick={() => { setEntries([]); setVer((v) => v + 1) }}>Clear List</button>
          <button className={C.bs}>Send Full</button>
          <button className={C.bs}>Send Diff</button>
        </div>
      </div>
      {open && (
        <div className={`${C.card} grid grid-cols-3 gap-3`}>
          <div><label className={C.lb}>ID Tag</label>
            <input className={C.inp} value={f.idTag} placeholder="TAG-003" onChange={(e) => setF((s) => ({ ...s, idTag: e.target.value }))} /></div>
          <div><label className={C.lb}>Status</label>
            <select className={C.sel} value={f.status} onChange={(e) => setF((s) => ({ ...s, status: e.target.value as AuthStatus }))}>
              <option>Accepted</option><option>Blocked</option><option>Expired</option><option>Invalid</option><option>ConcurrentTx</option></select></div>
          <div><label className={C.lb}>Expiry Date</label>
            <input type="date" className={C.inp} value={f.expiryDate} onChange={(e) => setF((s) => ({ ...s, expiryDate: e.target.value }))} /></div>
          <div className="col-span-3 flex justify-end gap-2 pt-1">
            <button className={C.bs} onClick={() => setOpen(false)}>Cancel</button>
            <button className={C.bp} onClick={add}>Add</button></div>
        </div>
      )}
      {entries.length === 0 ? (
        <div className={`${C.card} text-center text-xs text-text-dim py-8`}>Local auth list is empty.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left">
            <thead className="bg-surface"><tr>
              <th className={C.th}>ID Tag</th><th className={C.th}>Status</th><th className={C.th}>Expiry</th><th className={C.th} />
            </tr></thead>
            <tbody className="divide-y divide-border">
              {entries.map((e, i) => (
                <tr key={`${e.idTag}-${i}`} className="hover:bg-surface-hover/50">
                  <td className={`${C.td} font-mono`}>{e.idTag}</td>
                  <td className={C.td}>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      e.status === 'Accepted' ? 'bg-green-500/10 text-green-400' :
                      e.status === 'Blocked' ? 'bg-red-500/10 text-red-400' : 'bg-amber-500/10 text-amber-400'
                    }`}>{e.status}</span></td>
                  <td className={C.td}>{e.expiryDate || '-'}</td>
                  <td className="px-3 py-2"><button className={C.bd} onClick={() => remove(i)}><Trash2 className="h-3 w-3" /></button></td>
                </tr>))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// -- Display Messages -------------------------------------------------------

function DisplayMessagesTab({ instanceId }: { instanceId: string }) {
  const ver = useInstanceStore((s) => s.instances[instanceId]?.config.ocppVersion ?? '2.0.1')
  const [msgs, setMsgs] = useState<DisplayMsg[]>([])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ priority: 'NormalCycle' as DisplayMsg['priority'], state: 'Idle' as DisplayMsg['state'], content: '', language: 'en' })

  // Sync from the real displayMessageStore (populated by CSMS SetDisplayMessage)
  useEffect(() => {
    let mounted = true
    const refresh = () => {
      if (!mounted) return
      const storeMessages = displayMessageStore.getMessages()
      setMsgs(storeMessages.map((m) => ({
        id: m.id,
        priority: m.priority as DisplayMsg['priority'],
        state: (m.state ?? 'Idle') as DisplayMsg['state'],
        content: m.message.content,
        language: m.message.language ?? 'en',
      })))
    }
    refresh()
    // The store is a plain Map, so poll for CSMS-side updates.
    const interval = setInterval(refresh, 2000)
    return () => { mounted = false; clearInterval(interval) }
  }, [])

  if (ver === '1.6') return (
    <div className={`${C.card} text-center py-8`}>
      <MessageSquare className="mx-auto h-8 w-8 text-text-dim mb-2" />
      <p className="text-sm text-text-muted">Display Messages require OCPP 2.0.1 or later.</p>
      <p className="text-xs text-text-dim mt-1">Current: OCPP {ver}</p>
    </div>
  )

  const add = () => {
    if (!f.content.trim()) return
    const id = nextMid()
    displayMessageStore.setMessage({
      id,
      priority: f.priority,
      state: f.state,
      message: { format: 'UTF8', language: f.language, content: f.content },
    })
    setMsgs((p) => [...p, { id, ...f }])
    setF({ priority: 'NormalCycle', state: 'Idle', content: '', language: 'en' }); setOpen(false)
  }

  const remove = (id: number) => {
    displayMessageStore.clearMessage(id)
    setMsgs((ms) => ms.filter((x) => x.id !== id))
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-xs text-text-muted">Driver-facing display messages (SetDisplayMessage / ClearDisplayMessage).</p>
          {msgs.length > 0 && (
            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">{msgs.length}</span>
          )}
        </div>
        <button className={C.bp} onClick={() => setOpen(!open)}>
          <span className="flex items-center gap-1"><Plus className="h-3 w-3" /> Add Message</span></button>
      </div>
      {open && (
        <div className={`${C.card} grid grid-cols-2 gap-3`}>
          <div><label className={C.lb}>Priority</label>
            <select className={C.sel} value={f.priority} onChange={(e) => setF((s) => ({ ...s, priority: e.target.value as DisplayMsg['priority'] }))}>
              <option>AlwaysFront</option><option>InFront</option><option>NormalCycle</option><option>BelowNormal</option></select></div>
          <div><label className={C.lb}>State</label>
            <select className={C.sel} value={f.state} onChange={(e) => setF((s) => ({ ...s, state: e.target.value as DisplayMsg['state'] }))}>
              <option>Charging</option><option>Faulted</option><option>Idle</option><option>Unavailable</option></select></div>
          <div><label className={C.lb}>Language</label>
            <input className={C.inp} value={f.language} onChange={(e) => setF((s) => ({ ...s, language: e.target.value }))} /></div>
          <div className="col-span-2"><label className={C.lb}>Content</label>
            <input className={C.inp} value={f.content} placeholder="Message text..." onChange={(e) => setF((s) => ({ ...s, content: e.target.value }))} /></div>
          <div className="col-span-2 flex justify-end gap-2 pt-1">
            <button className={C.bs} onClick={() => setOpen(false)}>Cancel</button>
            <button className={C.bp} onClick={add}>Add</button></div>
        </div>
      )}
      {msgs.length === 0 ? (
        <div className={`${C.card} text-center text-xs text-text-dim py-8`}>
          No display messages. They appear here when the CSMS sends SetDisplayMessage or you add one manually.
        </div>
      ) : (
        <div className="space-y-2">
          {msgs.map((m) => (
            <div key={m.id} className={`${C.card} flex items-start justify-between gap-3`}>
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-text-dim font-mono">#{m.id}</span>
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">{m.priority}</span>
                  <span className="rounded bg-surface-active px-1.5 py-0.5 text-[10px] text-text-dim">{m.state}</span>
                  <span className="text-[10px] text-text-dim">({m.language})</span>
                </div>
                <p className="text-xs text-text">{m.content}</p>
              </div>
              <button className={C.bd} onClick={() => remove(m.id)}><X className="h-3 w-3" /></button>
            </div>))}
        </div>
      )}
    </div>
  )
}

// -- Diagnostics ------------------------------------------------------------

function DiagnosticsTab({ instanceId }: { instanceId: string }) {
  const ver = useInstanceStore((s) => s.instances[instanceId]?.config.ocppVersion ?? '2.0.1')
  const [status, setStatus] = useState<DiagStatus>('Idle')
  const [prog, setProg] = useState(0)
  const [logs, setLogs] = useState(`[${new Date().toISOString()}] Simulator started\n[${new Date().toISOString()}] System OK\n`)

  const upload = () => {
    setStatus('Uploading'); setProg(0); let p = 0
    const iv = setInterval(() => {
      p += Math.random() * 20 + 5
      if (p >= 100) { clearInterval(iv); setProg(100); setTimeout(() => setStatus('Uploaded'), 400) }
      else setProg(Math.round(p))
    }, 300)
  }

  return (
    <div className="space-y-4">
      <div className={`${C.card} flex items-center justify-between`}>
        <div><span className={C.lb}>Upload Status</span>
          <p className={`text-sm font-medium mt-0.5 ${
            status === 'Idle' ? 'text-text-muted' : status === 'Uploading' ? 'text-blue-400' :
            status === 'Uploaded' ? 'text-green-400' : 'text-red-400'}`}>{status}</p></div>
        <div className="flex gap-2">
          <button className={C.bp} disabled={status === 'Uploading'} onClick={upload}>
            <span className="flex items-center gap-1"><Upload className="h-3 w-3" /> Upload Diagnostics</span></button>
          {ver !== '1.6' && <button className={C.bs} onClick={() => setLogs((l) => l + `[${new Date().toISOString()}] GetLog request received\n`)}>
            <span className="flex items-center gap-1"><FileText className="h-3 w-3" /> Request Log</span></button>}
          <button className={C.bs} onClick={() => setStatus('Idle')}>Reset</button>
        </div>
      </div>
      {status === 'Uploading' && <div className={C.card}><ProgressBar value={prog} label="Upload Progress" /></div>}
      <div className={C.card}>
        <div className="flex items-center justify-between mb-2">
          <span className={C.lb}>Diagnostic Log</span>
          <button className="text-[10px] text-text-dim hover:text-text-muted transition-colors" onClick={() => setLogs('')}>Clear</button>
        </div>
        <textarea readOnly value={logs}
          className="h-48 w-full rounded border border-border bg-background p-2 font-mono text-[11px] text-text resize-none focus:outline-none" />
      </div>
    </div>
  )
}

// -- Main Panel -------------------------------------------------------------

type TabComponent = React.ComponentType<{ instanceId: string }> | React.ComponentType

const TAB_MAP: Record<TabId, TabComponent> = {
  smart: SmartChargingTab, firmware: FirmwareTab, auth: LocalAuthTab,
  display: DisplayMessagesTab, diagnostics: DiagnosticsTab,
}

export function AdvancedPanel({ instanceId }: { instanceId: string }) {
  const [tab, setTab] = useState<TabId>('smart')
  const Active = TAB_MAP[tab] as React.ComponentType<{ instanceId?: string }>
  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-text">Advanced Features</h2>
      <div className="flex gap-1 border-b border-border">
        {TABS.map((t) => {
          const Icon = t.icon
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs transition-colors ${
                tab === t.id ? 'border-b-2 border-primary text-text font-medium' : 'text-text-muted hover:text-text'}`}>
              <Icon className="h-3.5 w-3.5" />{t.label}
            </button>)
        })}
      </div>
      <Active instanceId={instanceId} />
    </div>
  )
}
