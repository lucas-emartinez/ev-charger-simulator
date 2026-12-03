/**
 * Launcher of the reference CSMS for the conformance harness.
 *
 * It starts a CSMS binary you provide (HARNESS_CSMS_BIN) that follows the configuration
 * contract below (DATABASE_URL, REDIS_URL, JWT_SECRET, OCPP_* variables, operator REST API of
 * src/csms/referenceCsms.ts). If your CSMS does not follow it, skip this script and write
 * .runtime/env.json yourself (see src/csms/runtime.ts and the README).
 *
 *   node scripts/backend.ts up        start (or reuse) both instances, migrate, seed operators
 *   node scripts/backend.ts status    report health of both instances
 *   node scripts/backend.ts down      stop both instances
 *   node scripts/backend.ts restart   down + up
 *
 * Three instances of the same binary are started. The CSMS has a single OCPP listener that is
 * either TLS or plain, hence one instance per security profile:
 *   sp2         TLS + Basic auth, shipped configuration (profile 2 is what onboarding assigns)
 *   sp1         plain + Basic auth, shipped configuration (security profile 1)
 *   sp2-legacy  TLS + Basic auth with ENABLE_LEGACY_PLATFORM_PAYMENTS=true (operator RFID tokens
 *               are authorized). NOT the shipped configuration; selected with `--variant legacy-auth`.
 *   sp3         TLS with a client-certificate trust store (OCPP_TLS_CLIENT_CA_PATH): the mixed
 *               profile 2/3 listener of the product. Selected with `--sp 3` or `securityProfile: 3`.
 *   sp2-upgrade a second process of the sp2 deployment (same database, Redis and JWT secret) whose
 *               TLS listener also trusts station client certificates: the endpoint a station is
 *               moved to when the CSMS upgrades it from profile 2 to 3 (TC_A_19).
 * Each other instance has its own database and Redis logical db so they cannot interfere.
 *
 * Test PKI (all generated here, under .runtime/certs, never reused elsewhere):
 *   ca.crt            signs the CSMS server certificates (RSA server.crt and ECDSA server-ec.crt;
 *                     both are installed, OCPP_TLS_ALTERNATE_*, so every OCPP cipher suite can be
 *                     negotiated)
 *   station-ca.crt    issues ChargingStationCertificates: the CSMS issuer of SignCertificate
 *                     (OCPP_PKI_CONFIG_PATH) and the TLS client trust store of sp3
 *   v2g-ca.crt        issues V2G (SECC) certificates (V2G issuer of OCPP_PKI_CONFIG_PATH)
 * OCPP_PKI_CONFIG_PATH names issuers by owner id and is read at startup, so every TLS instance
 * gets a small pool of standing operators with an issuer (HARNESS_PKI_POOL, default 6). The
 * first `up` registers them and restarts the instance once with the configuration.
 *
 * Firmware verification (block L). The product only sends UpdateFirmware for an image it
 * downloaded itself from a deployment-allowlisted source, verified against the operator's
 * Manufacturer trust anchor and retained. The launcher therefore:
 *   - serves a fixed image (FIRMWARE_IMAGE) from a local HTTP source on 127.0.0.1:18990
 *     (HARNESS_FIRMWARE_PORT), a detached process like the CSMS instances;
 *   - starts every instance with artifact storage (OCPP_FIRMWARE_STORAGE_DIR under
 *     .runtime/firmware, OCPP_FIRMWARE_PUBLIC_URL = the instance's own /api/firmware);
 *   - lists that source for every pool operator (OCPP_FIRMWARE_CONFIG_PATH, read at startup).
 * Signing keys are not shared: each case generates its own manufacturer root and signing leaf,
 * enrolls the root as the operator's Manufacturer trust anchor and signs FIRMWARE_IMAGE.
 *
 * Environment (put local values in .env or .env.local, both git-ignored):
 *   HARNESS_CSMS_DIR      CSMS source tree (default: persisted value; HARNESS_BACKEND_DIR also read)
 *   HARNESS_CSMS_BIN      binary (default: persisted value, else
 *                         $HARNESS_CSMS_DIR/target/debug/$HARNESS_CSMS_BIN_NAME; HARNESS_BACKEND_BIN also read)
 *   HARNESS_CSMS_BIN_NAME binary name under target/debug (default csms)
 *   HARNESS_BUILD=1       run HARNESS_CSMS_BUILD_CMD (default `cargo build`) in HARNESS_CSMS_DIR first
 *   HARNESS_CSMS_ENV_FILE JSON object of extra environment variables for every instance
 *                         (default: csms.env.json in the harness root, if present; git-ignored).
 *                         Use it for whatever else your CSMS needs at startup (placeholders for
 *                         payment providers, object storage, public URLs, ...).
 *   HARNESS_DB_PREFIX     database name prefix (default csms_harness: csms_harness,
 *                         csms_harness_sp1, csms_harness_sp3, csms_harness_legacy)
 *   HARNESS_PG_URL        Postgres server URL without database, with the user and password of your
 *                         local dev Postgres (default postgres://localhost:55440, no credentials;
 *                         see .env.example)
 *   HARNESS_JWT_SECRET    JWT secret of the test instances (default: random, generated once and kept
 *                         in .runtime/jwt-secret so every instance of one deployment shares it)
 *   HARNESS_REDIS_URL     Redis URL without db (default redis://localhost:56379)
 *   HARNESS_INSTANCES     comma list, default "sp2,sp1,sp2-legacy,sp3,sp2-upgrade"; others already running
 *                         are kept (sp2-upgrade needs sp2 in the same list or already running)
 *   HARNESS_PKI_POOL      issuer-enabled operators per TLS instance (default 6, 0 disables)
 *   HARNESS_OWNERS        standing operator accounts for manual exploration (default 2)
 *   HARNESS_OCSP_PORT     port of the runner's local OCSP responder (default 18991)
 *
 * OCSP (ISO 15118 contract certificates, block C). The CSMS sends OCSP requests only to URLs its
 * deployment allow-lists per operator (OCPP_OCSP_CONFIG_PATH, read at startup). Every pool
 * operator is allow-listed for http://127.0.0.1:<HARNESS_OCSP_PORT>/ocsp/<operator id>; the
 * responder itself runs inside the runner while a case needs it (src/pki/ocsp.ts).
 */
import { execFileSync, execSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import {
  FIRMWARE_IMAGE,
  HARNESS_ROOT,
  RUNTIME_DIR,
  RUNTIME_ENV_FILE,
  type CsmsInstance,
  type InstanceName,
  type OwnerAccount,
  type PkiOwner,
  type RuntimeEnv,
  type RuntimeFirmware,
  type RuntimeOcsp,
  type RuntimePki,
  ocspResponderUrl,
} from '../src/csms/runtime.ts'
import { runPsql } from '../src/csms/psql.ts'

// No credentials in the default: put yours in HARNESS_PG_URL (.env, see .env.example).
const PG_URL = (process.env.HARNESS_PG_URL ?? 'postgres://localhost:55440').replace(/\/+$/, '')
const REDIS_URL = process.env.HARNESS_REDIS_URL ?? 'redis://localhost:56379'

/**
 * Writes a file only its owner can read (0o600): .runtime/env.json (operator passwords of the
 * test accounts) and .runtime/jwt-secret. The mode of writeFileSync applies only when the file
 * is created, so an existing file is narrowed as well.
 */
export function writePrivateFile(file: string, data: string): void {
  writeFileSync(file, data, { mode: 0o600 })
  chmodSync(file, 0o600)
}

let cachedJwtSecret: string | undefined
/**
 * JWT secret shared by every test instance (sp2-upgrade must accept sp2's tokens). Generated once
 * with randomBytes and kept in the git-ignored .runtime/, unless HARNESS_JWT_SECRET is set.
 */
function jwtSecret(): string {
  if (cachedJwtSecret) return cachedJwtSecret
  if (process.env.HARNESS_JWT_SECRET) return (cachedJwtSecret = process.env.HARNESS_JWT_SECRET)
  const file = join(RUNTIME_DIR, 'jwt-secret')
  if (existsSync(file)) {
    const stored = readFileSync(file, 'utf8').trim()
    if (stored) {
      try {
        chmodSync(file, 0o600)
      } catch {
        /* read-only checkout */
      }
      return (cachedJwtSecret = stored)
    }
  }
  cachedJwtSecret = randomBytes(32).toString('hex')
  try {
    mkdirSync(RUNTIME_DIR, { recursive: true, mode: 0o700 })
    writePrivateFile(file, cachedJwtSecret)
  } catch {
    /* read-only checkout: the secret lives for this process only */
  }
  return cachedJwtSecret
}

interface InstanceSpec {
  name: InstanceName
  securityProfile: 1 | 2 | 3
  apiPort: number
  ocppPort: number
  database: string
  redisDb: number
  tls: boolean
  /** Install the station client-certificate trust store (security profile 3). */
  clientCa?: boolean
  /** CSMS settings that differ from the shipped defaults. */
  extraEnv?: Record<string, string>
  /**
   * A second process of that instance's deployment: same database, Redis and JWT secret (so the
   * same stations, operators and tokens), its own listener. It is started after that instance,
   * with that instance's PKI pool and deployment files, and never registers a pool of its own.
   */
  sharesDeploymentWith?: InstanceName
}

const DB_PREFIX = process.env.HARNESS_DB_PREFIX ?? 'csms_harness'
const ALL_INSTANCES: readonly InstanceName[] = ['sp2', 'sp1', 'sp2-legacy', 'sp3', 'sp2-upgrade']
const PKI_POOL = Number(process.env.HARNESS_PKI_POOL ?? 6)
const FIRMWARE_PORT = Number(process.env.HARNESS_FIRMWARE_PORT ?? 18990)
const OCSP: RuntimeOcsp = { baseUrl: `http://127.0.0.1:${Number(process.env.HARNESS_OCSP_PORT ?? 18991)}/ocsp`, stationContractBinding: true }

export const SPECS: Record<InstanceName, InstanceSpec> = {
  'sp2-legacy': {
    name: 'sp2-legacy',
    securityProfile: 2,
    apiPort: Number(process.env.HARNESS_SP2L_API_PORT ?? 18321),
    ocppPort: Number(process.env.HARNESS_SP2L_OCPP_PORT ?? 18921),
    database: process.env.HARNESS_SP2L_DB ?? `${DB_PREFIX}_legacy`,
    redisDb: 12,
    tls: true,
    extraEnv: { ENABLE_LEGACY_PLATFORM_PAYMENTS: 'true' },
  },
  sp2: {
    name: 'sp2',
    securityProfile: 2,
    apiPort: Number(process.env.HARNESS_SP2_API_PORT ?? 18301),
    ocppPort: Number(process.env.HARNESS_SP2_OCPP_PORT ?? 18901),
    database: process.env.HARNESS_SP2_DB ?? DB_PREFIX,
    redisDb: 14,
    tls: true,
  },
  sp1: {
    name: 'sp1',
    securityProfile: 1,
    apiPort: Number(process.env.HARNESS_SP1_API_PORT ?? 18311),
    ocppPort: Number(process.env.HARNESS_SP1_OCPP_PORT ?? 18911),
    database: process.env.HARNESS_SP1_DB ?? `${DB_PREFIX}_sp1`,
    redisDb: 13,
    tls: false,
  },
  sp3: {
    name: 'sp3',
    securityProfile: 3,
    apiPort: Number(process.env.HARNESS_SP3_API_PORT ?? 18331),
    ocppPort: Number(process.env.HARNESS_SP3_OCPP_PORT ?? 18931),
    database: process.env.HARNESS_SP3_DB ?? `${DB_PREFIX}_sp3`,
    redisDb: 11,
    tls: true,
    clientCa: true,
  },
  'sp2-upgrade': {
    name: 'sp2-upgrade',
    securityProfile: 3,
    apiPort: Number(process.env.HARNESS_SP2U_API_PORT ?? 18341),
    ocppPort: Number(process.env.HARNESS_SP2U_OCPP_PORT ?? 18941),
    database: process.env.HARNESS_SP2_DB ?? DB_PREFIX,
    redisDb: 14,
    tls: true,
    clientCa: true,
    sharesDeploymentWith: 'sp2',
  },
}

function log(message: string): void {
  process.stdout.write(`[backend] ${message}\n`)
}

function readPersisted(): RuntimeEnv | null {
  if (!existsSync(RUNTIME_ENV_FILE)) return null
  try {
    return JSON.parse(readFileSync(RUNTIME_ENV_FILE, 'utf8')) as RuntimeEnv
  } catch {
    return null
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function healthy(apiUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(2000) })
    return response.ok
  } catch {
    return false
  }
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const socket = createConnection({ host: '127.0.0.1', port })
    const done = (value: boolean) => {
      socket.destroy()
      resolvePromise(value)
    }
    socket.setTimeout(1000, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

function psql(database: string, sql: string): string {
  return runPsql(`${PG_URL}/${database}`, sql)
}

function ensureDatabase(name: string): void {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Unsafe database name: ${name}`)
  const exists = psql('postgres', `SELECT 1 FROM pg_database WHERE datname='${name}'`)
  if (exists !== '1') {
    log(`creating database ${name}`)
    psql('postgres', `CREATE DATABASE ${name}`)
  }
}

export interface Certs extends RuntimePki {
  caCert: string
  serverCert: string
  serverKey: string
  serverEcCert: string
  serverEcKey: string
}

function ensureCerts(): Certs {
  const dir = join(RUNTIME_DIR, 'certs')
  const caCert = join(dir, 'ca.crt')
  const caKey = join(dir, 'ca.key')
  const serverCert = join(dir, 'server.crt')
  const serverKey = join(dir, 'server.key')
  const serverEcCert = join(dir, 'server-ec.crt')
  const serverEcKey = join(dir, 'server-ec.key')
  mkdirSync(dir, { recursive: true })
  const run = (args: string[]) => execFileSync('openssl', args, { stdio: 'ignore' })
  const ext = join(dir, 'server.ext')
  if (!(existsSync(caCert) && existsSync(serverCert) && existsSync(serverKey))) {
    log('generating test CA and CSMS server certificate')
    run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825', '-subj',
      '/CN=OCPP Harness Test CA/O=OCPP Harness', '-keyout', caKey, '-out', caCert,
      '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign'])
    const csr = join(dir, 'server.csr')
    writeFileSync(ext, [
      'basicConstraints=CA:FALSE',
      'keyUsage=critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '',
    ].join('\n'))
    run(['req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost/O=OCPP Harness',
      '-keyout', serverKey, '-out', csr])
    run(['x509', '-req', '-in', csr, '-CA', caCert, '-CAkey', caKey, '-CAcreateserial', '-days', '825',
      '-extfile', ext, '-out', serverCert])
  }
  if (!(existsSync(serverEcCert) && existsSync(serverEcKey))) {
    // Second server identity (ECDSA P-256) so the TLS_ECDHE_ECDSA_* suites can be negotiated.
    log('generating ECDSA CSMS server certificate')
    writeFileSync(join(dir, 'server-ec.ext'), [
      'basicConstraints=CA:FALSE',
      'keyUsage=critical,digitalSignature',
      'extendedKeyUsage=serverAuth',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '',
    ].join('\n'))
    run(['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', serverEcKey])
    run(['req', '-new', '-key', serverEcKey, '-subj', '/CN=localhost/O=OCPP Harness', '-out', join(dir, 'server-ec.csr')])
    run(['x509', '-req', '-in', join(dir, 'server-ec.csr'), '-CA', caCert, '-CAkey', caKey, '-CAcreateserial', '-days', '825',
      '-sha256', '-extfile', join(dir, 'server-ec.ext'), '-out', serverEcCert])
  }
  const root = (name: string, commonName: string) => {
    const cert = join(dir, `${name}.crt`)
    const key = join(dir, `${name}.key`)
    if (!(existsSync(cert) && existsSync(key))) {
      log(`generating ${commonName}`)
      run(['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', key])
      run(['req', '-x509', '-new', '-key', key, '-sha256', '-days', '3650', '-subj', `/CN=${commonName}/O=OCPP Harness`,
        '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign', '-out', cert])
    }
    return { cert, key }
  }
  const station = root('station-ca', 'OCPP Harness Station CA')
  const v2g = root('v2g-ca', 'OCPP Harness V2G CA')
  return {
    caCert, serverCert, serverKey, serverEcCert, serverEcKey,
    stationCaCert: station.cert, stationCaKey: station.key, v2gCaCert: v2g.cert, v2gCaKey: v2g.key,
  }
}

function pkiConfigFile(name: InstanceName): string {
  return join(RUNTIME_DIR, `pki-${name}.json`)
}

/** OCPP_PKI_CONFIG_PATH content: a ChargingStation and a V2G issuer for every pool operator. */
function writePkiConfig(name: InstanceName, pool: PkiOwner[], certs: Certs): string {
  const file = pkiConfigFile(name)
  const issuers = pool.flatMap((owner) => [
    { owner_id: owner.userId, ca_certificate_path: certs.stationCaCert, ca_private_key_path: certs.stationCaKey, validity_days: 365, certificate_purpose: 'ChargingStation' },
    { owner_id: owner.userId, ca_certificate_path: certs.v2gCaCert, ca_private_key_path: certs.v2gCaKey, validity_days: 365, certificate_purpose: 'V2G' },
  ])
  writeFileSync(file, JSON.stringify(issuers, null, 2))
  return file
}

function ocspConfigFile(name: InstanceName): string {
  return join(RUNTIME_DIR, `ocsp-${name}.json`)
}

/**
 * OCPP_OCSP_CONFIG_PATH content: each pool operator may reach only its own path of the local
 * responder, and opts in to `trust_station_contract_binding` (the CSMS accepts the station's
 * local eMAID binding of a contract certificate it only knows by CertID, C07 "Online - Local";
 * default off in the product). Cases that rely on it declare it as an extra manual action
 * (`t.csms.stationContractBinding()`).
 */
export function ocspAllowList(pool: PkiOwner[], baseUrl: string): Array<{ owner_id: string; allowed_urls: string[]; trust_station_contract_binding: boolean }> {
  return pool.map((owner) => ({ owner_id: owner.userId, allowed_urls: [ocspResponderUrl(baseUrl, owner.userId)], trust_station_contract_binding: true }))
}

function writeOcspConfig(name: InstanceName, pool: PkiOwner[]): string {
  const file = ocspConfigFile(name)
  writeFileSync(file, JSON.stringify(ocspAllowList(pool, OCSP.baseUrl), null, 2))
  return file
}

function firmwareConfigFile(name: InstanceName): string {
  return join(RUNTIME_DIR, `firmware-${name}.json`)
}

/** OCPP_FIRMWARE_CONFIG_PATH content: the local firmware source for every pool operator. */
function writeFirmwareConfig(name: InstanceName, pool: PkiOwner[], firmware: RuntimeFirmware): string {
  const file = firmwareConfigFile(name)
  writeFileSync(file, JSON.stringify(pool.map((owner) => ({ owner_id: owner.userId, allowed_urls: [firmware.sourceUrl] })), null, 2))
  return file
}

async function firmwareSourceServes(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return response.ok && (await response.text()) === FIRMWARE_IMAGE
  } catch {
    return false
  }
}

/** `serve-firmware <dir> <port>`: the detached local firmware source (GET/HEAD of files in dir). */
function serveFirmware(dir: string, port: number): void {
  createServer((request, response) => {
    const name = (request.url ?? '/').split('?')[0].replace(/^\/+/, '')
    if (!/^[A-Za-z0-9._-]+$/.test(name) || !['GET', 'HEAD'].includes(request.method ?? '') || !existsSync(join(dir, name))) {
      response.writeHead(404).end()
      return
    }
    const body = readFileSync(join(dir, name))
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length })
    response.end(request.method === 'HEAD' ? undefined : body)
  }).listen(port, '127.0.0.1')
}

async function ensureFirmwareSource(previous?: RuntimeFirmware): Promise<RuntimeFirmware> {
  const dir = join(RUNTIME_DIR, 'firmware', 'source')
  mkdirSync(dir, { recursive: true })
  const imagePath = join(dir, 'firmware.bin')
  writeFileSync(imagePath, FIRMWARE_IMAGE)
  const sourceUrl = `http://127.0.0.1:${FIRMWARE_PORT}/firmware.bin`
  if (previous && previous.sourceUrl === sourceUrl && alive(previous.pid) && await firmwareSourceServes(sourceUrl)) {
    return previous
  }
  if (await portOpen(FIRMWARE_PORT)) throw new Error(`firmware source: port ${FIRMWARE_PORT} is already in use by another process`)
  const logFile = join(RUNTIME_DIR, 'logs', 'firmware-source.log')
  mkdirSync(dirname(logFile), { recursive: true })
  const out = openSync(logFile, 'a')
  const child = spawn(process.execPath, [new URL(import.meta.url).pathname, 'serve-firmware', dir, String(FIRMWARE_PORT)], {
    detached: true,
    stdio: ['ignore', out, out],
  })
  closeSync(out)
  child.unref()
  if (!child.pid) throw new Error('firmware source: failed to spawn')
  const deadline = Date.now() + 10_000
  while (!(await firmwareSourceServes(sourceUrl))) {
    if (Date.now() > deadline) throw new Error(`firmware source did not start, see ${logFile}`)
    await new Promise((r) => setTimeout(r, 200))
  }
  log(`firmware source: up (pid ${child.pid}) ${sourceUrl}`)
  return { sourceUrl, pid: child.pid, imagePath }
}

/** dotenvy walks up from the cwd looking for `.env`; never let a real one leak into the test CSMS. */
function safeWorkingDirectory(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `csms-harness-${name}-`))
  let current = resolve(dir)
  for (;;) {
    if (existsSync(join(current, '.env'))) {
      throw new Error(`Refusing to start: a .env file exists in ${current} and would be loaded by the backend`)
    }
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  return dir
}

let cachedExtraEnv: Record<string, string> | undefined
/**
 * Extra environment of every CSMS instance: a JSON object of strings in HARNESS_CSMS_ENV_FILE
 * (default csms.env.json in the harness root, git-ignored). Missing file = no extra variables.
 */
function extraCsmsEnv(): Record<string, string> {
  if (cachedExtraEnv) return cachedExtraEnv
  const file = resolve(HARNESS_ROOT, process.env.HARNESS_CSMS_ENV_FILE ?? 'csms.env.json')
  if (!existsSync(file)) return (cachedExtraEnv = {})
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${file} must be a JSON object of environment variables`)
  }
  cachedExtraEnv = Object.fromEntries(Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [k, String(v)]))
  return cachedExtraEnv
}

/** Deployment files read by the CSMS at startup (per-operator issuers, firmware sources, OCSP responders). */
export interface InstanceConfigs {
  pki?: string
  firmware?: string
  ocsp?: string
}

export function backendEnvironment(spec: InstanceSpec, certs: Certs, configs: InstanceConfigs): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    RUST_LOG: process.env.HARNESS_RUST_LOG ?? 'info,tower_http=warn',
    RUST_BACKTRACE: '1',
    NO_COLOR: '1',
    HOST: '127.0.0.1',
    PORT: String(spec.apiPort),
    DATABASE_URL: `${PG_URL}/${spec.database}`,
    DATABASE_MAX_CONNECTIONS: '20',
    REDIS_URL: `${REDIS_URL}/${spec.redisDb}`,
    // Random per checkout (HARNESS_JWT_SECRET overrides it); never a fixed value in the code.
    JWT_SECRET: jwtSecret(),
    JWT_EXPIRY_HOURS: '168',
    WEB_APP_URL: 'https://harness.csms.test',
    // Extra startup variables of your CSMS (HARNESS_CSMS_ENV_FILE); the ones below win over them.
    ...extraCsmsEnv(),
    OCPP_HOST: '127.0.0.1',
    OCPP_PORT: String(spec.ocppPort),
    OCPP_PUBLIC_URL: `${spec.tls ? 'wss' : 'ws'}://localhost:${spec.ocppPort}`,
    OCPP_TLS_ENABLED: spec.tls ? 'true' : 'false',
    // The harness is the only client and stands where the product's reverse proxy would be:
    // it presents one forwarded client address per test operator (auth rate limit is per address).
    TRUSTED_PROXY_IPS: '127.0.0.1',
  }
  if (spec.tls) {
    env.OCPP_TLS_CERT_PATH = certs.serverCert
    env.OCPP_TLS_KEY_PATH = certs.serverKey
    env.OCPP_TLS_ALTERNATE_CERT_PATH = certs.serverEcCert
    env.OCPP_TLS_ALTERNATE_KEY_PATH = certs.serverEcKey
  }
  if (spec.clientCa) env.OCPP_TLS_CLIENT_CA_PATH = certs.stationCaCert
  if (configs.pki) env.OCPP_PKI_CONFIG_PATH = configs.pki
  // Verified firmware artifacts, served by the instance itself (/api/firmware/artifacts/{id}).
  env.OCPP_FIRMWARE_STORAGE_DIR = resolve(RUNTIME_DIR, 'firmware', `artifacts-${spec.name}`)
  env.OCPP_FIRMWARE_PUBLIC_URL = `http://127.0.0.1:${spec.apiPort}/api/firmware`
  if (configs.firmware) env.OCPP_FIRMWARE_CONFIG_PATH = configs.firmware
  if (configs.ocsp) env.OCPP_OCSP_CONFIG_PATH = configs.ocsp
  Object.assign(env, spec.extraEnv ?? {})
  // Anything the caller wants to add or override for the CSMS itself: HARNESS_CSMS_<VAR>=value.
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('HARNESS_CSMS_') && value !== undefined) env[key.slice('HARNESS_CSMS_'.length)] = value
  }
  return env
}

async function startInstance(
  spec: InstanceSpec,
  bin: string,
  certs: Certs,
  configs: InstanceConfigs,
): Promise<CsmsInstance> {
  const apiUrl = `http://127.0.0.1:${spec.apiPort}`
  const logFile = join(RUNTIME_DIR, 'logs', `${spec.name}.log`)
  mkdirSync(dirname(logFile), { recursive: true })
  ensureDatabase(spec.database)
  const env = backendEnvironment(spec, certs, configs)
  const cwd = safeWorkingDirectory(spec.name)

  log(`${spec.name}: migrating ${spec.database}`)
  execFileSync(bin, ['migrate'], { env, cwd, stdio: ['ignore', 'ignore', 'pipe'] })

  if (await portOpen(spec.apiPort) || await portOpen(spec.ocppPort)) {
    throw new Error(`${spec.name}: port ${spec.apiPort} or ${spec.ocppPort} is already in use by another process`)
  }
  const out = openSync(logFile, 'a')
  const child = spawn(bin, [], { env, cwd, detached: true, stdio: ['ignore', out, out] })
  closeSync(out)
  child.unref()
  if (!child.pid) throw new Error(`${spec.name}: failed to spawn ${bin}`)
  writeFileSync(join(RUNTIME_DIR, `${spec.name}.pid`), String(child.pid))

  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    if (!alive(child.pid)) {
      throw new Error(`${spec.name}: backend exited during startup, see ${logFile}`)
    }
    if (await healthy(apiUrl) && await portOpen(spec.ocppPort)) {
      log(`${spec.name}: up (pid ${child.pid}) api ${apiUrl} ocpp ${spec.tls ? 'wss' : 'ws'}://localhost:${spec.ocppPort}`)
      return {
        name: spec.name,
        securityProfile: spec.securityProfile,
        apiUrl,
        wsUrl: `${spec.tls ? 'wss' : 'ws'}://localhost:${spec.ocppPort}`,
        caCertPath: spec.tls ? certs.caCert : undefined,
        databaseUrl: `${PG_URL}/${spec.database}`,
        redisUrl: `${REDIS_URL}/${spec.redisDb}`,
        pid: child.pid,
        logFile,
      }
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`${spec.name}: backend did not become healthy in 90 s, see ${logFile}`)
}

async function seedOwner(instance: CsmsInstance, owner: OwnerAccount): Promise<string> {
  const login = async () =>
    fetch(`${instance.apiUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: owner.email, password: owner.password }),
    })
  const userId = async (r: Response) => ((await r.json()) as { user: { id: string } }).user.id
  let response = await login()
  if (response.ok) return userId(response)
  const register = await fetch(`${instance.apiUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: owner.email,
      password: owner.password,
      first_name: 'Harness',
      last_name: 'Operator',
      role: 'charger_owner',
    }),
  })
  if (!register.ok && register.status !== 409) {
    throw new Error(`${instance.name}: register ${owner.email} failed: ${register.status} ${await register.text()}`)
  }
  const database = instance.databaseUrl.split('/').pop() as string
  // The product requires e-mail verification through a mailed code; the test CSMS has no mailbox.
  psql(database, `UPDATE users SET email_verified=true WHERE lower(email)=lower('${owner.email.replace(/'/g, "''")}')`)
  response = await login()
  if (!response.ok) {
    throw new Error(`${instance.name}: login ${owner.email} failed after seeding: ${response.status} ${await response.text()}`)
  }
  return userId(response)
}

async function stopPid(pid: number): Promise<void> {
  if (!pid || !alive(pid)) return
  process.kill(pid, 'SIGTERM')
  const deadline = Date.now() + 20_000
  while (alive(pid) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 250))
  if (alive(pid)) process.kill(pid, 'SIGKILL')
}

async function up(): Promise<void> {
  mkdirSync(RUNTIME_DIR, { recursive: true })
  const persisted = readPersisted()
  const dirSetting = process.env.HARNESS_CSMS_DIR ?? process.env.HARNESS_BACKEND_DIR
  const binSetting = process.env.HARNESS_CSMS_BIN ?? process.env.HARNESS_BACKEND_BIN
  const configuredDir = dirSetting ?? persisted?.backendDir
  if (!configuredDir && !binSetting) {
    throw new Error('No CSMS configured: set HARNESS_CSMS_BIN (and HARNESS_CSMS_DIR to build it) in .env or .env.local')
  }
  const backendDir = resolve(configuredDir ?? dirname(binSetting as string))
  const backendBin = resolve(
    binSetting ??
      (dirSetting ? undefined : persisted?.backendBin) ??
      join(backendDir, 'target', 'debug', process.env.HARNESS_CSMS_BIN_NAME ?? 'csms'),
  )
  if (process.env.HARNESS_BUILD === '1') {
    const command = process.env.HARNESS_CSMS_BUILD_CMD ?? 'cargo build'
    log(`building the CSMS in ${backendDir}: ${command}`)
    execSync(command, {
      cwd: backendDir,
      stdio: 'inherit',
      env: { ...process.env, CARGO_TARGET_DIR: join(backendDir, 'target') },
    })
  }
  if (!existsSync(backendBin)) {
    throw new Error(`CSMS binary not found: ${backendBin}. Build it, set HARNESS_CSMS_BIN, or run with HARNESS_BUILD=1`)
  }

  const names = (process.env.HARNESS_INSTANCES ?? ALL_INSTANCES.join(',')).split(',').map((n) => n.trim()) as InstanceName[]
  const certs = ensureCerts()
  const firmware = await ensureFirmwareSource(persisted?.firmware)
  // A couple of standing operator accounts for manual exploration (curl, the web dashboard).
  // Test cases never use them: the runner registers a fresh operator per case. They are
  // test-only and live in .runtime/env.json (git-ignored).
  const owners: OwnerAccount[] = [...(persisted?.owners ?? [])]
  for (let index = owners.length; index < Number(process.env.HARNESS_OWNERS ?? 2); index++) {
    owners.push({ email: `harness-operator-${index + 1}@harness.csms.test`, password: `Hx-${randomBytes(12).toString('hex')}` })
  }

  const env: RuntimeEnv = {
    backendDir,
    backendBin,
    startedAt: new Date().toISOString(),
    instances: {},
    owners,
    pkiPools: persisted?.pkiPools,
    firmware,
    ocsp: OCSP,
    pki: { stationCaCert: certs.stationCaCert, stationCaKey: certs.stationCaKey, v2gCaCert: certs.v2gCaCert, v2gCaKey: certs.v2gCaKey },
  }
  // Instances not named this time but still running stay in the runtime file.
  for (const [name, previous] of Object.entries(persisted?.instances ?? {}) as Array<[InstanceName, CsmsInstance]>) {
    if (!names.includes(name) && alive(previous.pid) && await healthy(previous.apiUrl)) env.instances[name] = previous
  }
  for (const name of names) {
    const spec = SPECS[name]
    if (!spec) throw new Error(`Unknown instance ${name}`)
    const previous = persisted?.instances?.[name]
    if (spec.sharesDeploymentWith) {
      env.instances[name] = await startSharedProcess(spec, spec.sharesDeploymentWith, env, previous, backendBin, certs, firmware)
      continue
    }
    const knownPool = previous?.pkiOwners ?? persisted?.pkiPools?.[name] ?? []
    const configured = knownPool.length > 0 && existsSync(pkiConfigFile(name)) ? pkiConfigFile(name) : undefined
    const configs: InstanceConfigs = configured
      ? { pki: configured, firmware: writeFirmwareConfig(name, knownPool, firmware), ocsp: writeOcspConfig(name, knownPool) }
      : {}
    let instance: CsmsInstance
    if (previous && alive(previous.pid) && await healthy(previous.apiUrl)) {
      log(`${name}: already running (pid ${previous.pid}), reusing`)
      instance = previous
      env.startedAt = persisted?.startedAt ?? env.startedAt
    } else {
      instance = await startInstance(spec, backendBin, certs, configs)
      if (configured) instance.pkiOwners = knownPool
    }
    for (const owner of owners) await seedOwner(instance, owner)
    if (spec.tls && PKI_POOL > 0 && (instance.pkiOwners?.length ?? 0) < PKI_POOL) {
      const pool: PkiOwner[] = [...(instance.pkiOwners ?? [])]
      for (let index = pool.length; index < PKI_POOL; index++) {
        const account = { email: `harness-pki-${name}-${index + 1}@harness.csms.test`, password: `Hx-${randomBytes(12).toString('hex')}` }
        pool.push({ ...account, userId: await seedOwner(instance, account) })
      }
      const file = writePkiConfig(name, pool, certs)
      log(`${name}: restarting with a certificate issuer, the firmware source and the OCSP responder for ${pool.length} pool operators (${file})`)
      await stopPid(instance.pid)
      instance = await startInstance(spec, backendBin, certs, {
        pki: file,
        firmware: writeFirmwareConfig(name, pool, firmware),
        ocsp: writeOcspConfig(name, pool),
      })
      instance.pkiOwners = pool
    }
    env.instances[name] = instance
    if (instance.pkiOwners?.length) env.pkiPools = { ...(env.pkiPools ?? {}), [name]: instance.pkiOwners }
  }
  writePrivateFile(RUNTIME_ENV_FILE, JSON.stringify(env, null, 2))
  log(`runtime written to ${RUNTIME_ENV_FILE}`)
}

/**
 * Starts (or reuses) the second process of `primary`'s deployment, configured exactly like the
 * primary (same PKI pool, firmware source and OCSP allow-list), after the primary is up.
 */
async function startSharedProcess(
  spec: InstanceSpec,
  primaryName: InstanceName,
  env: RuntimeEnv,
  previous: CsmsInstance | undefined,
  bin: string,
  certs: Certs,
  firmware: RuntimeFirmware,
): Promise<CsmsInstance> {
  const primary = env.instances[primaryName]
  if (!primary) throw new Error(`${spec.name}: start ${primaryName} too (it shares ${primaryName}'s deployment)`)
  const pool = primary.pkiOwners ?? []
  const samePool = (previous?.pkiOwners ?? []).map((o) => o.userId).join() === pool.map((o) => o.userId).join()
  if (previous && samePool && alive(previous.pid) && await healthy(previous.apiUrl)) {
    log(`${spec.name}: already running (pid ${previous.pid}), reusing`)
    return previous
  }
  if (previous?.pid && alive(previous.pid)) await stopPid(previous.pid)
  const configs: InstanceConfigs = pool.length > 0
    ? { pki: writePkiConfig(spec.name, pool, certs), firmware: writeFirmwareConfig(spec.name, pool, firmware), ocsp: writeOcspConfig(spec.name, pool) }
    : {}
  const instance = await startInstance(spec, bin, certs, configs)
  instance.pkiOwners = pool
  instance.sharesDeploymentWith = primaryName
  return instance
}

async function down(): Promise<void> {
  const persisted = readPersisted()
  for (const name of ALL_INSTANCES) {
    const pidFile = join(RUNTIME_DIR, `${name}.pid`)
    const pid = persisted?.instances?.[name]?.pid ?? (existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : 0)
    if (pid && alive(pid)) {
      await stopPid(pid)
      log(`${name}: stopped (pid ${pid})`)
    } else {
      log(`${name}: not running`)
    }
    rmSync(pidFile, { force: true })
  }
  if (persisted?.firmware?.pid && alive(persisted.firmware.pid)) {
    await stopPid(persisted.firmware.pid)
    log(`firmware source: stopped (pid ${persisted.firmware.pid})`)
  }
  if (persisted) {
    // Keep the PKI pool accounts: their databases survive, so the next `up` reuses them.
    const pkiPools = { ...(persisted.pkiPools ?? {}) }
    for (const [name, instance] of Object.entries(persisted.instances ?? {})) {
      if (instance?.pkiOwners?.length) pkiPools[name as InstanceName] = instance.pkiOwners
    }
    writePrivateFile(RUNTIME_ENV_FILE, JSON.stringify({ ...persisted, instances: {}, pkiPools, firmware: undefined }, null, 2))
  }
}

async function status(): Promise<number> {
  const persisted = readPersisted()
  if (!persisted) {
    log('no runtime file; backend was never started')
    return 1
  }
  let code = 0
  log(`backend dir: ${persisted.backendDir}`)
  for (const name of ALL_INSTANCES) {
    const instance = persisted.instances[name]
    if (!instance) {
      log(`${name}: not started`)
      code = 1
      continue
    }
    const ok = alive(instance.pid) && await healthy(instance.apiUrl)
    log(`${name}: ${ok ? 'healthy' : 'DOWN'} pid=${instance.pid} api=${instance.apiUrl} ocpp=${instance.wsUrl} log=${instance.logFile}`)
    if (!ok) code = 1
  }
  return code
}

async function main(command: string): Promise<void> {
  try {
    if (command === 'serve-firmware') serveFirmware(process.argv[3], Number(process.argv[4]))
    else if (command === 'up') await up()
    else if (command === 'down') await down()
    else if (command === 'restart') {
      await down()
      await up()
    } else if (command === 'status') process.exitCode = await status()
    else {
      process.stderr.write('Usage: node scripts/backend.ts up|down|status|restart\n')
      process.exitCode = 2
    }
  } catch (error) {
    process.stderr.write(`[backend] ERROR: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}

// Importing the module (tests) must not start or stop anything.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv[2] ?? 'status')
}
