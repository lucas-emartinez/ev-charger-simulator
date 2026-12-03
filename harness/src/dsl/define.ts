/**
 * Test-case DSL. A case is a TypeScript module that default-exports `defineCase({...})`.
 * See AUTHORING.md for the full guide.
 */
import type { StationOptions } from '../station/model.ts'
import type { OcppVersion } from '../versions/index.ts'
import type { TestContext } from './context.ts'
import type { ReusableStateName } from './states.ts'

export interface CaseDefinition {
  /** Official id, e.g. TC_B_01_CSMS. Must match the file name and the catalog. */
  id: string
  /** Official test case name. */
  title: string
  /** Part 5 certification profile; informative (the catalog is authoritative). */
  profile?: string
  /** OCPP versions whose Part 6 contains this script unchanged. */
  versions: OcppVersion[]
  /**
   * Security profile of the station connection. Default: the run's default (2). Profile 3
   * runs on the `sp3` instance: before the case the runner enrolls the station identity and
   * the test station CA through the product's REST API, issues the "<Configured client
   * certificate>" (`t.cfg.clientCertificate`) and activates profile 3 for the station.
   */
  securityProfile?: 1 | 2 | 3
  /**
   * The script needs the CSMS to sign certificates (SignCertificate). The product reads its
   * issuers per operator at startup, so the case borrows one of the instance's standing
   * issuer-enabled operators (exclusively) instead of a fresh one. See scripts/backend.ts.
   */
  pkiIssuer?: boolean
  /**
   * The script needs the CSMS to forward a manufacturer-signed firmware (UpdateFirmware). The
   * product only sends firmware it downloaded from a deployment-allowlisted source, verified
   * and retained; that allowlist is per operator and read at startup, so the case borrows one
   * of the same standing operators as `pkiIssuer`. See scripts/backend.ts (firmware source).
   */
  firmwareSource?: boolean
  /** Station hardware layout (EVSE and connector count). Default 1 EVSE x 1 connector. */
  station?: Partial<Omit<StationOptions, 'id'>>
  /**
   * "Before (Preparations) - Reusable State(s)" of the official script. The runner brings the
   * station to this state (including everything it depends on) before `run`.
   */
  before?: ReusableStateName
  /** Whole-case budget in ms (default 120 000). */
  timeoutMs?: number
  /**
   * Set when the case cannot be executed headlessly at all (real PKI, EV, hardware). The
   * runner reports NOT_AUTOMATABLE with this text without connecting.
   */
  notAutomatable?: string
  run(t: TestContext): Promise<void>
}

export function defineCase(definition: CaseDefinition): CaseDefinition {
  if (!/^TC_[A-Z]_\d+_CSMS$/.test(definition.id)) throw new Error(`Invalid case id ${definition.id}`)
  if (definition.versions.length === 0) throw new Error(`${definition.id}: declare at least one OCPP version`)
  return definition
}
