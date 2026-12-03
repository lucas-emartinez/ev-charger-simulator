/**
 * Verdict vocabulary of the harness. A case ends in exactly one of these.
 *
 *  PASS             every scripted step and tool validation held.
 *  FAIL             the CSMS deviated: wrong field, schema violation, missing or late message.
 *  BLOCKED          the scenario cannot be driven: the CSMS lacks the capability or there is no
 *                   operator endpoint for a manual step. `capability` names what is missing.
 *  NOT_AUTOMATABLE  needs something a headless harness cannot provide (real PKI, EV, hardware).
 *  ERROR            the harness itself misbehaved (bug, invalid outgoing message, infrastructure).
 *                   Never to be read as a CSMS result.
 *  NOT_IMPLEMENTED  the case is in the catalog but has no script yet.
 */
export type Verdict = 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT_AUTOMATABLE' | 'ERROR' | 'NOT_IMPLEMENTED'

export interface FailureDetail {
  step?: number | string
  message: string
  expected?: unknown
  received?: unknown
}

export class FailError extends Error {
  readonly detail: FailureDetail
  constructor(detail: FailureDetail) {
    super(detail.message)
    this.name = 'FailError'
    this.detail = detail
  }
}

export class BlockedError extends Error {
  readonly capability: string
  readonly step?: number | string
  constructor(capability: string, message?: string, step?: number | string) {
    super(message ?? capability)
    this.name = 'BlockedError'
    this.capability = capability
    this.step = step
  }
}

export class NotAutomatableError extends Error {
  readonly requirement: string
  readonly step?: number | string
  constructor(requirement: string, step?: number | string) {
    super(requirement)
    this.name = 'NotAutomatableError'
    this.requirement = requirement
    this.step = step
  }
}
