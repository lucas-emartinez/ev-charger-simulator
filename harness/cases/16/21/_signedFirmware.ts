/**
 * Shared by the 1.6 Secure Firmware Update scripts (TC_080, TC_081). Not a case.
 *
 * "The Central System sends a SignedUpdateFirmware.req" is asked for the way an operator does it in
 * the product: trust the manufacturer root, have the CSMS prepare (download and verify) the image
 * from the deployment's firmware source (`t.csms.prepareFirmware`, cases/16/15/_firmware.ts
 * signing: RSA keys, RSASSA-PSS over SHA-256, the only 1.6 algorithms the product accepts), then
 * `{command:'update_firmware', location, signing_certificate, signature}`: with a signing
 * certificate and a signature the product builds SignedUpdateFirmware.req for a 1.6 station
 * (OcppCommandBuilder::signed_update_firmware). Cases declare `firmwareSource: true`.
 *
 * A refusal coded UNSUPPORTED_SIGNED_FIRMWARE is the product saying it does not offer signed
 * firmware updates to OCPP 1.6 stations at all: BLOCKED (the capability is missing), with the
 * answer as evidence (an older reference CSMS answered this way before it added the capability). Any other
 * refusal is a FAIL: the reference CSMS re-verifies the signature against its verified copy
 * and refuses any other one with FIRMWARE_VERIFICATION_FAILED (TC_081's invalid signature).
 */
import type { TestContext16 } from '../../../src/dsl/context16.ts'
import { firmwareSigning16, prepareVerifiedFirmware } from '../15/_firmware.ts'

type Json = Record<string, unknown>

export interface PreparedFirmware {
  location: string
  signingCertificate: string
  signature: string
}

/** Operator preparation: the CSMS's verified copy of the image and the signing evidence. */
export async function prepareSignedFirmware(t: TestContext16): Promise<PreparedFirmware> {
  const signing = firmwareSigning16()
  const location = await prepareVerifiedFirmware(t, '1', signing)
  t.note(`<Configured Firmware Download URL>: ${location} (the CSMS's verified copy of the image)`)
  return { location, signingCertificate: signing.signingCertificate, signature: signing.signature }
}

/** Manual part of step 1: the operator asks for a signed firmware update. */
export async function requestSignedUpdateFirmware(t: TestContext16, firmware: PreparedFirmware): Promise<void> {
  const response = await t.csms.rest('POST', `/api/v1/ocpp/${t.csms.station.chargerId}/command`, {
    command: 'update_firmware',
    location: firmware.location,
    signing_certificate: firmware.signingCertificate,
    signature: firmware.signature,
  })
  if (response.ok) return
  const payload = (response.body ?? {}) as Json
  const code = String(payload.code ?? (payload.error as Json | undefined)?.code ?? '')
  if (code === 'FIRMWARE_VERIFICATION_NOT_CONFIGURED') {
    // Test-environment problem, not a CSMS result: the verdict is ERROR (harness).
    throw new Error(`Test CSMS misconfigured: SignedUpdateFirmware answered HTTP ${response.status} ${code}; the deployment under test has no firmware artifact storage. Restart it with scripts/backend.ts`)
  }
  // The product explicitly refuses the capability: BLOCKED, listed in the run report as a missing capability.
  if (code === 'UNSUPPORTED_SIGNED_FIRMWARE' || response.status === 404 || response.status === 405) {
    t.blocked('SignedUpdateFirmware (OCPP 1.6 Security Whitepaper)', `POST /ocpp/{id}/command update_firmware with signing_certificate and signature answered HTTP ${response.status} ${JSON.stringify(payload)}`)
  }
  t.fail(`The Central System refused the operator request SignedUpdateFirmware: HTTP ${response.status} ${JSON.stringify(payload)}`, {
    expected: 'HTTP 202 and a SignedUpdateFirmware.req sent to the Charge Point',
    received: payload,
  })
}

/** SignedFirmwareStatusNotification.req with the requestId of step 1. */
export function signedFirmwareStatus(t: TestContext16, step: string, status: string, requestId: unknown): Promise<Json> {
  return t.step(step, `SignedFirmwareStatusNotification.req status ${status}; SignedFirmwareStatusNotification.conf`, () =>
    t.station.send('SignedFirmwareStatusNotification', { status, ...(typeof requestId === 'number' ? { requestId } : {}) }),
  )
}
