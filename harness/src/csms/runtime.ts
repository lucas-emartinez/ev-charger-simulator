/**
 * Runtime description of the CSMS-under-test instances started by `scripts/backend.ts`.
 *
 * The file `.runtime/env.json` is the contract between the backend launcher and the runner:
 * the runner never guesses ports, credentials or certificates, it reads them from here.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HARNESS_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const RUNTIME_DIR = process.env.HARNESS_RUNTIME_DIR ?? join(HARNESS_ROOT, '.runtime')
export const RUNTIME_ENV_FILE = join(RUNTIME_DIR, 'env.json')

export type SecurityProfile = 1 | 2 | 3

/**
 * `sp2`        TLS + Basic auth, product default configuration. THE reference instance.
 * `sp1`        plain WebSocket + Basic auth, product default configuration.
 * `sp2-legacy` TLS + Basic auth with ENABLE_LEGACY_PLATFORM_PAYMENTS=true: the CSMS then
 *              authorizes the operator's own RFID tokens. Not the shipped configuration; it
 *              exists so scripts can be exercised past the first AuthorizeRequest.
 * `sp3`        TLS with a client-certificate trust store (OCPP_TLS_CLIENT_CA_PATH), product
 *              default configuration otherwise: the mixed profile 2/3 listener the product
 *              ships. Stations are moved to profile 3 through the product's REST API.
 * `sp2-upgrade` a second process of the `sp2` deployment (same database, Redis and JWT secret,
 *              so the same stations and operators) whose TLS listener also has the
 *              client-certificate trust store: the endpoint a station moves to when the CSMS
 *              upgrades it from security profile 2 to 3 (TC_A_19). Never chosen by `instanceFor`.
 */
export type InstanceName = 'sp1' | 'sp2' | 'sp2-legacy' | 'sp3' | 'sp2-upgrade'
/** `default` = shipped configuration. `legacy-auth` = the `sp2-legacy` instance. */
export type CsmsVariant = 'default' | 'legacy-auth'

export interface CsmsInstance {
  name: InstanceName
  securityProfile: SecurityProfile
  apiUrl: string
  /** Base WebSocket URL; the station identity is appended as the last path segment. */
  wsUrl: string
  /** PEM file of the CA that signed the CSMS server certificate (sp2 only). */
  caCertPath?: string
  databaseUrl: string
  redisUrl: string
  pid: number
  logFile: string
  /**
   * Operators for which the instance was started with a certificate issuer
   * (OCPP_PKI_CONFIG_PATH lists issuers by owner id, read at startup). Cases that declare
   * `pkiIssuer: true` borrow one of them exclusively instead of registering a fresh operator.
   */
  pkiOwners?: PkiOwner[]
  /** Set on a second process of another instance's deployment (same database and Redis). */
  sharesDeploymentWith?: InstanceName
}

export interface PkiOwner extends OwnerAccount {
  userId: string
}

/** Test PKI the launcher generated (paths under .runtime/certs). */
export interface RuntimePki {
  /** Root that issues station (ChargingStationCertificate) certificates; also the TLS client trust store of sp3. */
  stationCaCert: string
  stationCaKey: string
  /** Root that issues V2G (SECC) certificates. */
  v2gCaCert: string
  v2gCaKey: string
}

/**
 * Local firmware source the launcher serves for the block L cases. The CSMS downloads the image
 * from `sourceUrl` (in the allowlist of every pool operator, OCPP_FIRMWARE_CONFIG_PATH), verifies
 * the case's manufacturer signature over it and serves its own retained copy to the station.
 */
export interface RuntimeFirmware {
  sourceUrl: string
  pid: number
  /** Absolute path of the served image. */
  imagePath: string
}

/**
 * Local OCSP responder of the Test System (ISO 15118 contract-certificate cases). The CSMS only
 * sends OCSP requests to URLs its deployment allow-lists per operator (OCPP_OCSP_CONFIG_PATH,
 * read at startup), so the launcher lists `<baseUrl>/<operator id>` for every PKI pool operator.
 * The responder itself runs inside the runner process (src/pki/ocsp.ts) while a case needs it.
 */
export interface RuntimeOcsp {
  /** e.g. http://127.0.0.1:18991/ocsp */
  baseUrl: string
  /** Every pool operator has `trust_station_contract_binding` in the allow-list file. */
  stationContractBinding?: boolean
}

/** The responder URL the CSMS allows for one operator. */
export function ocspResponderUrl(baseUrl: string, operatorId: string): string {
  return `${baseUrl}/${operatorId}`
}

/** The bytes of the firmware image the launcher serves; cases sign exactly these bytes. */
export const FIRMWARE_IMAGE = 'OCPP conformance harness firmware image\n'

export interface OwnerAccount {
  email: string
  password: string
}

export interface RuntimeEnv {
  backendDir: string
  backendBin: string
  startedAt: string
  instances: Partial<Record<InstanceName, CsmsInstance>>
  /** Standing operator accounts (role charger_owner) for manual exploration. Cases create their own. */
  owners: OwnerAccount[]
  pki?: RuntimePki
  /** PKI pool operators per instance, kept across `down` (their databases survive). */
  pkiPools?: Partial<Record<InstanceName, PkiOwner[]>>
  firmware?: RuntimeFirmware
  ocsp?: RuntimeOcsp
}

export function loadRuntimeEnv(): RuntimeEnv {
  if (!existsSync(RUNTIME_ENV_FILE)) {
    throw new Error(
      `CSMS test backend is not running (missing ${RUNTIME_ENV_FILE}). Start it with: bun run backend:up`,
    )
  }
  return JSON.parse(readFileSync(RUNTIME_ENV_FILE, 'utf8')) as RuntimeEnv
}

export function instanceFor(env: RuntimeEnv, profile: SecurityProfile, variant: CsmsVariant = 'default'): CsmsInstance {
  if (variant === 'legacy-auth' && profile !== 2) {
    throw new Error('The legacy-auth variant only exists for security profile 2')
  }
  const name: InstanceName = variant === 'legacy-auth' ? 'sp2-legacy' : profile === 1 ? 'sp1' : profile === 3 ? 'sp3' : 'sp2'
  const instance = env.instances[name]
  if (!instance) {
    throw new Error(`CSMS instance ${name} is not running. Start it with: bun run backend:up`)
  }
  return instance
}
