/**
 * TC_013_CSMS — Hard Reset
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.5.1, Table 128, printed pages 116-117.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked for a Hard reset through its operator reset command. After Reset.conf the
 * Charge Point reboots: it closes the connection, reconnects, sends BootNotification.req and a
 * StatusNotification.req Available per connector and connectorId=0.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { resetAndReboot } from './_reset.ts'

export default defineCase16({
  id: 'TC_013_CSMS',
  title: 'Hard Reset',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  run: (t) => resetAndReboot(t, 'Hard'),
})
