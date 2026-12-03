/**
 * App state files (Node only, no Electron imports so it can be unit tested).
 *
 * The renderer's persisted stores live in <userData>/state, apart from the
 * charger configs the user saves by name in <userData>/configs. Older builds
 * wrote the store file into configs/, where it showed up as a "saved config"
 * and a config saved under the same name overwrote the whole app state. The
 * first load moves such a file into state/ instead of ignoring it.
 *
 * Writes go to a temporary file first and are renamed into place, so a crash
 * in the middle of a write leaves the previous state readable.
 *
 * The state holds the charger Basic Auth passwords (ChargerConfig.authPassword)
 * and the AuthorizationKey / BasicAuthPassword values of the device model. With
 * a cipher (Electron safeStorage: Keychain, DPAPI or libsecret) every state file
 * is written encrypted, so those secrets are never plain text on disk. Files an
 * older build wrote in plain JSON are still read and get encrypted on the next
 * save. Without a cipher (no OS keyring) the files stay plain JSON.
 */

import { promises as fs } from 'fs'
import path from 'path'

/** Store files the renderer persists. These names are never user configs. */
export const STATE_FILES = ['instances-state.json', 'device-config.json'] as const

export function isStateFile(filename: string): boolean {
  return (STATE_FILES as readonly string[]).includes(path.basename(filename))
}

function safeName(filename: string): string {
  const name = path.basename(filename)
  if (!name || name === '.' || name === '..') throw new Error('Invalid file name')
  return name
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

/** Write a file atomically: temp file in the same directory, then rename. */
export async function writeFileAtomic(filePath: string, data: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.writeFile(tmp, data, 'utf-8')
    await fs.rename(tmp, filePath)
  } catch (error) {
    await fs.rm(tmp, { force: true })
    throw error
  }
}

/** Encryption at rest for state files (Electron safeStorage in the app). */
export interface StateCipher {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(encrypted: Buffer): string
}

/** Prefix of an encrypted state file; never valid JSON, so it cannot be mistaken for one. */
export const ENCRYPTED_PREFIX = 'ocpp-sim-enc:v1:'

export class StateStore {
  constructor(
    private readonly stateDir: string,
    /** Directory older builds wrote the store files into */
    private readonly legacyDir: string,
    private readonly cipher?: StateCipher,
  ) {}

  private encode(data: string): string {
    if (!this.cipher?.isAvailable()) return data
    return ENCRYPTED_PREFIX + this.cipher.encrypt(data).toString('base64')
  }

  private decode(stored: string): string {
    if (!stored.startsWith(ENCRYPTED_PREFIX)) return stored
    if (!this.cipher?.isAvailable()) throw new Error('State file is encrypted and the OS keyring is not available')
    return this.cipher.decrypt(Buffer.from(stored.slice(ENCRYPTED_PREFIX.length), 'base64'))
  }

  private statePath(filename: string): string {
    return path.join(this.stateDir, safeName(filename))
  }

  /**
   * Move a store file left in the legacy directory by an older build into
   * the state directory. Returns true when a file was migrated.
   */
  async migrate(filename: string): Promise<boolean> {
    const name = safeName(filename)
    const target = this.statePath(name)
    const legacy = path.join(this.legacyDir, name)
    if (await exists(target) || !(await exists(legacy))) return false
    const data = await fs.readFile(legacy, 'utf-8')
    await writeFileAtomic(target, data)
    await fs.rm(legacy, { force: true })
    return true
  }

  async load(filename: string): Promise<string | null> {
    await this.migrate(filename)
    try {
      return this.decode(await fs.readFile(this.statePath(filename), 'utf-8'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  async save(filename: string, data: string): Promise<void> {
    await writeFileAtomic(this.statePath(filename), this.encode(data))
  }

  async remove(filename: string): Promise<void> {
    await fs.rm(this.statePath(filename), { force: true })
  }
}
