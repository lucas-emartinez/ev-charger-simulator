/**
 * TC_N_62_CSMS — Clear Customer Information - Clear and report - customerIdentifier
 * OCPP 2.0.1 Edition 4 Part 6, printed page 866. Use case N10. Requirements N10.FR.08.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the CustomerInformation request is provoked through the
 * protocol-control operator endpoint. Fields the script does not list (`clear` or `report` when not
 * validated) are set to false.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { newRequestId } from './n-common.ts'

export default defineCase({
  id: 'TC_N_62_CSMS',
  title: 'Clear Customer Information - Clear and report - customerIdentifier',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'CustomerInformation',
      trigger: () => t.csms.sendAction('CustomerInformation', { requestId: newRequestId(), report: true, clear: true, customerIdentifier: 'OpenChargeAlliance' }),
      validate: (request) => {
        t.equal(request.report, true, 'CustomerInformationRequest.report')
        t.equal(request.clear, true, 'CustomerInformationRequest.clear')
        t.equal(request.customerIdentifier, 'OpenChargeAlliance', 'CustomerInformationRequest.customerIdentifier')
        t.absent(request.idToken, 'CustomerInformationRequest.idToken')
        t.absent(request.customerCertificate, 'CustomerInformationRequest.customerCertificate')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'NotifyCustomerInformationRequest; CSMS responds with NotifyCustomerInformationResponse', () =>
      t.station.send('NotifyCustomerInformation', {
        data: 'Cleared customer data for OpenChargeAlliance.',
        seqNo: 0,
        generatedAt: t.station.now(),
        requestId: call.payload.requestId as number,
        tbc: false,
      }),
    )
  },
})
