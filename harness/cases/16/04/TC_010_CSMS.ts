/**
 * TC_010_CSMS — Remote Start Charging Session – Cable Plugged in First
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.4.1, Table 124, printed pages 111-112.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Step 3 has no manual action printed; the CSMS is asked to start through its operator remote
 * start (the product accepts one of the operator's own RFID cards, so the configured valid idTag
 * is used). The script has no tool validation of RemoteStartTransaction.req. The Charge Point
 * then authorizes and starts with the idTag the CSMS sent (AuthorizeRemoteTxRequests = true).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_010_CSMS',
  title: 'Remote Start Charging Session – Cable Plugged in First',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    await t.step('1-2', '[EV driver plugs in the cable] StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    const call = await t.csmsCall({
      step: '3-4',
      action: 'RemoteStartTransaction',
      trigger: () => t.csms.remoteStartTransaction({ idTag: t.cfg.validIdTag, connectorId }),
      validate: (request) => {
        t.equal(request.idTag, t.cfg.validIdTag, 'RemoteStartTransaction.req idTag (<Configured Valid IdTag>, as requested in the operator action)')
        t.equal(request.connectorId, connectorId, 'RemoteStartTransaction.req connectorId (<Configured ConnectorId>, as requested in the operator action)')
      },
      respond: { status: 'Accepted' },
    })
    const idTag = String(call.payload.idTag)
    await t.step('5-6', 'Authorize.req with the idTag of the RemoteStartTransaction.req; Authorize.conf', async () => {
      const response = await t.station.authorize(idTag)
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'Authorize.conf idTagInfo.status')
    })
    await t.step('7-8', 'StartTransaction.req; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId, idTag })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('9-10', 'StatusNotification.req Charging; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Charging'))
  },
})
