/**
 * Steps shared by the 1.6 Reservation scripts (section 3.17): "The Central System sends a
 * ReserveNow.req" with the configured connector and idTag. The product sends it on the operator's
 * reserve_now command; the reservationId is chosen by the CSMS.
 */
import type { TestContext16 } from '../../../src/dsl/context16.ts'

type CsmsCallResult = Awaited<ReturnType<TestContext16['csmsCall']>>

/** A reservation that does not expire during the case. */
export function laterExpiry(): string {
  return new Date(Date.now() + 10 * 60_000).toISOString()
}

/**
 * Steps "1-2" (or `step`): ReserveNow.req on `connectorId`, validated as the scripts of 3.17.1 do
 * (connectorId, idTag), answered with `status`. Returns the exchange (request and operator command).
 */
export async function reserveConnector(t: TestContext16, options: { step?: string; connectorId?: number; status: string; expiryDate?: string; connectorLabel?: string }): Promise<CsmsCallResult> {
  const connectorId = options.connectorId ?? t.cfg.connectorId
  const call = await t.csmsCall({
    step: options.step ?? '1-2',
    action: 'ReserveNow',
    trigger: () => t.csms.reserveNow(connectorId, t.cfg.validIdTag, options.expiryDate ?? laterExpiry()),
    validate: (request) => {
      t.equal(request.connectorId, connectorId, `ReserveNow.req connectorId (${options.connectorLabel ?? '<Configured ConnectorId>'})`)
      t.equal(request.idTag, t.cfg.validIdTag, 'ReserveNow.req idTag (<Configured Valid IdTag>)')
    },
    respond: { status: options.status },
  })
  return call
}
