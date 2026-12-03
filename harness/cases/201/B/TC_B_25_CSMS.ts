/**
 * TC_B_25_CSMS — Reset EVSE - Without ongoing transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 651. Use case B11. Requirement B11.FR.04.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_25_CSMS',
  title: 'Reset EVSE - Without ongoing transaction',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'Reset',
      trigger: () => t.csms.reset('OnIdle', t.cfg.evseId),
      validate: (request) => {
        t.equal(request.type, 'OnIdle', 'ResetRequest.type')
        t.equal(request.evseId, t.cfg.evseId, 'ResetRequest.evseId')
      },
      respond: { status: 'Accepted' },
    })
  },
})
