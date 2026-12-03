/**
 * TC_C_47_CSMS — Stop Transaction with a Master Pass - With UI - All transactions
 * OCPP 2.0.1 Edition 4 Part 6, printed page 668. Use case C16. Requirement C16_FR_01.
 * Memory State: an idToken with the MasterPass as GroupId is configured at the CSMS.
 * Reusable states: EnergyTransferStarted on EVSE 1 with valid_idtoken and on EVSE 2 with valid_idtoken2.
 * The group of the master pass is the one configured at the CSMS; if the product cannot configure it the case is BLOCKED.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertAcceptedWithGroup, configureTokenAttribute, energyTransferStartedOn, newIdToken, registerToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_47_CSMS',
  title: 'Stop Transaction with a Master Pass - With UI - All transactions',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  station: { evses: 2, connectorsPerEvse: 1 },
  async run(t) {
    const master = newIdToken('M')
    const masterPassGroupId = `MASTER${master.idToken.slice(1, 9)}`
    // Memory State: the master pass idToken (its GroupId is the MasterPassGroupId) must exist at the CSMS.
    await configureTokenAttribute(t, master, { group_id: masterPassGroupId }, 'configure an idToken whose GroupId is the MasterPassGroupId')
    const token2 = newIdToken('V')
    await registerToken(t, token2, 'valid_idtoken2')
    await energyTransferStartedOn(t, 1, t.cfg.validIdToken)
    await energyTransferStartedOn(t, 2, token2)
    await t.step('1-2', 'AuthorizeRequest with the master pass idToken; AuthorizeResponse', async () => {
      assertAcceptedWithGroup(t, await t.station.authorize(master), masterPassGroupId, 'AuthorizeResponse')
    })
    await t.step('3-4', 'TransactionEventRequest Ended with stoppedReason MasterPass for both EVSEs; TransactionEventResponse', async () => {
      for (const evseId of [1, 2]) {
        const response = await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'StopAuthorized', stoppedReason: 'MasterPass', idToken: master, evseId })
        assertAcceptedWithGroup(t, response, masterPassGroupId, `TransactionEventResponse (EVSE ${evseId})`)
      }
    })
  },
})
