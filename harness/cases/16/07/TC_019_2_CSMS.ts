/**
 * TC_019_2_CSMS — Retrieve specific configuration key
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.7.2, Table 134, printed pages 121-122.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked to retrieve SupportedFeatureProfiles through the product's `get_configuration`
 * operator command with `keys` (`t.csms.getConfiguration(['SupportedFeatureProfiles'])`); the CSMS
 * builds the request. The GetConfiguration.req the CSMS sends by itself after every boot does not
 * name it, so it is not this step (`match`). The Charge Point answers the key with an empty
 * unknownKey list (Test System side of Step 2). The expected result ("able to retrieve the value of
 * the requested configuration key") is checked on the CSMS's record of the command, which must hold
 * the configurationKey the Charge Point returned.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_019_2_CSMS',
  title: 'Retrieve specific configuration key',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetConfiguration',
      match: (request) => Array.isArray(request.key) && request.key.includes('SupportedFeatureProfiles'),
      trigger: () => t.csms.getConfiguration(['SupportedFeatureProfiles']),
      validate: (request) => {
        const key = request.key as unknown[]
        t.assert(key.length === 1 && key[0] === 'SupportedFeatureProfiles', 'GetConfiguration.req key must be SupportedFeatureProfiles', { expected: ['SupportedFeatureProfiles'], received: key })
      },
    })
    t.note(`GetConfiguration.conf sent by the Test System: ${JSON.stringify(call.response)}`)
    await t.manualValidation('The Central System is able to retrieve the value of the requested configuration key (its record of the command holds the Charge Point\'s answer)', async () => {
      const attempt = call.command?.messageId ? await t.csms.waitCommandAttempt(call.command.messageId) : undefined
      t.assert(attempt !== undefined, 'The Central System keeps a record of the GetConfiguration it sent', { expected: 'command record', received: 'none' })
      t.equal(attempt?.status, 'responded', 'CSMS record of the GetConfiguration command: status')
      t.equal(t.get(attempt?.response_payload, 'configurationKey'), t.get(call.response, 'configurationKey'), 'CSMS record of the GetConfiguration command: configurationKey (the value the Charge Point returned)')
    })
  },
})
