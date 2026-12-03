/**
 * TC_011_2_CSMS — Remote Start Charging Session – Time Out
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.4.3, Table 126, printed page 114.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked to start through its operator remote start with `<Configured Valid IdTag>`
 * (one of the operator's own cards). After Preparing no cable is plugged in: the Charge Point
 * waits its own configured ConnectionTimeOut (configuration key, seconds) and reports the
 * connector Available again.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { getConfiguration16 } from '../../../src/station/model16.ts'

export default defineCase16({
  id: 'TC_011_2_CSMS',
  title: 'Remote Start Charging Session – Time Out',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  timeoutMs: 180_000,
  async run(t) {
    const connectorId = t.cfg.connectorId
    const connectionTimeOutS = Number(getConfiguration16(t.station.model, 'ConnectionTimeOut'))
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
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'Authorize.conf idTagInfo.status')
    })
    await t.step('5-6', 'StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    await t.sleep(connectionTimeOutS * 1000)
    await t.step('7-8', '[After the configured connection timeout has been reached] StatusNotification.req Available; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
  },
})
