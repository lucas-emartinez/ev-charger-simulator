/**
 * TC_C_43_CSMS — Authorization by GroupId - Invalid status with Local Authorization List
 * OCPP 2.0.1 Edition 4 Part 6, printed page 666-667. Use case C09. Requirements C09_FR_02, C09_FR_03.
 * Memory State: two known valid idTokens with the same GroupId are configured. Before: State is EVConnectedPreSession.
 * Validations are the ones printed in the script (all expect Accepted and the configured group).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertAcceptedWithGroup, configureSameGroup, newIdToken, registerToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_43_CSMS',
  title: 'Authorization by GroupId - Invalid status with Local Authorization List',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    const token1 = t.cfg.validIdToken
    const token2 = newIdToken('V')
    await registerToken(t, token2, 'valid_idtoken2')
    const group = await configureSameGroup(t, [token1, token2], { localList: true })
    await t.step('1-2', 'TransactionEventRequest Authorized / Updated with valid_idtoken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: token1 })
      assertAcceptedWithGroup(t, response, group, 'TransactionEventResponse')
    })
    await t.step(3, 'Execute Reusable State EnergyTransferStarted', async () => {
      t.state.current = 'Authorized'
      await t.state.energyTransferStarted()
    })
    await t.step('4-5', 'AuthorizeRequest with valid_idtoken2; AuthorizeResponse', async () => {
      assertAcceptedWithGroup(t, await t.station.authorize(token2), group, 'AuthorizeResponse')
    })
    await t.step('6-7', 'TransactionEventRequest StopAuthorized / Updated with valid_idtoken2; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'StopAuthorized', idToken: token2 })
      assertAcceptedWithGroup(t, response, group, 'TransactionEventResponse')
    })
    await t.step(8, 'Execute Reusable State EVConnectedPostSession', async () => {
      t.state.current = 'StopAuthorized'
      await t.state.evConnectedPostSession()
    })
    await t.step(9, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
  },
})
