/**
 * TC_019_1_CSMS — Retrieve all configuration keys
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.7.1, Table 133, printed pages 120-121.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked to retrieve every configuration key (GetConfiguration.req without keys)
 * through the product's `get_configuration` operator command without keys
 * (`t.csms.getConfiguration()`). The GetConfiguration.req the
 * CSMS sends by itself after every boot names five keys; the case waits for it before the operator
 * request, so the scripted step takes the next GetConfiguration whatever its keys and a keyed one
 * fails with its payload as evidence. (The keyless one the CSMS sends by itself only while a
 * registration is Pending does not apply here.) The Charge Point answers every key it has (default
 * handler); the Step 2 accessibility list of the script is that answer (Test System side). The
 * expected result ("able to retrieve the values of all requested configuration keys") is checked on
 * the CSMS's record of the command, which must hold every configurationKey the Charge Point returned.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_019_1_CSMS',
  title: 'Retrieve all configuration keys',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    // The CSMS sends a keyed GetConfiguration by itself after every boot (AUTHORING.md section 12).
    // Wait for it first, so the scripted step takes the next GetConfiguration whatever its keys
    // are, and a keyed request fails with its payload as evidence instead of timing out.
    const automatic = await t.station.waitForUnsolicited('GetConfiguration', 10_000)
    t.note(
      automatic
        ? `The Central System sent GetConfiguration ${JSON.stringify(automatic.payload)} by itself after the boot (answered by the default handler).`
        : 'The Central System sent no GetConfiguration by itself within 10 s of the boot.',
    )
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetConfiguration',
      trigger: () => t.csms.getConfiguration(),
      validate: (request) => t.assert(request.key === undefined || (Array.isArray(request.key) && request.key.length === 0), 'GetConfiguration.req key must be <Empty>', { expected: '<Empty>', received: request.key }),
    })
    await t.manualValidation('The Central System is able to retrieve the values of all requested configuration keys (its record of the command holds the Charge Point\'s answer)', async () => {
      const attempt = call.command?.messageId ? await t.csms.waitCommandAttempt(call.command.messageId) : undefined
      t.assert(attempt !== undefined, 'The Central System keeps a record of the GetConfiguration it sent', { expected: 'command record', received: 'none' })
      t.equal(attempt?.status, 'responded', 'CSMS record of the GetConfiguration command: status')
      t.equal(t.get(attempt?.response_payload, 'configurationKey'), t.get(call.response, 'configurationKey'), 'CSMS record of the GetConfiguration command: configurationKey (every value the Charge Point returned)')
    })
  },
})
