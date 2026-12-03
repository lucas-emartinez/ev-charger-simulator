/**
 * psql invocation that keeps the database password out of argv and out of error messages.
 *
 * `execFileSync` puts the whole command line in the Error it throws ("Command failed: psql
 * postgres://user:password@host/db ..."), and that message ends up as a case's reason in every
 * report. The password travels in PGPASSWORD instead, and any URL left in the error is redacted.
 */
import { execFileSync } from 'node:child_process'
import { redactText } from '../redact.ts'

/** Connection URL without the password, plus the password (if any) for PGPASSWORD. */
export function splitPassword(databaseUrl: string): { url: string; password?: string } {
  try {
    const parsed = new URL(databaseUrl)
    if (!parsed.password) return { url: databaseUrl }
    const password = decodeURIComponent(parsed.password)
    parsed.password = ''
    return { url: parsed.toString(), password }
  } catch {
    return { url: databaseUrl }
  }
}

export function runPsql(databaseUrl: string, statement: string): string {
  const { url, password } = splitPassword(databaseUrl)
  try {
    return execFileSync('psql', [url, '-XAt', '-v', 'ON_ERROR_STOP=1', '-c', statement], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: password === undefined ? process.env : { ...process.env, PGPASSWORD: password },
    }).trim()
  } catch (error) {
    const stderr = (error as { stderr?: unknown }).stderr
    const detail = typeof stderr === 'string' && stderr.trim() ? stderr.trim() : error instanceof Error ? error.message : String(error)
    throw new Error(`psql failed: ${redactText(detail)}`)
  }
}
