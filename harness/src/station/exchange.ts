/**
 * Chronological record of everything a test case exchanged with the CSMS: OCPP frames in both
 * directions, connection events and the REST calls used for operator ("manual") steps.
 * It is the evidence attached to every verdict.
 *
 * Every entry is redacted on the way in (see ../redact.ts): passwords, AuthorizationKey /
 * BasicAuthPassword values, tokens, Authorization headers, PEM blocks and URL credentials never
 * reach the reports or the console.
 */
import { redact, redactText } from '../redact.ts'

export type ExchangeKind = 'CALL' | 'CALLRESULT' | 'CALLERROR' | 'CONNECT' | 'CLOSE' | 'REST' | 'OCSP' | 'NOTE' | 'INVALID'
export type ExchangeDirection = 'CS->CSMS' | 'CSMS->CS' | 'OPERATOR->CSMS' | 'CSMS->OPERATOR' | 'CSMS->OCSP' | 'OCSP->CSMS' | '-'

export interface ExchangeEntry {
  at: string
  station?: string
  direction: ExchangeDirection
  kind: ExchangeKind
  step?: number | string
  action?: string
  messageId?: string
  /** Parsed payload, or the raw text when it could not be parsed. */
  body?: unknown
  note?: string
}

export class ExchangeLog {
  readonly entries: ExchangeEntry[] = []
  /** Step of the official script currently being executed; stamped on every entry. */
  currentStep: number | string | undefined

  add(entry: Omit<ExchangeEntry, 'at' | 'step'> & { step?: number | string }): void {
    const safe = { ...entry }
    if (safe.body !== undefined) safe.body = redact(safe.body)
    if (safe.note !== undefined) safe.note = redactText(safe.note)
    this.entries.push({ at: new Date().toISOString(), step: entry.step ?? this.currentStep, ...safe })
  }

  note(note: string, station?: string): void {
    this.add({ direction: '-', kind: 'NOTE', note, station })
  }

  /** Compact one-line-per-message rendering for Markdown / JUnit output. */
  render(limit = 200): string {
    const lines = this.entries.slice(-limit).map((entry) => {
      const step = entry.step !== undefined ? `[step ${entry.step}] ` : ''
      const head = `${entry.at.slice(11, 23)} ${step}${entry.direction} ${entry.kind}${entry.action ? ` ${entry.action}` : ''}`
      const body = entry.body !== undefined ? ` ${typeof entry.body === 'string' ? entry.body : JSON.stringify(entry.body)}` : ''
      const note = entry.note ? ` (${entry.note})` : ''
      const text = `${head}${body}${note}`
      return text.length > 1200 ? `${text.slice(0, 1200)}…` : text
    })
    if (this.entries.length > limit) lines.unshift(`… ${this.entries.length - limit} earlier entries omitted`)
    return lines.join('\n')
  }
}
