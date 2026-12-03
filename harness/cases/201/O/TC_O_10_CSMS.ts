/**
 * TC_O_10_CSMS — Set Display Message - Specific transaction - UnknownTransaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 889. Use case O02.
 * Before: State is EnergyTransferStarted. The Test System answers UnknownTransaction as the
 * script dictates; the operator request carries the transaction id the station returned.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { CONFIGURED, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_10_CSMS',
  title: 'Set Display Message - Specific transaction - UnknownTransaction',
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
        t.present(t.get(request, 'message.transactionId'), 'SetDisplayMessageRequest.message.transactionId')
        t.equal(t.get(request, 'message.priority'), CONFIGURED.priority, 'SetDisplayMessageRequest.message.priority')
      },
      respond: { status: 'UnknownTransaction' },
    })
  },
})
