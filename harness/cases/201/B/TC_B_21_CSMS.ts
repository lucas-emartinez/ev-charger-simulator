/**
 * TC_B_21_CSMS — Reset Charging Station - With Ongoing Transaction - OnIdle
 * OCPP 2.0.1 Edition 4 Part 6, printed page 647. Use case B12.
 * Requirements B12.FR.01, B12.FR.03, E07.FR.03.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_21_CSMS',
  title: 'Reset Charging Station - With Ongoing Transaction - OnIdle',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csmsCall({
      step: '1-2',
      action: 'Reset',
      trigger: () => t.csms.reset('OnIdle'),
      validate: (request) => {
        t.equal(request.type, 'OnIdle', 'ResetRequest.type')
        t.absent(request.evseId, 'ResetRequest.evseId')
      },
      respond: { status: 'Scheduled' },
    })
    await t.step('3-4', 'TransactionEventRequest Updated / StopAuthorized / EVConnected with the valid idToken; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'StopAuthorized', chargingState: 'EVConnected', idToken: t.cfg.validIdToken }),
    )
    await t.step('5-6', 'TransactionEventRequest Ended / EVCommunicationLost / Idle / EVDisconnected; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'EVCommunicationLost', chargingState: 'Idle', stoppedReason: 'EVDisconnected' }),
    )
    await t.step('7-8', 'BootNotificationRequest reason ScheduledReset; BootNotificationResponse', async () => {
      await t.station.disconnect()
      const reconnect = await t.station.connect()
      t.assert(reconnect.ok, 'The CSMS must accept the reconnection of the station after the reset', {
        expected: 'HTTP 101',
        received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
      })
      const response = await t.station.boot('ScheduledReset')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('9-10', 'Test System notifies connectorStatus Available for all connectors; CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
