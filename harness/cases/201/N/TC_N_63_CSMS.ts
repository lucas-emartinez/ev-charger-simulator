/**
 * TC_N_63_CSMS — Clear Customer Information - Clear and report - customerCertificate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 867. Use case N10. Requirements N10.FR.08.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the CustomerInformation request is provoked through the
 * protocol-control operator endpoint. Fields the script does not list (`clear` or `report` when not
 * validated) are set to false.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { newRequestId } from './n-common.ts'

// <customer certificate hash data>: the hash data of the customer certificate the operator wants cleared.
const certificateHashData = {
  hashAlgorithm: 'SHA256',
  issuerNameHash: '6f9d2e9a4b3c1d8e7f60a5b4c3d2e1f0a9b8c7d6e5f40312a1b0c9d8e7f6a5b4',
  issuerKeyHash: '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809',
  serialNumber: '0A1B2C3D4E5F',
}

export default defineCase({
  id: 'TC_N_63_CSMS',
  title: 'Clear Customer Information - Clear and report - customerCertificate',
  profile: 'ISO 15118 Support',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'CustomerInformation',
      trigger: () => t.csms.sendAction('CustomerInformation', { requestId: newRequestId(), report: true, clear: true, customerCertificate: certificateHashData }),
      validate: (request) => {
        t.equal(request.report, true, 'CustomerInformationRequest.report')
        t.equal(request.clear, true, 'CustomerInformationRequest.clear')
        t.equal(request.customerCertificate, certificateHashData, 'CustomerInformationRequest.customerCertificate')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'NotifyCustomerInformationRequest; CSMS responds with NotifyCustomerInformationResponse', () =>
      t.station.send('NotifyCustomerInformation', {
        data: 'Cleared the customer certificate.',
        seqNo: 0,
        generatedAt: t.station.now(),
        requestId: call.payload.requestId as number,
        tbc: false,
      }),
    )
  },
})
