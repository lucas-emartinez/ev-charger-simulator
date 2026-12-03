/**
 * TC_C_39_CSMS — Authorization by GroupId - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 662-663. Use case C09. Requirements C09_FR_02, C09_FR_03.
 * Memory State: two valid idTokens with the same GroupId are configured. Before: State is EVConnectedPreSession.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertAcceptedWithGroup, configureSameGroup, newIdToken, registerToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_39_CSMS',
  title: 'Authorization by GroupId - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    const token1 = t.cfg.validIdToken
    const token2 = newIdToken('V')
    await registerToken(t, token2, 'valid_idtoken2')
    const group = await configureSameGroup(t, [token1, token2], { localList: false })
    await t.step('1-2', 'AuthorizeRequest with valid_idtoken2; AuthorizeResponse', async () => {
      assertAcceptedWithGroup(t, await t.station.authorize(token2), group, 'AuthorizeResponse')
    })
    await t.step('3-4', 'TransactionEventRequest Authorized with valid_idtoken, Updated (the transaction was already started); TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: token1 })
      assertAcceptedWithGroup(t, response, group, 'TransactionEventResponse')
    })
    await t.step(5, 'Execute Reusable State EnergyTransferStarted', async () => {
      t.state.current = 'Authorized' // the authorization of the transaction was step 3-4
      await t.state.energyTransferStarted()
    })
    await t.step('6-7', 'AuthorizeRequest with valid_idtoken2; AuthorizeResponse', async () => {
      assertAcceptedWithGroup(t, await t.station.authorize(token2), group, 'AuthorizeResponse')
    })
    await t.step('8-9', 'TransactionEventRequest StopAuthorized / Updated with valid_idtoken2; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'StopAuthorized', idToken: token2 })
      assertAcceptedWithGroup(t, response, group, 'TransactionEventResponse')
    })
    await t.step(10, 'Execute Reusable State EVConnectedPostSession', async () => {
      t.state.current = 'StopAuthorized' // the stop was authorized in step 8-9
      await t.state.evConnectedPostSession()
    })
    await t.step(11, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
  },
})
