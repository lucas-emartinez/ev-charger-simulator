/**
 * TC_F_03_CSMS — Remote start transaction - Remote start first - AuthorizeRemoteStart is false
 * OCPP 2.0.1 Edition 4 Part 6, printed page 713. Use case F02. Requirement(s): F02.FR.01, F01.FR.02.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_03_CSMS',
  title: 'Remote start transaction - Remote start first - AuthorizeRemoteStart is false',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'RequestStartTransaction',
      // Manual action: "Trigger the CSMS to request the Charging Station to start a transaction".
      trigger: () => t.csms.requestStartTransaction({ idToken: t.cfg.validIdToken, evseId: t.cfg.evseId }),
      validate: (request) => {
        t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'RequestStartTransactionRequest.idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'RequestStartTransactionRequest.idToken.type')
      },
      // Step 2: status Accepted, transactionId omitted.
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest Started, triggerReason RemoteStart with the remoteStartId; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'RemoteStart',
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        remoteStartId: call.payload.remoteStartId as number,
      })
    })
    await t.step(5, 'Execute Reusable State EnergyTransferStarted (State is Authorized and EVConnected = false)', async () => {
      t.state.current = 'Authorized'
      t.state.evConnected = false
      await t.state.energyTransferStarted()
    })
  },
})
