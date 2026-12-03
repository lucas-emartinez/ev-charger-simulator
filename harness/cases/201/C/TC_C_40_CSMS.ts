/**
 * TC_C_40_CSMS — Authorization by GroupId - Success with Local Authorization List
 * OCPP 2.0.1 Edition 4 Part 6, printed page 664-665. Use case C09. Requirements C09_FR_02, C09_FR_03.
 * Memory State: two valid idTokens with the same GroupId are configured (and in the Local Authorization List).
 * Before: State is EVConnectedPreSession. The official numbering skips step 4.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertAcceptedWithGroup, configureSameGroup, newIdToken, registerToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_40_CSMS',
  title: 'Authorization by GroupId - Success with Local Authorization List',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    const token1 = t.cfg.validIdToken
    const token2 = newIdToken('V')
    await registerToken(t, token2, 'valid_idtoken2')
    // Both tokens get the group at the CSMS and, with the group, in the station's Local Authorization List.
    const group = await configureSameGroup(t, [token1, token2], { localList: true })
    await t.step('1-2', 'TransactionEventRequest Authorized / Updated with valid_idtoken (in the local list); TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: token1 })
      assertAcceptedWithGroup(t, response, group, 'TransactionEventResponse')
    })
    await t.step(3, 'Execute Reusable State EnergyTransferStarted', async () => {
      t.state.current = 'Authorized'
      await t.state.energyTransferStarted()
    })
    await t.step('5-6', 'TransactionEventRequest StopAuthorized / Updated with valid_idtoken2 (same group, in the local list); TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'StopAuthorized', idToken: token2 })
      assertAcceptedWithGroup(t, response, group, 'TransactionEventResponse')
    })
    await t.step(7, 'Execute Reusable State EVConnectedPostSession', async () => {
      t.state.current = 'StopAuthorized'
      await t.state.evConnectedPostSession()
    })
    await t.step(8, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
  },
})
