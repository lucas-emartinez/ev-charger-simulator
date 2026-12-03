/**
 * TC_N_46_CSMS — Clear Customer Information - Update Local Authorization List
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 872-873. Use cases N10 / D01. Requirements N10.FR.02, N10.FR.08,
 * D01.FR.01, D01.FR.06, D01.FR.18.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * Memory State: "A local authorization list with <Configured valid_idtoken_idtoken> is configured". The CSMS
 * pushes it itself after boot (SendLocalList Full with the registered token); the case waits for that and
 * answers it as a station would. Only if the CSMS never sends it does the case install the entry in the
 * Test System's own memory (noted in the report).
 * Step 5 manual action: "If not triggered automatically, trigger CSMS to send SendLocalListRequest". The case
 * first waits for the CSMS to send the Differential update by itself; if it does not, it triggers it through
 * the operator endpoint and says so in the report.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { FailError } from '../../../src/dsl/verdict.ts'
import { newRequestId } from './n-common.ts'

export default defineCase({
  id: 'TC_N_46_CSMS',
  title: 'Clear Customer Information - Update Local Authorization List',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const token = t.cfg.validIdToken
    // Memory State: local authorization list containing the valid idToken.
    const list = t.station.model.localList
    const listKey = `${token.type}:${token.idToken.toLowerCase()}` // key used by the station model
    const deadline = Date.now() + 8000
    while (!list.entries.has(listKey) && Date.now() < deadline) await t.sleep(100)
    if (list.entries.has(listKey)) {
      t.note(`Memory State: local list version ${list.version} with the valid idToken was installed by the CSMS (SendLocalList Full).`)
    } else {
      list.entries.set(listKey, { idToken: token, idTokenInfo: { status: 'Accepted' } })
      list.version = Math.max(list.version, 1)
      t.note(`Memory State: the CSMS did not send a local list with the valid idToken within 8 s; installed it in the Test System memory (version ${list.version}).`)
    }
    const configuredVersion = list.version

    const call = await t.csmsCall({
      step: '1-2',
      action: 'CustomerInformation',
      // Manual action: "Trigger CSMS to CustomerInformationRequest to both report and clear token <valid idToken>".
      trigger: () => t.csms.sendAction('CustomerInformation', { requestId: newRequestId(), report: true, clear: true, idToken: token }),
      validate: (request) => {
        t.equal(request.report, true, 'CustomerInformationRequest.report')
        t.equal(request.clear, true, 'CustomerInformationRequest.clear')
        t.equal(t.get(request, 'idToken.idToken'), token.idToken, 'CustomerInformationRequest.idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), token.type, 'CustomerInformationRequest.idToken.type')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'NotifyCustomerInformationRequest; CSMS responds with NotifyCustomerInformationResponse', () =>
      t.station.send('NotifyCustomerInformation', {
        data: 'Cleared the authorization entry of the configured idToken.',
        seqNo: 0,
        generatedAt: t.station.now(),
        requestId: call.payload.requestId as number,
        tbc: false,
      }),
    )

    const isDifferential = (request: Record<string, unknown>) => request.updateType === 'Differential'
    const validate = (request: Record<string, unknown>) => {
      t.equal(request.updateType, 'Differential', 'SendLocalListRequest.updateType')
      t.equal(request.versionNumber, configuredVersion + 1, 'SendLocalListRequest.versionNumber (configured local list version + 1)')
      t.equal(t.get(request, 'localAuthorizationList[0].idToken.idToken'), token.idToken, 'SendLocalListRequest.localAuthorizationList[0].idToken.idToken')
      t.equal(t.get(request, 'localAuthorizationList[0].idToken.type'), token.type, 'SendLocalListRequest.localAuthorizationList[0].idToken.type')
      t.absent(t.get(request, 'localAuthorizationList[0].idTokenInfo'), 'SendLocalListRequest.localAuthorizationList[0].idTokenInfo')
    }
    let triggeredAutomatically = true
    try {
      await t.csmsCall({ step: '5-6', action: 'SendLocalList', match: isDifferential, timeoutMs: 6000, validate, respond: { status: 'Accepted' } })
    } catch (error) {
      if (!(error instanceof FailError) || !/did not send SendLocalListRequest/.test(error.detail.message)) throw error
      triggeredAutomatically = false
    }
    if (!triggeredAutomatically) {
      t.note('The CSMS did not send the Differential SendLocalListRequest by itself after clearing the customer information; it was triggered through the operator endpoint.')
      await t.csmsCall({
        step: '5-6',
        action: 'SendLocalList',
        match: isDifferential,
        // Manual action: "If not triggered automatically, trigger CSMS to send SendLocalListRequest" with the
        // token removed. Done with the product's own local-list removal, so the CSMS computes the version and
        // the entry itself (a pass-through payload written here would only validate the harness).
        trigger: async () => {
          const response = await t.csms.rest('POST', `/api/v1/local-auth/${t.csms.station.chargerId}/remove`, { id_token: token.idToken })
          if (response.status === 404 || response.status === 405) t.blocked('Local Authorization List removal', `POST /local-auth/{id}/remove answered HTTP ${response.status}`)
          if (!response.ok) t.fail('The CSMS refused to send a Differential Local Authorization List that removes the token', { expected: 'HTTP 2xx', received: `HTTP ${response.status} ${JSON.stringify(response.body)}` })
        },
        validate,
        respond: { status: 'Accepted' },
      })
    }
  },
})
