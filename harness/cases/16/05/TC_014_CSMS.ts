/**
 * TC_014_CSMS — Soft Reset
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.5.2, Table 129, printed pages 117-118.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked for a Soft reset through its operator reset command. After Reset.conf the
 * Charge Point reboots: it closes the connection, reconnects, sends BootNotification.req and a
 * StatusNotification.req Available per connector and connectorId=0.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { resetAndReboot } from './_reset.ts'

export default defineCase16({
  id: 'TC_014_CSMS',
  title: 'Soft Reset',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  run: (t) => resetAndReboot(t, 'Soft'),
})
