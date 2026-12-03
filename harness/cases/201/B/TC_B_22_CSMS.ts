/**
 * TC_B_22_CSMS — Reset Charging Station - With Ongoing Transaction - Immediate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 649. Use case B12. Requirements N/a.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_22_CSMS',
  title: 'Reset Charging Station - With Ongoing Transaction - Immediate',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csmsCall({
      step: '1-2',
      action: 'Reset',
      trigger: () => t.csms.reset('Immediate'),
      validate: (request) => {
        t.equal(request.type, 'Immediate', 'ResetRequest.type')
        t.absent(request.evseId, 'ResetRequest.evseId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest Ended / ResetCommand / EVConnected / ImmediateReset; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'ResetCommand', chargingState: 'EVConnected', stoppedReason: 'ImmediateReset' }),
    )
    await t.step('5-6', 'BootNotificationRequest reason RemoteReset; BootNotificationResponse', async () => {
      await t.station.disconnect()
      const reconnect = await t.station.connect()
      t.assert(reconnect.ok, 'The CSMS must accept the reconnection of the station after the reset', {
        expected: 'HTTP 101',
        received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
      })
      const response = await t.station.boot('RemoteReset')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('7-8', 'Test System notifies the state of all connectors: Occupied for the configured connector, Available for the others', async () => {
      for (const evse of t.station.model.evses) {
        for (const connector of evse.connectors) {
          const configured = evse.id === t.cfg.evseId && connector.id === t.cfg.connectorId
          await t.station.notifyConnectorStatus(evse.id, connector.id, configured ? 'Occupied' : 'Available')
        }
      }
    })
  },
})
