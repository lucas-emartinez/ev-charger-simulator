/**
 * TC_B_27_CSMS — Reset EVSE - With Ongoing Transaction - Immediate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 653. Use case B12. Requirements N/a.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_27_CSMS',
  title: 'Reset EVSE - With Ongoing Transaction - Immediate',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'Reset',
      trigger: () => t.csms.reset('Immediate', t.cfg.evseId),
      validate: (request) => {
        t.equal(request.type, 'Immediate', 'ResetRequest.type')
        t.equal(request.evseId, t.cfg.evseId, 'ResetRequest.evseId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest Ended / ResetCommand / EVConnected / ImmediateReset; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'ResetCommand', chargingState: 'EVConnected', stoppedReason: 'ImmediateReset' }),
    )
  },
})
