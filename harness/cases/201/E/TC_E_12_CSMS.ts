/**
 * TC_E_12_CSMS — Start transaction options - ParkingBayOccupied
 * OCPP 2.0.1 Edition 4 Part 6, printed page 697. Use case E01(S1). Requirement E01.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_12_CSMS',
  title: 'Start transaction options - ParkingBayOccupied',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Started / EVDetected; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Started', triggerReason: 'EVDetected' })
    })
  },
})
