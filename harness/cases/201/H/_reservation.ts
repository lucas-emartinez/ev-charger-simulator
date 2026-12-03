/**
 * Shared pieces of the reservation scripts (block H). Not a case: the loader ignores files
 * that are not named TC_<block>_<n>_CSMS.ts.
 */
import type { TestContext } from '../../../src/dsl/context.ts'

type Json = Record<string, unknown>

/** The tool validations common to every ReserveNowRequest of block H (idToken as configured). */
export function validateReserveIdToken(t: TestContext, request: Json): void {
  t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'ReserveNowRequest.idToken.idToken')
  t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'ReserveNowRequest.idToken.type')
}

/**
 * "The Test System notifies the CSMS about the current state of the connector(s)": the
 * StatusNotification plus the NotifyEvent (Connector.AvailabilityState Delta) of the connectors of the EVSE.
 */
export async function notifyStatus(t: TestContext, status: 'Reserved' | 'Available' | 'Faulted', evseId = t.cfg.evseId): Promise<void> {
  const evse = t.station.model.evses.find((candidate) => candidate.id === evseId)
  // The scripts list both messages: StatusNotificationRequest and NotifyEventRequest (trigger Delta, Connector.AvailabilityState).
  const previous = t.station.notifyEventForStatus
  t.station.notifyEventForStatus = true
  try {
    for (const connector of evse?.connectors ?? []) await t.station.notifyConnectorStatus(evseId, connector.id, status)
  } finally {
    t.station.notifyEventForStatus = previous
  }
}
