/**
 * TC_E_20_CSMS — Stop transaction options - EVDisconnected - EV side (able to charge IEC 61851-1 EV)
 * OCPP 2.0.1 Edition 4 Part 6, printed page 690. Use cases E06(S2), E10.
 * Before: State is EnergyTransferSuspended.
 *
 * Step 1 executes the reusable state EVDisconnected. Its own precondition ("if State is NOT
 * EVConnectedPostSession then execute EVConnectedPostSession") would, read literally from
 * EnergyTransferSuspended, re-run Authorized/EnergyTransferStarted and open a second
 * transaction on the same EVSE, which is impossible and not what the scenario means (the EV
 * side unplugs while suspended). The scenario is run by executing the steps of EVDisconnected
 * directly on the suspended transaction: the state is marked EVConnectedPostSession for that.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_20_CSMS',
  title: 'Stop transaction options - EVDisconnected - EV side (able to charge IEC 61851-1 EV)',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferSuspended',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVDisconnected', async () => {
      t.state.current = 'EVConnectedPostSession'
      await t.state.evDisconnected()
    })
  },
})
