/**
 * TC_F_04_CSMS — Remote start transaction - Remote start first - Cable plugin timeout
 * OCPP 2.0.1 Edition 4 Part 6, printed page 714. Use case F02, E03. Requirement(s): E03.FR.04, E03.FR.05.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_04_CSMS',
  title: 'Remote start transaction - Remote start first - Cable plugin timeout',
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
    await t.step('5-6', 'TransactionEventRequest Updated, triggerReason EVConnectTimeout (after the Transaction Duration); TransactionEventResponse', async () => {
      await t.sleep(t.cfg.transactionDurationMs)
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'EVConnectTimeout' })
    })
  },
})
