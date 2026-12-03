/**
 * Helpers shared by the block N cases (Diagnostics / Monitoring / Customer information).
 * Not a case: the loader only picks up files named TC_N_nn_CSMS.ts.
 */
import type { QueuedCommand } from '../../../src/csms/referenceCsms.ts'
import type { TestContext } from '../../../src/dsl/context.ts'

type Json = Record<string, unknown>

/** A positive 31-bit integer for requestId fields. */
export function newRequestId(): number {
  return 1 + Math.floor(Math.random() * 2_000_000_000)
}

/**
 * Operator command through the product's REST endpoint that is not wrapped by `OperatorApi`
 * (GetLog goes through `command: get_diagnostics`). Same verdict mapping as `OperatorApi`:
 * 404/405/422/UNSUPPORTED_PROTOCOL_ACTION is BLOCKED, any other refusal is FAIL.
 */
export async function restCommand(t: TestContext, body: Json, capability: string): Promise<QueuedCommand> {
  const response = await t.csms.rest('POST', `/api/v1/ocpp/${t.csms.station.chargerId}/command`, body)
  const payload = (response.body ?? {}) as Json
  if (response.ok) return { messageId: String(payload.message_id ?? ''), raw: payload }
  const code = String(payload.code ?? (payload.error as Json | undefined)?.code ?? '')
  if (response.status === 404 || response.status === 405 || code === 'UNSUPPORTED_PROTOCOL_ACTION' || response.status === 422) {
    t.blocked(capability, `The CSMS has no operator endpoint for "${capability}" (HTTP ${response.status} ${code || JSON.stringify(payload)})`)
  }
  t.fail(`The CSMS refused the operator request "${capability}": HTTP ${response.status} ${JSON.stringify(payload)}`, {
    expected: 'HTTP 2xx and the corresponding OCPP request sent to the station',
    received: payload,
  })
}

/** GetLogRequest through the only operator endpoint that produces it (always DiagnosticsLog). */
export function operatorGetLog(t: TestContext): Promise<QueuedCommand> {
  return restCommand(t, { command: 'get_diagnostics', location: 'https://logs.harness.csms.test/upload' }, 'GetLog (DiagnosticsLog)')
}

/** NotifyEventRequest with one eventData element. */
export function notifyEventPayload(t: TestContext, event: Json): Json {
  return {
    generatedAt: t.station.now(),
    seqNo: 0,
    tbc: false,
    eventData: [
      {
        eventId: newRequestId() % 1_000_000,
        timestamp: t.station.now(),
        trigger: 'Alerting',
        actualValue: '1',
        component: { name: 'ChargingStation' },
        variable: { name: 'Problem' },
        eventNotificationType: 'HardWiredMonitor',
        ...event,
      },
    ],
  }
}

/** NotifyMonitoringReportRequest (steps "5/6 repeated as often as needed": one message, tbc=false). */
export async function sendMonitoringReport(t: TestContext, requestId: number, monitors: Json[]): Promise<void> {
  await t.station.send('NotifyMonitoringReport', {
    requestId,
    seqNo: 0,
    generatedAt: t.station.now(),
    tbc: false,
    monitor: monitors,
  })
}

export function monitorEntry(component: Json, variable: Json, id: number, type: string, value: number, severity: number): Json {
  return {
    component,
    variable,
    variableMonitoring: [{ id, transaction: false, value, type, severity }],
  }
}
