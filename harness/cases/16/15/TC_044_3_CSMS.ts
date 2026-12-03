/**
 * TC_044_3_CSMS — Firmware Update - Installation Failed
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.15.3, Table 158, printed pages 137-138.
 * Feature profile: FirmwareManagement. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * UpdateFirmware.req is asked for as described in _firmware.ts. The validations of steps 3 to 15
 * (Downloading, Downloaded, Unavailable, Installing, Available, InstallationFailed) are the
 * messages the Test System sends. The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { allConnectors, firmwareStatus, installAndReboot, updateFirmware } from './_firmware.ts'

export default defineCase16({
  id: 'TC_044_3_CSMS',
  title: 'Firmware Update - Installation Failed',
  profile: 'FirmwareManagement',
  versions: ['1.6'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    await updateFirmware(t, { validateLocation: false })
    await firmwareStatus(t, '3-4', 'Downloading')
    await firmwareStatus(t, '5-6', 'Downloaded')
    await allConnectors(t, '7-8', 'Unavailable')
    await installAndReboot(t, 'InstallationFailed')
  },
})
