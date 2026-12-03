/**
 * Steps shared by the 1.6 Local Authorization List scripts (section 3.14). The product sends
 * GetLocalListVersion.req and SendLocalList.req from its local-auth endpoints, which wait for the
 * Charge Point's answer and report it in the HTTP outcome (OperatorApi.localListVersion,
 * sendLocalListFull, addLocalListEntry).
 *
 * After every boot the CSMS also sends a SendLocalList Full with the operator's cards on its own
 * (AUTHORING.md section 12), with the same entries as the list the scripts ask for. `settleAfterBoot`
 * waits until that request has arrived (the default handlers answer it) and returns its listVersion;
 * the scripted SendLocalList expectations then only take a request with a higher listVersion, so
 * the automatic one can never be validated as the scripted step, whatever the timing.
 */
import type { RestResponse } from '../../../src/csms/referenceCsms.ts'
import type { TestContext16 } from '../../../src/dsl/context16.ts'

type Json = Record<string, unknown>

const AUTOMATIC_LIST_TIMEOUT_MS = 10_000

/** Waits for the SendLocalList the CSMS sends by itself after the boot; its listVersion, if it came. */
export async function settleAfterBoot(t: TestContext16): Promise<number | undefined> {
  const automatic = await t.station.waitForUnsolicited('SendLocalList', AUTOMATIC_LIST_TIMEOUT_MS)
  if (!automatic) {
    t.note(`The Central System sent no SendLocalList by itself within ${AUTOMATIC_LIST_TIMEOUT_MS / 1000} s of the boot.`)
    return undefined
  }
  const version = automatic.payload.listVersion as number
  t.note(`The Central System sent SendLocalList ${String(automatic.payload.updateType)} listVersion ${version} by itself after the boot (answered by the default handler); the scripted SendLocalList must carry a higher listVersion.`)
  return version
}

/** Matches only a SendLocalList sent after the automatic one of `settleAfterBoot`. */
export function afterAutomatic(automaticVersion: number | undefined): (request: Json) => boolean {
  return (request) => automaticVersion === undefined || (typeof request.listVersion === 'number' && request.listVersion > automaticVersion)
}

/** Steps "1-2": GetLocalListVersion.req answered with `listVersion`. Returns the operator's REST outcome. */
export async function getLocalListVersion(t: TestContext16, listVersion: number, step = '1-2'): Promise<RestResponse | undefined> {
  let rest: RestResponse | undefined
  await t.csmsCall({
    step,
    action: 'GetLocalListVersion',
    trigger: async () => {
      rest = await t.csms.localListVersion()
    },
    respond: { listVersion },
  })
  t.note(`Operator GET /local-auth/{id}/version answered HTTP ${rest?.status} ${JSON.stringify(rest?.body)}`)
  return rest
}

/**
 * Steps "1-2" of TC_043_x: the Central System sends a SendLocalList.req (asked for through the
 * operator's full-list endpoint with the operator's registered card), validated with "updateType
 * should be Full" (plus `validate`), answered with `status`.
 */
export async function sendFullList(t: TestContext16, automaticVersion: number | undefined, status: string, validate?: (request: Json) => void): Promise<Json> {
  let rest: RestResponse | undefined
  const call = await t.csmsCall({
    step: '1-2',
    action: 'SendLocalList',
    match: afterAutomatic(automaticVersion),
    trigger: async () => {
      rest = await t.csms.sendLocalListFull([{ idTag: t.cfg.validIdTag }])
    },
    validate: (request) => {
      t.equal(request.updateType, 'Full', 'SendLocalList.req updateType')
      validate?.(request)
    },
    respond: { status },
  })
  t.note(`Operator POST /local-auth/{id}/list answered HTTP ${rest?.status} ${JSON.stringify(rest?.body)}`)
  return call.payload
}
