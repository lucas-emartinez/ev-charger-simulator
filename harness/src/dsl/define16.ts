/**
 * Test-case DSL for OCPP 1.6. A case is a module in cases/16/<section>/ that default-exports
 * `defineCase16({...})`. Same rules as 2.0.1 (AUTHORING.md); the context is a TestContext16.
 */
import type { StationOptions16 } from '../station/model16.ts'
import type { TestContext16 } from './context16.ts'
import type { ReusableStateName16 } from './states16.ts'

export interface CaseDefinition16 {
  /** Official id, e.g. TC_004_1_CSMS. Must match the file name and the catalog. */
  id: string
  /** Official test case name. */
  title: string
  /** Feature profile of OCPP 1.6 (Core, RemoteTrigger, ...); informative. */
  profile?: string
  versions: ['1.6']
  /** Security profile of the connection (Security Whitepaper). Default: the run's default (2). */
  securityProfile?: 1 | 2 | 3
  /**
   * The script needs the CSMS to sign a Charge Point certificate (SignCertificate): the case runs
   * on a pool operator, the only operators the deployment starts with a certificate issuer.
   */
  pkiIssuer?: boolean
  /**
   * The script needs the CSMS to send UpdateFirmware: the case runs on a pool operator, the only
   * operators the deployment lists for the launcher's firmware source (see AUTHORING.md section 8).
   */
  firmwareSource?: boolean
  /** Charge Point layout (connector count). Default 1 connector. */
  station?: Partial<Omit<StationOptions16, 'id'>>
  /** "Before - Reusable State(s)" of the official script. */
  before?: ReusableStateName16
  /** Whole-case budget in ms (default 120 000). */
  timeoutMs?: number
  /** Set when the case cannot be executed headlessly at all; reported NOT_AUTOMATABLE. */
  notAutomatable?: string
  run(t: TestContext16): Promise<void>
}

/** OCPP 1.6 CSMS test case ids: TC_001_CSMS, TC_004_1_CSMS, ... */
export const CASE_ID_16 = /^TC_\d{3}(?:_\d+)?_CSMS$/

export function defineCase16(definition: CaseDefinition16): CaseDefinition16 {
  if (!CASE_ID_16.test(definition.id)) throw new Error(`Invalid OCPP 1.6 case id ${definition.id}`)
  if (definition.versions.length !== 1 || definition.versions[0] !== '1.6') throw new Error(`${definition.id}: an OCPP 1.6 case declares versions: ['1.6']`)
  return definition
}
