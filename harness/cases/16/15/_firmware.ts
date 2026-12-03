/**
 * Steps shared by the 1.6 Firmware Management scripts (section 3.15). Not a case.
 *
 * "The Central System sends a UpdateFirmware.req" is triggered the way an operator does it in
 * the product: the product only forwards firmware it downloaded from a deployment-listed source
 * and verified against the operator's Manufacturer trust anchor, also for OCPP 1.6 (whose
 * UpdateFirmware.req carries no signature). The operator therefore trusts its manufacturer root,
 * asks the CSMS to prepare the image (POST /api/v1/protocol-security/{id}/firmware/prepare): two
 * operator actions the scripts do not have, run as an EXTRA MANUAL ACTION (`prepareVerifiedFirmware`).
 * It then sends `{command:'update_firmware', location}` with the verified copy's location. The
 * product rewrites the location (UpdateFirmware.req may only carry its own verified copy, not the
 * source URL), so that copy's URL is taken as the "<Firmware Download URL from test data>" of the
 * scripts and the case notes the rewrite. For OCPP 1.6 the product accepts only
 * RSA-PSS-SHA256 or ECSDSA-SHA256 signatures, so the manufacturer root and signing leaf generated
 * here are RSA keys and the image is signed with RSASSA-PSS over SHA-256. Cases declare
 * `firmwareSource: true` (pool operator, see AUTHORING.md section 8).
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext16 } from '../../../src/dsl/context16.ts'
import { FIRMWARE_IMAGE } from '../../../src/csms/runtime.ts'

type Json = Record<string, unknown>

interface FirmwareSigning16 {
  signingCertificate: string
  signature: string
  manufacturerRoot: string
}

function openssl(dir: string, args: string[]): void {
  execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' })
}

/** RSA manufacturer root, RSA code-signing leaf, RSASSA-PSS/SHA-256 signature of FIRMWARE_IMAGE. */
export function firmwareSigning16(): FirmwareSigning16 {
  const dir = mkdtempSync(join(tmpdir(), 'harness-fw16-'))
  try {
    writeFileSync(join(dir, 'root.cnf'), '[req]\ndistinguished_name=dn\n[dn]\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n')
    writeFileSync(join(dir, 'leaf.ext'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=codeSigning\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n')
    openssl(dir, ['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', 'root.key'])
    openssl(dir, ['req', '-new', '-x509', '-key', 'root.key', '-sha256', '-days', '3650', '-subj', '/CN=Harness 1.6 Manufacturer Root/O=OCPP Harness', '-config', 'root.cnf', '-extensions', 'v3', '-out', 'root.pem'])
    openssl(dir, ['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', 'leaf.key'])
    openssl(dir, ['req', '-new', '-key', 'leaf.key', '-subj', '/CN=Harness 1.6 Firmware Signer/O=OCPP Harness', '-out', 'leaf.csr'])
    openssl(dir, ['x509', '-req', '-in', 'leaf.csr', '-CA', 'root.pem', '-CAkey', 'root.key', '-CAcreateserial', '-sha256', '-days', '365', '-extfile', 'leaf.ext', '-out', 'leaf.pem'])
    writeFileSync(join(dir, 'firmware.bin'), Buffer.from(FIRMWARE_IMAGE))
    openssl(dir, ['dgst', '-sha256', '-sign', 'leaf.key', '-sigopt', 'rsa_padding_mode:pss', '-sigopt', 'rsa_pss_saltlen:digest', '-out', 'firmware.sig', 'firmware.bin'])
    const root = readFileSync(join(dir, 'root.pem'), 'utf8')
    return {
      signingCertificate: readFileSync(join(dir, 'leaf.pem'), 'utf8') + root,
      signature: readFileSync(join(dir, 'firmware.sig')).toString('base64'),
      manufacturerRoot: root,
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Operator preparation the scripts do not have (EXTRA MANUAL ACTION): trust the manufacturer root
 * and have the CSMS download and verify the signed image. Returns the CSMS's verified copy's location.
 */
export function prepareVerifiedFirmware(t: TestContext16, step: string, signing = firmwareSigning16()): Promise<string> {
  return t.extraManualAction(
    step,
    'Operator enrolls its manufacturer root as a Manufacturer trust anchor and has the CSMS download the firmware image from the deployment source and verify its signature',
    'POST /api/v1/protocol-security/{id}/trust-anchors and POST /api/v1/protocol-security/{id}/firmware/prepare',
    () => t.csms.prepareFirmware(signing),
  )
}

/** Manual part of step 1: the operator asks for UpdateFirmware with the prepared image's location. */
async function requestUpdateFirmware(t: TestContext16, location: string): Promise<void> {
  const response = await t.csms.rest('POST', `/api/v1/ocpp/${t.csms.station.chargerId}/command`, { command: 'update_firmware', location })
  if (response.ok) return
  const payload = (response.body ?? {}) as Json
  const code = String(payload.code ?? (payload.error as Json | undefined)?.code ?? '')
  if (code === 'FIRMWARE_VERIFICATION_NOT_CONFIGURED') {
    // Test-environment problem, not a CSMS result: the verdict is ERROR (harness).
    throw new Error(`Test CSMS misconfigured: UpdateFirmware answered HTTP ${response.status} ${code}; the deployment under test has no firmware artifact storage. Restart it with scripts/backend.ts`)
  }
  t.fail(`The CSMS refused the operator request UpdateFirmware: HTTP ${response.status} ${JSON.stringify(payload)}`, {
    expected: 'HTTP 202 and an UpdateFirmware.req sent to the Charge Point',
    received: payload,
  })
}

/**
 * Steps 1-2: UpdateFirmware.req, UpdateFirmware.conf. `validateLocation`: the script's Step 1
 * validation "location is <Firmware Download URL from test data>" (TC_044_1 only).
 */
export async function updateFirmware(t: TestContext16, options: { validateLocation: boolean }): Promise<void> {
  const location = await prepareVerifiedFirmware(t, '1')
  t.note(
    `<Firmware Download URL from test data>: ${location}. The product rewrites the location: the operator's image comes from ${t.csms.firmwareSourceUrl() ?? 'the deployment firmware source'}, and UpdateFirmware.req may only carry the CSMS's own verified copy, so that copy's URL is the test data (a tester configures OCTT with the URL the Central System will send).`,
  )
  await t.csmsCall({
    step: '1-2',
    action: 'UpdateFirmware',
    trigger: () => requestUpdateFirmware(t, location),
    validate: options.validateLocation ? (request) => t.equal(request.location, location, 'UpdateFirmware.req location (<Firmware Download URL from test data>)') : undefined,
    respond: {},
  })
}

export async function firmwareStatus(t: TestContext16, step: string, status: string): Promise<void> {
  await t.step(step, `FirmwareStatusNotification.req status ${status}; FirmwareStatusNotification.conf`, () => t.station.send('FirmwareStatusNotification', { status }))
}

/** "[The Charge Point reports the status of all connectors]": connectorId 0 and every connector. */
export async function allConnectors(t: TestContext16, step: string, status: 'Unavailable' | 'Available'): Promise<void> {
  await t.step(step, `StatusNotification.req ${status} for all connectors; StatusNotification.conf`, async () => {
    for (const id of [0, ...t.station.model.connectors.map((connector) => connector.id)]) await t.station.statusNotification(id, status)
  })
}

/** Steps 9-16 of TC_044_1 and TC_044_3: install, reboot, report connectors, final status. */
export async function installAndReboot(t: TestContext16, finalStatus: 'Installed' | 'InstallationFailed'): Promise<void> {
  await firmwareStatus(t, '9-10', 'Installing')
  await t.step('11-12', 'The Charge Point reboots: BootNotification.req; BootNotification.conf', async () => {
    await t.station.disconnect()
    const reconnect = await t.station.connect()
    t.assert(reconnect.ok, 'The Central System must accept the reconnection of the Charge Point after the firmware reboot', {
      expected: 'HTTP 101',
      received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
    })
    await t.station.boot()
  })
  await allConnectors(t, '13-14', 'Available')
  await firmwareStatus(t, '15-16', finalStatus)
}
