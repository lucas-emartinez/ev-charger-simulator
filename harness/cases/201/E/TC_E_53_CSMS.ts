/**
 * TC_E_53_CSMS — Reset Sequence Number - CSMS accepting seqNo = 0 at start of transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 712. Use case E01.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 * Each EnergyTransferStarted opens a new transaction whose first TransactionEvent (Started)
 * carries seqNo 0 (the engine numbers every new transaction from 0); the CSMS must accept it
 * and answer with a TransactionEventResponse (a CALLERROR is a FAIL in the state steps).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_53_CSMS',
  title: 'Reset Sequence Number - CSMS accepting seqNo = 0 at start of transaction',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State EnergyTransferStarted (new transaction, first TransactionEvent seqNo 0)', () => t.state.energyTransferStarted())
    await t.step(2, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
    await t.step(3, 'Execute Reusable State EnergyTransferStarted (new transaction, first TransactionEvent seqNo 0)', () => t.state.energyTransferStarted())
    await t.step(4, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
  },
})
