/**
 * TC_059_CSMS — Remote Start Transaction with Charging Profile
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.19.4, Table 177, printed pages 153-154.
 * Feature profile: SmartCharging. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The RemoteStartTransaction.req is asked for through the operator's remote start
 * (request_start_transaction) with `<Configured valid IdTag>` (the product accepts only the
 * operator's own cards), `<Configured ConnectorId>` and an Absolute TxProfile without
 * transactionId written by the operator. The Step 8 validation "The status is Accepted" is
 * StartTransaction.conf idTagInfo.status.
 *
 * The product has no 1.6 path that builds the remote start's profile itself: it relays the
 * operator's chargingProfile (after checking it is a TxProfile without transactionId). The Step 1
 * profile validations therefore show relaying, not generation; the adapter records the profile as
 * PASS-THROUGH and the runner notes it next to the verdict.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { checkTxProfileKind, firstPeriod, newProfileId, profile16 } from './_smartCharging.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_059_CSMS',
  title: 'Remote Start Transaction with Charging Profile',
  profile: 'SmartCharging',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    const chargingProfile = profile16({ connectorId, chargingProfileId: newProfileId(), purpose: 'TxProfile', kind: 'Absolute' }).csChargingProfiles as Json
    const call = await t.csmsCall({
      step: '1-2',
      action: 'RemoteStartTransaction',
      trigger: () => t.csms.remoteStartTransaction({ idTag: t.cfg.validIdTag, connectorId, chargingProfile }),
      validate: (request) => {
        const profile = (request.chargingProfile ?? {}) as Json
        t.equal(request.idTag, t.cfg.validIdTag, 'RemoteStartTransaction.req idTag (<Configured valid IdTag>)')
        t.equal(request.connectorId, connectorId, 'RemoteStartTransaction.req connectorId (<Configured ConnectorId>)')
        t.equal(profile.chargingProfilePurpose, 'TxProfile', 'RemoteStartTransaction.req chargingProfile.chargingProfilePurpose')
        t.absent(profile.transactionId, 'RemoteStartTransaction.req chargingProfile.transactionId')
        t.equal(firstPeriod(profile).startPeriod, 0, 'RemoteStartTransaction.req first chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
        checkTxProfileKind(t, profile, 'csChargingProfiles')
      },
      respond: { status: 'Accepted' },
    })
    const idTag = String(call.payload.idTag)
    const requestedConnector = call.payload.connectorId as number
    await t.step('3-4', 'Authorize.req with the idTag from step 1; Authorize.conf', async () => {
      const response = await t.station.authorize(idTag)
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'Authorize.conf idTagInfo.status')
    })
    await t.step('5-6', '[The charging cable is plugged in] StatusNotification.req Preparing on the connectorId from step 1; StatusNotification.conf', () =>
      t.station.statusNotification(requestedConnector, 'Preparing'),
    )
    await t.step('7-8', 'StartTransaction.req with the idTag and connectorId from step 1; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId: requestedConnector, idTag })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('9-10', 'StatusNotification.req Charging on the connectorId from step 1; StatusNotification.conf', () => t.station.statusNotification(requestedConnector, 'Charging'))
  },
})
