import { useCallback } from 'react'
import { useInstanceStore } from '@/stores/instance-store'
import { useOcppConnection } from '@/hooks/useOcppConnection'
import { cn } from '@/lib/cn'
import {
  Plug,
  Unplug,
  Loader2,
  Circle,
  ShieldCheck,
  ShieldAlert,
  ShieldEllipsis,
  FileKey,
  FileCheck2,
  FolderOpen,
} from 'lucide-react'
import type { OcppVersion } from '@/types/ocpp'
import type { ChargerConfig } from '@/types/charger'

const VERSION_OPTIONS: { value: OcppVersion; label: string }[] = [
  { value: '1.6', label: 'OCPP 1.6' },
  { value: '2.0.1', label: 'OCPP 2.0.1' },
  { value: '2.1', label: 'OCPP 2.1' },
]

/**
 * OCPP Security Profiles (per OCPP 2.0.1 spec, Section A00):
 *   P1 = Unsecured transport + Basic Auth (ws://, for trusted/VPN networks)
 *   P2 = TLS + Basic Auth (wss://, production standard)
 *   P3 = TLS + Client Certificates (wss://, mutual TLS, NO Basic Auth)
 */
const SECURITY_ICONS: Record<1 | 2 | 3, typeof ShieldCheck> = {
  1: ShieldCheck,
  2: ShieldAlert,
  3: ShieldEllipsis,
}

const SECURITY_TOOLTIPS: Record<1 | 2 | 3, string> = {
  1: 'P1: Basic Auth (ws://, trusted networks)',
  2: 'P2: TLS + Basic Auth (wss://, production)',
  3: 'P3: Mutual TLS + Client Certs (wss://, no password)',
}

const inputCls =
  'h-8 min-w-0 rounded border border-border bg-background px-2.5 text-xs text-text placeholder:text-text-muted disabled:opacity-50 focus:border-primary focus:outline-none'

/** Extract just the filename from an absolute path */
function basename(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1] || path
}

export function Header({ instanceId }: { instanceId: string }) {
  const config = useInstanceStore((s) => s.instances[instanceId]?.config)
  const status = useInstanceStore((s) => s.instances[instanceId]?.connection.status)
  const error = useInstanceStore((s) => s.instances[instanceId]?.connection.error)
  const { connect, disconnect } = useOcppConnection(instanceId)

  const updateConfig = useCallback(
    (partial: Partial<ChargerConfig>) => {
      useInstanceStore.getState().updateConfig(instanceId, partial)
    },
    [instanceId],
  )

  const isConnected = status === 'connected'
  const isConnecting = status === 'connecting'
  const isDisabled = isConnected || isConnecting
  const securityProfile = config?.securityProfile ?? 1
  const SecurityIcon = SECURITY_ICONS[securityProfile]

  const pickCert = useCallback(async (
    field: 'tlsCaCertPath' | 'tlsClientCertPath' | 'tlsClientKeyPath',
    title: string,
  ) => {
    const api = window.api
    if (!api?.certs) return

    const result = await api.certs.pickCertFile(title)
    if (result.success && result.path) {
      updateConfig({ [field]: result.path })
    }
  }, [updateConfig])

  if (!config) return null

  // P1/P2 use Basic Auth, P3 uses client certificates (no password)
  const showBasicAuth = config.securityProfile <= 2
  // P2/P3 use TLS with CA cert verification
  const showCaCert = config.securityProfile >= 2
  // P3 uses mutual TLS with client certificates
  const showClientCerts = config.securityProfile >= 3

  return (
    <header className="flex flex-col border-b border-border bg-surface">
      {/* Main row */}
      <div className="flex items-center gap-3 overflow-hidden px-6 py-3">
        {/* Connection Status Dot */}
        <Circle
          className={cn(
            'h-2.5 w-2.5 shrink-0 fill-current',
            isConnected ? 'text-success' : status === 'error' ? 'text-error' : 'text-text-dim'
          )}
        />

        {/* Server URL — shrinkable */}
        <input
          type="text"
          value={config.serverUrl}
          onChange={(e) => updateConfig({ serverUrl: e.target.value })}
          disabled={isDisabled}
          placeholder="ws://127.0.0.1:9000/"
          className={cn(inputCls, 'w-48 shrink')}
        />

        {/* Charge Point ID — shrinkable */}
        <input
          type="text"
          value={config.chargePointId}
          onChange={(e) => updateConfig({ chargePointId: e.target.value })}
          disabled={isDisabled}
          placeholder="Charge Point ID"
          className={cn(inputCls, 'w-32 shrink')}
        />

        {/* OCPP Version */}
        <select
          value={config.ocppVersion}
          onChange={(e) => updateConfig({ ocppVersion: e.target.value as OcppVersion })}
          disabled={isDisabled}
          className="h-8 shrink-0 rounded border border-border bg-background px-2 text-xs text-text disabled:opacity-50 focus:border-primary focus:outline-none"
        >
          {VERSION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Security Profile */}
        <div
          className="flex shrink-0 items-center gap-1.5"
          title={SECURITY_TOOLTIPS[config.securityProfile]}
        >
          <SecurityIcon className="h-3.5 w-3.5 text-text-muted" />
          <select
            value={config.securityProfile}
            onChange={(e) => updateConfig({ securityProfile: Number(e.target.value) as 1 | 2 | 3 })}
            disabled={isDisabled}
            className="h-8 w-16 rounded border border-border bg-background px-1.5 text-xs text-text disabled:opacity-50 focus:border-primary focus:outline-none"
          >
            <option value={1}>P1</option>
            <option value={2}>P2</option>
            <option value={3}>P3</option>
          </select>
        </div>

        {/* Basic Auth Fields (P1 + P2 only — P3 uses client certs instead) */}
        {showBasicAuth && (
          <>
            <input
              type="text"
              value={config.authUsername}
              onChange={(e) => updateConfig({ authUsername: e.target.value })}
              disabled={isDisabled}
              placeholder="Username"
              className={cn(inputCls, 'w-24 shrink')}
            />
            <input
              type="password"
              value={config.authPassword}
              onChange={(e) => updateConfig({ authPassword: e.target.value })}
              disabled={isDisabled}
              placeholder="Password"
              className={cn(inputCls, 'w-24 shrink')}
            />
            {config.ocppVersion === '1.6' && (
              <label className="flex shrink-0 items-center gap-1.5 text-xs text-text-muted">
                <input
                  type="checkbox"
                  checked={config.isAuthKeyHex}
                  onChange={(e) => updateConfig({ isAuthKeyHex: e.target.checked })}
                  disabled={isDisabled}
                  className="rounded"
                />
                Hex Key
              </label>
            )}
          </>
        )}

        {/* Spacer */}
        <div className="min-w-0 flex-1" />

        {/* Error display */}
        {error && (
          <span className="max-w-48 shrink truncate text-xs text-error" title={error}>
            {error}
          </span>
        )}

        {/* Connect / Disconnect Button */}
        <button
          onClick={() => (isConnected ? disconnect() : connect())}
          disabled={isConnecting}
          className={cn(
            'flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded px-4 text-xs font-medium transition-colors',
            isConnected
              ? 'bg-error/15 text-error hover:bg-error/25'
              : 'bg-primary text-white hover:bg-primary-hover',
            isConnecting && 'cursor-not-allowed opacity-50'
          )}
        >
          {isConnecting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : isConnected ? (
            <Unplug className="h-3.5 w-3.5" />
          ) : (
            <Plug className="h-3.5 w-3.5" />
          )}
          {isConnecting ? 'Connecting...' : isConnected ? 'Disconnect' : 'Connect'}
        </button>
      </div>

      {/* TLS Certificate Row (P2+ = CA cert, P3 = client certs) */}
      {(showCaCert || showClientCerts) && (
        <div className="flex items-center gap-3 overflow-hidden border-t border-border/50 bg-surface-hover/30 px-6 py-2">
          <FileKey className="h-3.5 w-3.5 shrink-0 text-text-dim" />
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-dim">
            TLS
          </span>

          {/* CA Certificate (P2/P3 — TLS server verification) */}
          {showCaCert && (
            <CertField
              label="CA Cert"
              path={config.tlsCaCertPath}
              onPick={() => pickCert('tlsCaCertPath', 'Select CA Certificate')}
              onClear={() => updateConfig({ tlsCaCertPath: undefined })}
              disabled={isDisabled}
            />
          )}

          {/* Client Certificate + Key (P3 only — mutual TLS) */}
          {showClientCerts && (
            <>
              <CertField
                label="Client Cert"
                path={config.tlsClientCertPath}
                onPick={() => pickCert('tlsClientCertPath', 'Select Client Certificate')}
                onClear={() => updateConfig({ tlsClientCertPath: undefined })}
                disabled={isDisabled}
              />
              <CertField
                label="Client Key"
                path={config.tlsClientKeyPath}
                onPick={() => pickCert('tlsClientKeyPath', 'Select Client Private Key')}
                onClear={() => updateConfig({ tlsClientKeyPath: undefined })}
                disabled={isDisabled}
              />
            </>
          )}
        </div>
      )}
    </header>
  )
}

// ---------------------------------------------------------------------------
// Cert Field — shows label, browse button, and selected filename
// ---------------------------------------------------------------------------

function CertField({
  label,
  path,
  onPick,
  onClear,
  disabled,
}: {
  label: string
  path?: string
  onPick: () => void
  onClear: () => void
  disabled: boolean
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <span className="text-[10px] text-text-muted">{label}:</span>
      {path ? (
        <div className="flex items-center gap-1 rounded border border-success/30 bg-success/5 px-2 py-1">
          <FileCheck2 className="h-3 w-3 text-success" />
          <span className="max-w-28 truncate text-[10px] text-success" title={path}>
            {basename(path)}
          </span>
          {!disabled && (
            <button
              onClick={onClear}
              className="ml-0.5 text-[10px] text-text-dim hover:text-error"
              title="Remove"
            >
              ×
            </button>
          )}
        </div>
      ) : (
        <button
          onClick={onPick}
          disabled={disabled}
          className="flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[10px] text-text-muted hover:border-primary/50 hover:text-text disabled:opacity-50 transition-colors"
        >
          <FolderOpen className="h-3 w-3" />
          Browse
        </button>
      )}
    </div>
  )
}
