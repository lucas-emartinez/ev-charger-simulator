/**
 * TC_N_30_CSMS — Clear Customer Information - Clear and report + data
 * OCPP 2.0.1 Edition 4 Part 6, printed page 863. Use case N10. Requirements N10.FR.08.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the CustomerInformation request is provoked through the
 * protocol-control operator endpoint. Fields the script does not list (`clear` or `report` when not
 * validated) are set to false.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { newRequestId } from './n-common.ts'

export default defineCase({
  id: 'TC_N_30_CSMS',
  title: 'Clear Customer Information - Clear and report + data',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'CustomerInformation',
      trigger: () => t.csms.sendAction('CustomerInformation', { requestId: newRequestId(), report: true, clear: true, idToken: t.cfg.validIdToken }),
      validate: (request) => {
        t.equal(request.report, true, 'CustomerInformationRequest.report')
        t.equal(request.clear, true, 'CustomerInformationRequest.clear')
        t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'CustomerInformationRequest.idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'CustomerInformationRequest.idToken.type')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'NotifyCustomerInformationRequest; CSMS responds with NotifyCustomerInformationResponse', () =>
      t.station.send('NotifyCustomerInformation', {
        data: 'Cleared 1 authorization cache entry for the configured idToken.',
        seqNo: 0,
        generatedAt: t.station.now(),
        requestId: call.payload.requestId as number,
        tbc: false,
      }),
    )
  },
})
