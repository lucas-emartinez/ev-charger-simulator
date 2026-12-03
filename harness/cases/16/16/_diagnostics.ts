/**
 * Steps shared by TC_045_1_CSMS and TC_045_2_CSMS: the Central System sends GetDiagnostics.req
 * (operator get_diagnostics command with DIAGNOSTICS_LOCATION), the Charge Point answers and
 * reports the upload with DiagnosticsStatusNotification.req.
 */
import type { TestContext16 } from '../../../src/dsl/context16.ts'

export const DIAGNOSTICS_LOCATION = 'https://diagnostics.harness.csms.test/upload'

export async function getDiagnostics(t: TestContext16, finalStatus: 'Uploaded' | 'UploadFailed'): Promise<void> {
  await t.csmsCall({
    step: '1-2',
    action: 'GetDiagnostics',
    trigger: () => t.csms.getDiagnostics(DIAGNOSTICS_LOCATION),
    // The Charge Point uploads to the location of step 1; it must be the one the operator gave.
    validate: (request) => t.equal(request.location, DIAGNOSTICS_LOCATION, 'GetDiagnostics.req location (the upload location the operator asked for)'),
    respond: { fileName: `diagnostics-${t.station.id}.log` },
  })
  await t.step('3-4', 'DiagnosticsStatusNotification.req status Uploading; DiagnosticsStatusNotification.conf', () =>
    t.station.send('DiagnosticsStatusNotification', { status: 'Uploading' }),
  )
  await t.step('5-6', `DiagnosticsStatusNotification.req status ${finalStatus}; DiagnosticsStatusNotification.conf`, () =>
    t.station.send('DiagnosticsStatusNotification', { status: finalStatus }),
  )
}
