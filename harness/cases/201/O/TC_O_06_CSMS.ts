/**
 * TC_O_06_CSMS — Set Display Message - Specific transaction - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 885. Use case O02.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { CONFIGURED, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_06_CSMS',
  title: 'Set Display Message - Specific transaction - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transactionId = t.station.ongoingTransaction()?.id
    t.assert(transactionId, 'The Test System has no ongoing transaction after EnergyTransferStarted')
    await t.csmsCall({
      step: '1-2',
      action: 'SetDisplayMessage',
      trigger: requestSetDisplayMessage(t, messageInfo({ transactionId })),
      validate: (request) => {
        t.equal(t.get(request, 'message.transactionId'), transactionId, 'SetDisplayMessageRequest.message.transactionId (same ID as previously returned by the Charging Station)')
        t.equal(t.get(request, 'message.priority'), CONFIGURED.priority, 'SetDisplayMessageRequest.message.priority')
      },
      respond: { status: 'Accepted' },
    })
    await t.step(3, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
  },
})
