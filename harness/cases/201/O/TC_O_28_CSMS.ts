/**
 * TC_O_28_CSMS — Set Display Message - Specific transaction - Remove message after EndTime
 * OCPP 2.0.1 Edition 4 Part 6, printed page 900. Use case O02.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { inSeconds, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_28_CSMS',
  title: 'Set Display Message - Specific transaction - Remove message after EndTime',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transactionId = t.station.ongoingTransaction()?.id
    t.assert(transactionId, 'The Test System has no ongoing transaction after EnergyTransferStarted')
    const endDateTime = inSeconds(3600)
    await t.csmsCall({
      step: '1-2',
      action: 'SetDisplayMessage',
      trigger: requestSetDisplayMessage(t, messageInfo({ transactionId, endDateTime })),
      validate: (request) => {
        t.absent(t.get(request, 'message.state'), 'SetDisplayMessageRequest.message.state')
        t.absent(t.get(request, 'message.startDateTime'), 'SetDisplayMessageRequest.message.startDateTime')
        t.equal(t.get(request, 'message.endDateTime'), endDateTime, 'SetDisplayMessageRequest.message.endDateTime')
        t.equal(t.get(request, 'message.transactionId'), transactionId, 'SetDisplayMessageRequest.message.transactionId (generated transactionId from Before)')
      },
      respond: { status: 'Accepted' },
    })
  },
})
