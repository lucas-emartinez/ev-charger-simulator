/**
 * Helpers shared by the block L cases (not a case: the loader only picks up TC_*_CSMS.ts).
 *
 * "The CSMS sends an UpdateFirmwareRequest" is triggered the way an operator does it in the
 * product: the operator trusts its manufacturer's root (Manufacturer trust anchor), asks the
 * CSMS to fetch and verify the signed image (POST /api/v1/protocol-security/{id}/firmware/prepare
 * with the deployment's firmware source, see scripts/backend.ts) and then sends
 * POST /api/v1/ocpp/{id}/command {command:'update_firmware'} with the verified artifact's
 * location, signing certificate and signature. Cases using it declare `firmwareSource: true`.
 * If the deployment under test has no firmware storage, the CSMS answers 503
 * FIRMWARE_VERIFICATION_NOT_CONFIGURED: that is BLOCKED, not a deviation.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from '../../../src/dsl/context.ts'
import type { QueuedCommand } from '../../../src/csms/referenceCsms.ts'
import { FIRMWARE_IMAGE } from '../../../src/csms/runtime.ts'
import { makeCa, makeLeaf } from '../M/_pki.ts'

type Json = Record<string, unknown>

/** `<Configured signingCertificate>` and `<Configured signature>` of the Test System. */
export interface FirmwareSigning {
  signingCertificate: string
  signature: string
  /** Manufacturer root the operator trusts (issuer of the signing certificate). */
  manufacturerRoot: string
}

export function configuredFirmwareSigning(): FirmwareSigning {
  const root = makeCa('Harness Manufacturer Root')
  const leaf = makeLeaf('Harness Firmware Signer', root)
  const dir = mkdtempSync(join(tmpdir(), 'harness-fw-'))
  try {
    // The image the launcher's firmware source serves (scripts/backend.ts).
    writeFileSync(join(dir, 'firmware.bin'), Buffer.from(FIRMWARE_IMAGE))
    writeFileSync(join(dir, 'leaf.key'), leaf.key)
    const signature = execFileSync('openssl', ['dgst', '-sha256', '-sign', 'leaf.key', '-binary', 'firmware.bin'], { cwd: dir }).toString('base64')
    return { signingCertificate: leaf.pem + root.pem, signature, manufacturerRoot: root.pem }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export interface UpdateFirmwareOptions {
  signing: FirmwareSigning
  requestId?: number
  retrieveDate?: Date
  installDate?: Date
}

/** Manual action: "Request the CSMS to send an UpdateFirmwareRequest" (with signingCertificate). */
export async function requestUpdateFirmware(t: TestContext, options: UpdateFirmwareOptions): Promise<QueuedCommand> {
  const location = await t.csms.prepareFirmware(options.signing)
  const body: Json = {
    command: 'update_firmware',
    location,
    signing_certificate: options.signing.signingCertificate,
    signature: options.signing.signature,
    ...(options.requestId !== undefined ? { request_id: options.requestId } : {}),
    ...(options.retrieveDate ? { retrieve_date: options.retrieveDate.toISOString() } : {}),
    ...(options.installDate ? { install_date: options.installDate.toISOString() } : {}),
  }
  const response = await t.csms.rest('POST', `/api/v1/ocpp/${t.csms.station.chargerId}/command`, body)
  const payload = (response.body ?? {}) as Json
  if (response.ok) return { messageId: String(payload.message_id ?? ''), raw: payload }
  const code = String(payload.code ?? (payload.error as Json | undefined)?.code ?? '')
  if (code === 'FIRMWARE_VERIFICATION_NOT_CONFIGURED' || code === 'FIRMWARE_VERIFIED_ARTIFACT_REQUIRED') {
    t.blocked(
      'UpdateFirmware with an operator-supplied signed firmware',
      `The CSMS only forwards firmware that it prepared and verified itself: HTTP ${response.status} ${code}. The deployment under test has no firmware artifact storage configured (OCPP_FIRMWARE_STORAGE_DIR, OCPP_FIRMWARE_PUBLIC_URL); restart the test CSMS with scripts/backend.ts.`,
    )
  }
  t.fail(`The CSMS refused the operator request UpdateFirmware: HTTP ${response.status} ${JSON.stringify(payload)}`, {
    expected: 'HTTP 202 and an UpdateFirmwareRequest sent to the station',
    received: payload,
  })
}

/** "The Test System sends a FirmwareStatusNotificationRequest with status S; the CSMS responds" (steps n-m). */
export async function firmwareStatus(t: TestContext, step: string, status: string, requestId: number): Promise<void> {
  await t.step(step, `FirmwareStatusNotificationRequest with status ${status}; FirmwareStatusNotificationResponse`, async () => {
    await t.station.send('FirmwareStatusNotification', { status, requestId })
  })
}

/**
 * "The Test System sends a BootNotificationRequest with reason FirmwareUpdate" (after
 * InstallRebooting), then "notifies the CSMS about the current state of all connectors".
 * `bootStep` is the "n-m" pair of the BootNotification, `connectorsStep` the one of the connector state.
 */
export async function rebootForFirmware(t: TestContext, bootStep: string, connectorsStep: string): Promise<void> {
  await t.step(bootStep, 'BootNotificationRequest with reason FirmwareUpdate; BootNotificationResponse', async () => {
    await t.station.disconnect()
    const reconnect = await t.station.connect()
    t.assert(reconnect.ok, 'The CSMS must accept the reconnection of the station after the firmware reboot', {
      expected: 'HTTP 101',
      received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
    })
    const response = await t.station.boot('FirmwareUpdate')
    t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
  })
  // The scripts list StatusNotificationRequest and NotifyEventRequest (Connector.AvailabilityState, trigger Delta).
  await t.step(connectorsStep, 'Status of all connectors (Available, StatusNotification and NotifyEvent); the CSMS responds accordingly', async () => {
    const previous = t.station.notifyEventForStatus
    t.station.notifyEventForStatus = true
    try {
      await t.station.notifyAllConnectors()
    } finally {
      t.station.notifyEventForStatus = previous
    }
  })
}

/** Waits until `iso` (a dateTime taken from the CSMS request), as the "Note(s)" of the script ask. */
export async function waitUntil(t: TestContext, iso: string): Promise<void> {
  const wait = Date.parse(iso) - Date.now()
  if (wait > 0) await t.sleep(wait + 50)
}
