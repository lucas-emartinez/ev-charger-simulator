/**
 * TC_C_49_CSMS — Stop Transaction with a Master Pass - Without UI
 * OCPP 2.0.1 Edition 4 Part 6, printed page 670. Use case C16. Requirement C16_FR_02.
 * Memory State: an idToken with the MasterPass as GroupId is configured at the CSMS.
 * Reusable states: EnergyTransferStarted on EVSE 1 with valid_idtoken and on EVSE 2 with valid_idtoken2.
 * Step 3 uses <Configured valid_idtoken_idtoken> exactly as printed. If the product cannot configure a MasterPass group the case is BLOCKED.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertAcceptedWithGroup, configureTokenAttribute, energyTransferStartedOn, newIdToken, registerToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_49_CSMS',
  title: 'Stop Transaction with a Master Pass - Without UI',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  station: { evses: 2, connectorsPerEvse: 1 },
  async run(t) {
    const master = newIdToken('M')
    const masterPassGroupId = `MASTER${master.idToken.slice(1, 9)}`
    await configureTokenAttribute(t, master, { group_id: masterPassGroupId }, 'configure an idToken whose GroupId is the MasterPassGroupId')
    // The printed script (step 3 validates the TransactionEventResponse of valid_idtoken) expects idTokenInfo.groupIdToken = masterPassGroupId, which only
    // holds if valid_idtoken also has the MasterPass as GroupId: the Memory State configures it so.
    await configureTokenAttribute(t, t.cfg.validIdToken, { group_id: masterPassGroupId }, 'configure valid_idtoken with the MasterPassGroupId')
    const token2 = newIdToken('V')
    await registerToken(t, token2, 'valid_idtoken2')
    await energyTransferStartedOn(t, 1, t.cfg.validIdToken)
    await energyTransferStartedOn(t, 2, token2)
    await t.step('1-2', 'AuthorizeRequest with the master pass idToken; AuthorizeResponse', async () => {
      assertAcceptedWithGroup(t, await t.station.authorize(master), masterPassGroupId, 'AuthorizeResponse')
    })
    await t.step('3-4', 'TransactionEventRequest Ended with stoppedReason MasterPass for both EVSEs; TransactionEventResponse', async () => {
      for (const evseId of [1, 2]) {
        const response = await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'StopAuthorized', stoppedReason: 'MasterPass', idToken: t.cfg.validIdToken, evseId })
        assertAcceptedWithGroup(t, response, masterPassGroupId, `TransactionEventResponse (EVSE ${evseId})`)
      }
    })
  },
})
