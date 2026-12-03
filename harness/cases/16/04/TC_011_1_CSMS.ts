/**
 * TC_011_1_CSMS — Remote Start Charging Session – Remote Start First
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.4.2, Table 125, printed pages 112-114.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The document prints the Central System validations under "Step 6 (Authorize.conf)" and
 * "Step 8 (StartTransaction.conf)", but in its own scenario Authorize.conf is step 4 and step 6
 * is a StatusNotification.conf. The validation is asserted on the message it names
 * (Authorize.conf, step 3-4). The CSMS is asked to start through its operator remote start with
 * the configured valid idTag (one of the operator's own cards); the script has no tool
 * validation of RemoteStartTransaction.req.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_011_1_CSMS',
  title: 'Remote Start Charging Session – Remote Start First',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    const call = await t.csmsCall({
      step: '1-2',
      action: 'RemoteStartTransaction',
      trigger: () => t.csms.remoteStartTransaction({ idTag: t.cfg.validIdTag, connectorId }),
      validate: (request) => {
        t.equal(request.idTag, t.cfg.validIdTag, 'RemoteStartTransaction.req idTag (<Configured Valid IdTag>, as requested in the operator action)')
        t.equal(request.connectorId, connectorId, 'RemoteStartTransaction.req connectorId (<Configured ConnectorId>, as requested in the operator action)')
      },
      respond: { status: 'Accepted' },
    })
    const idTag = String(call.payload.idTag)
    await t.step('3-4', 'Authorize.req with the idTag of the RemoteStartTransaction.req; Authorize.conf', async () => {
      const response = await t.station.authorize(idTag)
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'Authorize.conf idTagInfo.status (printed under "Step 6")')
    })
    await t.step('5-6', 'StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    await t.step('7-8', '[EV driver plugs in the cable] StartTransaction.req; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId, idTag })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('9-10', 'StatusNotification.req Charging; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Charging'))
  },
})
