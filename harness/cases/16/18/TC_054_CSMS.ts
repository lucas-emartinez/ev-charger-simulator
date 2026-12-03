/**
 * TC_054_CSMS — Trigger Message
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.18.1, Table 171, printed pages 147-148.
 * Feature profile: RemoteTrigger. Prerequisite: the Central System supports the Remote Trigger
 * feature profile. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The five TriggerMessage.req are asked for through the operator trigger endpoint; MeterValues
 * and StatusNotification with `<Configured ConnectorId>`. Step 18 allows Accepted OR
 * NotImplemented; this Charge Point implements FirmwareStatusNotification, so it answers
 * Accepted and sends step 19.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_054_CSMS',
  title: 'Trigger Message',
  profile: 'RemoteTrigger',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    const trigger = (step: string, requestedMessage: string, withConnector: boolean) =>
      t.csmsCall({
        step,
        action: 'TriggerMessage',
        match: (request) => request.requestedMessage === requestedMessage,
        trigger: () => t.csms.triggerMessage(requestedMessage, withConnector ? connectorId : undefined),
        validate: (request) => {
          t.equal(request.requestedMessage, requestedMessage, 'TriggerMessage.req requestedMessage')
          if (withConnector) t.equal(request.connectorId, connectorId, 'TriggerMessage.req connectorId')
        },
        respond: { status: 'Accepted' },
      })

    await trigger('1-2', 'MeterValues', true)
    await t.step('3-4', 'MeterValues.req; MeterValues.conf', () => t.station.meterValues({ connectorId, meterValue: [t.station.sampledMeterValue(connectorId, 'Trigger')] }))
    await trigger('5-6', 'Heartbeat', false)
    await t.step('7-8', 'Heartbeat.req; Heartbeat.conf', () => t.station.heartbeat())
    await trigger('9-10', 'StatusNotification', true)
    await t.step('11-12', 'StatusNotification.req; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
    await trigger('13-14', 'DiagnosticsStatusNotification', false)
    await t.step('15-16', 'DiagnosticsStatusNotification.req status Idle; DiagnosticsStatusNotification.conf', () => t.station.send('DiagnosticsStatusNotification', { status: 'Idle' }))
    await trigger('17-18', 'FirmwareStatusNotification', false)
    await t.step('19-20', 'FirmwareStatusNotification.req status Idle; FirmwareStatusNotification.conf', () => t.station.send('FirmwareStatusNotification', { status: 'Idle' }))
  },
})
