/**
 * TC_B_26_CSMS — Reset EVSE - With Ongoing Transaction - OnIdle
 * OCPP 2.0.1 Edition 4 Part 6, printed page 652. Use case B12. Requirement B12.FR.07.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_26_CSMS',
  title: 'Reset EVSE - With Ongoing Transaction - OnIdle',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'Reset',
      trigger: () => t.csms.reset('OnIdle', t.cfg.evseId),
      validate: (request) => {
        t.equal(request.type, 'OnIdle', 'ResetRequest.type')
        t.equal(request.evseId, t.cfg.evseId, 'ResetRequest.evseId')
      },
      respond: { status: 'Scheduled' },
    })
    await t.step('3-4', 'TransactionEventRequest Updated / StopAuthorized / EVConnected with the valid idToken; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'StopAuthorized', chargingState: 'EVConnected', idToken: t.cfg.validIdToken }),
    )
    await t.step('5-6', 'TransactionEventRequest Ended / EVCommunicationLost / Idle / EVDisconnected; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'EVCommunicationLost', chargingState: 'Idle', stoppedReason: 'EVDisconnected' }),
    )
  },
})
