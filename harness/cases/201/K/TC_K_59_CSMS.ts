/**
 * TC_K_59_CSMS — Renegotiating a Charging Schedule - Initiated by CSMS - Send NotifyEVChargingNeeds
 * OCPP 2.0.1 Edition 4 Part 6, printed page 799. Use case K16. Requirement K16.FR.12.
 * Before: State is Authorized AND EVConnectedPreSession AND ISO15118SmartCharging.
 * Manual action: Trigger SetChargingProfile (evseId, TxProfile, transactionId of the session).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { authorizedAndConnected, iso15118SmartCharging, needsThenProfile, notifyEvSchedule, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_59_CSMS',
  title: 'Renegotiating a Charging Schedule - Initiated by CSMS - Send NotifyEVChargingNeeds',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await authorizedAndConnected(t)
    await t.step('ISO15118SmartCharging', 'Before: reusable state ISO15118SmartCharging', () => iso15118SmartCharging(t))
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('No ongoing transaction after ISO15118SmartCharging')
    const first = await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === 32,
      trigger: () =>
        sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, id: 32, stackLevel: 2, purpose: 'TxProfile', kind: 'Relative', limit: 10, startSchedule: null, transactionId: transaction.id })),
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(t.get(request, 'chargingProfile.chargingProfilePurpose'), 'TxProfile', 'chargingProfilePurpose')
        t.equal(t.get(request, 'chargingProfile.transactionId'), transaction.id, 'transactionId')
      },
      respond: { status: 'Accepted' },
    })
    void first
    // Steps 3-6: the Test System sends the needs again; the CSMS answers and sends a TxProfile.
    const second = await needsThenProfile(t, transaction.id, { needs: '3-4', profile: '5-6' }, { allowProcessing: true })
    await t.step('7-8', 'NotifyEVChargingScheduleRequest with the schedule of step 5; NotifyEVChargingScheduleResponse status Accepted', () =>
      notifyEvSchedule(t, second, 'Accepted'),
    )
  },
})
