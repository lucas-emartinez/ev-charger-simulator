/**
 * The "Reusable states" of the OCPP 1.6 test case document (OCTT TestCaseDocument 2025-04,
 * section 3.22, SUT = Central System, printed pages 167-168): Booted, Authorized and Charging,
 * with their tool validations. Step labels are "<State>.<n>" with the official numbers.
 *
 * Not implemented yet (they need the 1.6 security operator actions): the reusable state
 * InstalledCertificatesReceived and the memory states CertificateInstalled and
 * RenewChargePointCertificate (pages 168-170). Scripts that start from them must implement the
 * steps in the case until they are added here.
 */
import type { TestContext16 } from './context16.ts'

export type ReusableStateName16 = 'Booted' | 'Authorized' | 'Charging'

type Json = Record<string, unknown>

export class ReusableStates16 {
  /** Last reusable state reached ("State is ..." in the scripts). */
  current: ReusableStateName16 | 'Initial' = 'Initial'
  private readonly t: TestContext16

  constructor(t: TestContext16) {
    this.t = t
  }

  /** Brings the station to `name`, executing what the official definition requires first. */
  async reach(name: ReusableStateName16): Promise<void> {
    if (this.current === name) return
    if (this.current === 'Initial') await this.booted()
    if (name === 'Booted') return
    if (name === 'Authorized') {
      await this.authorized()
      return
    }
    await this.charging()
  }

  /**
   * Booted (Table 193): BootNotification.req with the configured vendor and model
   * (BootNotification.conf status must be Accepted), then StatusNotification.req Available
   * "per connector and connectorId=0".
   */
  async booted(): Promise<void> {
    const { t } = this
    if (!t.station.isConnected) {
      const result = await t.station.connect()
      t.assert(result.ok, 'The Central System must accept the WebSocket connection of a registered Charge Point with valid credentials', {
        expected: 'HTTP 101',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    }
    await t.step('Booted.1-2', 'BootNotification.req (configured vendor and model); BootNotification.conf', async () => {
      const response = await t.station.boot()
      t.equal(response.status, 'Accepted', 'BootNotification.conf status')
    })
    await t.step('Booted.3-4', 'StatusNotification.req Available per connector and connectorId=0; StatusNotification.conf', async () => {
      for (const id of [0, ...t.station.model.connectors.map((connector) => connector.id)]) await t.station.statusNotification(id, 'Available')
    })
    this.current = 'Booted'
  }

  /** Authorized (Table 194): Authorize.req with the configured valid idTag; idTagInfo.status must be Accepted. */
  async authorized(idTag?: string): Promise<Json> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const response = await t.step('Authorized.1-2', 'Authorize.req with <Configured Valid IdTag>; Authorize.conf', async () => {
      const result = await t.station.authorize(idTag ?? t.cfg.validIdTag)
      t.equal(t.get(result, 'idTagInfo.status'), 'Accepted', 'Authorize.conf idTagInfo.status')
      return result
    })
    this.current = 'Authorized'
    return response
  }

  /**
   * Charging (Table 195, before: Authorized): StatusNotification Preparing, StartTransaction.req
   * with the configured valid idTag and connector (idTagInfo.status must be Accepted),
   * StatusNotification Charging. Returns the StartTransaction.conf. `reservationId`: the
   * transaction is started on a reserved connector (StartTransaction.req.reservationId).
   */
  async charging(options: { connectorId?: number; idTag?: string; reservationId?: number } = {}): Promise<Json> {
    const { t } = this
    const connectorId = options.connectorId ?? t.cfg.connectorId
    const idTag = options.idTag ?? t.cfg.validIdTag
    if (this.current !== 'Authorized') await this.authorized(idTag)
    await t.step('Charging.1-2', 'StatusNotification.req Preparing on <Configured ConnectorId>; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    const response = await t.step('Charging.3-4', 'StartTransaction.req with <Configured Valid IdTag> on <Configured ConnectorId>; StartTransaction.conf', async () => {
      const result = await t.station.startTransaction({ connectorId, idTag, ...(options.reservationId !== undefined ? { reservationId: options.reservationId } : {}) })
      t.equal(t.get(result, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
      return result
    })
    await t.step('Charging.5-6', 'StatusNotification.req Charging on <Configured ConnectorId>; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Charging'))
    this.current = 'Charging'
    return response
  }
}
