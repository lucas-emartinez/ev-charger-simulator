/**
 * TC_N_29_CSMS — Get Customer Information - Not Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 862. Use case N09. Requirements N09.FR.01, .04.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the CustomerInformation request is provoked through the
 * protocol-control operator endpoint. Fields the script does not list (`clear` or `report` when not
 * validated) are set to false.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { newRequestId } from './n-common.ts'

export default defineCase({
  id: 'TC_N_29_CSMS',
  title: 'Get Customer Information - Not Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'CustomerInformation',
      trigger: () => t.csms.sendAction('CustomerInformation', { requestId: newRequestId(), report: true, clear: false, idToken: t.cfg.validIdToken }),
      validate: (request) => {
        t.equal(request.report, true, 'CustomerInformationRequest.report')
        t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'CustomerInformationRequest.idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'CustomerInformationRequest.idToken.type')
      },
      respond: { status: 'Rejected' },
    })
  },
})
