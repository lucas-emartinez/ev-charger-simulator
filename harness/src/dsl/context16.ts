/**
 * Test context of an OCPP 1.6 case: the version-agnostic CaseContext (steps, csmsCall,
 * assertions, verdicts) on a Station16, with the "<Configured ...>" values of the OCPP 1.6
 * test case document and its reusable states (Booted, Authorized, Charging).
 */
import type { StationOptions16 } from '../station/model16.ts'
import type { Station16 } from '../station/station16.ts'
import type { CertificateAndKey } from '../pki/testPki.ts'
import { CaseContext, type CaseContextInit } from './context.ts'
import { ReusableStates16 } from './states16.ts'

/** The "<Configured ...>" values of the OCPP 1.6 CSMS scripts. idTags are CiString20. */
export interface TestSystemConfig16 {
  /** `<Configured Vendor Name>` (BootNotification.req.chargePointVendor). */
  vendorName: string
  /** `<Configured Model>` (BootNotification.req.chargePointModel). */
  model: string
  /** `<Configured ConnectorId>`. */
  connectorId: number
  /** `<Configured Valid IdTag>`: registered at the CSMS (operator RFID card) before the case runs. */
  validIdTag: string
  /** A second valid idTag; NOT registered automatically (`t.csms.registerIdToken`). */
  validIdTag2: string
  /** `<Configured Invalid IdTag>`: never registered anywhere. */
  invalidIdTag: string
  /** `<Configured ParentIdTag>`: a value only; configuring it at the CSMS is up to the case. */
  parentIdTag: string
  /** Root that issues Charge Point certificates (CSMS issuer; profile 3 trust store). */
  stationCa?: CertificateAndKey
  /** `<Configured Transaction Duration>`, shortened: the scripts only need the ordering. */
  transactionDurationMs: number
  /** `<Configured sampled/clock-aligned Meter Values interval>`, shortened. */
  meterValuesIntervalMs: number
  /** Energy added to the register per metering interval, Wh. */
  energyPerIntervalWh: number
}

export class TestContext16 extends CaseContext<Station16, TestSystemConfig16, Omit<StationOptions16, 'id'>> {
  readonly state: ReusableStates16

  constructor(init: CaseContextInit<Station16, TestSystemConfig16, Omit<StationOptions16, 'id'>>) {
    super(init)
    this.state = new ReusableStates16(this)
  }
}
