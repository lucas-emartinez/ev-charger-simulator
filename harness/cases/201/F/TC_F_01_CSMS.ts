/**
 * TC_F_01_CSMS — Remote start transaction - Cable plugin first
 * OCPP 2.0.1 Edition 4 Part 6, printed page 711. Use case F01.
 * Before: State is EVConnectedPreSession.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_01_CSMS',
  title: 'Remote start transaction - Cable plugin first',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable state EVConnectedPreSession did not start a transaction')
    const call = await t.csmsCall({
      step: '1-2',
      action: 'RequestStartTransaction',
      // Manual action: "Trigger the CSMS to request the Charging Station to start a transaction".
      trigger: () => t.csms.requestStartTransaction({ idToken: t.cfg.validIdToken, evseId: t.cfg.evseId }),
      validate: (request) => {
        t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'RequestStartTransactionRequest.idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'RequestStartTransactionRequest.idToken.type')
      },
      // Step 2: status Accepted with the transactionId of the transaction started on cable plug-in.
      respond: { status: 'Accepted', transactionId: transaction.id },
    })
    await t.step('3-4', 'TransactionEventRequest triggerReason RemoteStart with the CSMS-provided remoteStartId, eventType Updated; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Updated',
        triggerReason: 'RemoteStart',
        remoteStartId: call.payload.remoteStartId as number,
        // F01.FR.25: the first TransactionEvent after the remote start carries the idToken.
        idToken: call.payload.idToken as typeof t.cfg.validIdToken,
      })
    })
    await t.step(5, 'Execute Reusable State EnergyTransferStarted (State is Authorized and EVConnected = true)', async () => {
      t.state.current = 'Authorized'
      t.state.evConnected = true
      await t.state.energyTransferStarted()
    })
  },
})
