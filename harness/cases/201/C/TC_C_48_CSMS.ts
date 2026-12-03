/**
 * TC_C_48_CSMS — Stop Transaction with a Master Pass - With UI - With UI - Specific transactions
 * OCPP 2.0.1 Edition 4 Part 6, printed page 669. Use case C16. Requirement C16_FR_01.
 * Memory State: an idToken with the MasterPass as GroupId is configured at the CSMS.
 * Reusable state: EnergyTransferStarted for all EVSE. Step 1 uses <Configured valid_idtoken_idtoken> exactly as printed.
 * If the product cannot configure a MasterPass group the case is BLOCKED.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertAcceptedWithGroup, configureTokenAttribute, energyTransferStartedOn, newIdToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_48_CSMS',
  title: 'Stop Transaction with a Master Pass - With UI - With UI - Specific transactions',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  station: { evses: 2, connectorsPerEvse: 1 },
  async run(t) {
    const master = newIdToken('M')
    const masterPassGroupId = `MASTER${master.idToken.slice(1, 9)}`
    await configureTokenAttribute(t, master, { group_id: masterPassGroupId }, 'configure an idToken whose GroupId is the MasterPassGroupId')
    // The printed script (step 1 validates the AuthorizeResponse of valid_idtoken) expects idTokenInfo.groupIdToken = masterPassGroupId, which only
    // holds if valid_idtoken also has the MasterPass as GroupId: the Memory State configures it so.
    await configureTokenAttribute(t, t.cfg.validIdToken, { group_id: masterPassGroupId }, 'configure valid_idtoken with the MasterPassGroupId')
    for (const evseId of [1, 2]) await energyTransferStartedOn(t, evseId, t.cfg.validIdToken)
    await t.step('1-2', 'AuthorizeRequest with valid_idtoken; AuthorizeResponse', async () => {
      assertAcceptedWithGroup(t, await t.station.authorize(t.cfg.validIdToken), masterPassGroupId, 'AuthorizeResponse')
    })
    await t.step('3-4', 'TransactionEventRequest Ended with stoppedReason MasterPass and the master pass idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'StopAuthorized', stoppedReason: 'MasterPass', idToken: master, evseId: 1 })
      assertAcceptedWithGroup(t, response, masterPassGroupId, 'TransactionEventResponse')
    })
  },
})
