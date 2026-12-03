/**
 * TC_C_02_CSMS — Local start transaction - Authorization Invalid/Unknown
 * OCPP 2.0.1 Edition 4 Part 6, printed page 660. Use cases C01, C04, C06.
 * Requirement C01.FR.07 OR C04.FR.01 OR C06.FR.04.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_C_02_CSMS',
  title: 'Local start transaction - Authorization Invalid/Unknown',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'AuthorizeRequest with the configured invalid idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(t.cfg.invalidIdToken)
      t.oneOf(t.get(response, 'idTokenInfo.status'), ['Invalid', 'Unknown'], 'AuthorizeResponse.idTokenInfo.status')
    })
  },
})
