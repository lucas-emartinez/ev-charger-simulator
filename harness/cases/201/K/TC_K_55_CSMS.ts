/**
 * TC_K_55_CSMS — Charging with load leveling based on High Level Communication - EV charging profile exceeds limits
 * OCPP 2.0.1 Edition 4 Part 6, printed page 795. Use cases K15, K16, K17.
 * Requirements K15.FR.12, K15.FR.13, K16.FR.07, K16.FR.08, K17.FR.12, K17.FR.13.
 * Before: State is Authorized, State is EVConnectedPreSession.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { authorizedAndConnected, needsThenProfile, notifyEvSchedule } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_55_CSMS',
  title: 'Charging with load leveling based on High Level Communication - EV charging profile exceeds limits',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await authorizedAndConnected(t)
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable states Authorized/EVConnectedPreSession did not start a transaction')
    // Steps 1-4: needs, answered Accepted; the CSMS sends the first TxProfile (step 3).
    const first = await needsThenProfile(t, transaction.id, { needs: '1-2', profile: '3-4' }, { allowProcessing: false })
    // Steps 5-6: a schedule that exceeds the limits of the profile of step 3 must be Rejected.
    await t.step('5-6', 'NotifyEVChargingScheduleRequest with a schedule that exceeds the limits of step 3; NotifyEVChargingScheduleResponse status Rejected', () =>
      notifyEvSchedule(t, first, 'Rejected', true),
    )
    // Steps 7-8 and 9-10: the CSMS renegotiates with a new SetChargingProfile.
    const renegotiated = t.station.expectCall('SetChargingProfile', {
      step: '9-10',
      match: (request) => (request.chargingProfile as Record<string, unknown> | undefined)?.chargingProfilePurpose === 'TxProfile',
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(t.get(request, 'chargingProfile.chargingProfilePurpose'), 'TxProfile', 'chargingProfilePurpose')
        t.equal(t.get(request, 'chargingProfile.transactionId'), transaction.id, 'transactionId')
      },
      respond: { status: 'Accepted' },
    })
    renegotiated.catch(() => undefined)
    await t.step('7-8', 'TransactionEventRequest ChargingStateChanged / Charging; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging' }),
    )
    const second = (await renegotiated).payload.chargingProfile as Record<string, unknown>
    // Steps 11-12: the schedule provided at step 9 is accepted.
    await t.step('11-12', 'NotifyEVChargingScheduleRequest with the schedule of step 9; NotifyEVChargingScheduleResponse status Accepted', () =>
      notifyEvSchedule(t, second, 'Accepted'),
    )
  },
})
