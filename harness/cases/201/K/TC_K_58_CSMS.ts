/**
 * TC_K_58_CSMS — Renegotiating a Charging Schedule - Initiated by CSMS
 * OCPP 2.0.1 Edition 4 Part 6, printed page 798. Use case K16. Requirement K16.FR.06.
 * Before: State is Authorized AND EVConnectedPreSession AND ISO15118SmartCharging.
 * The script has no manual action for step 1; the operator asks the CSMS (generic protocol
 * control) to send a TxProfile for the ongoing transaction.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { authorizedAndConnected, iso15118SmartCharging, notifyEvSchedule, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_58_CSMS',
  title: 'Renegotiating a Charging Schedule - Initiated by CSMS',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await authorizedAndConnected(t)
    await t.step('ISO15118SmartCharging', 'Before: reusable state ISO15118SmartCharging', () => iso15118SmartCharging(t))
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('No ongoing transaction after ISO15118SmartCharging')
    const call = await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === 31,
      trigger: () =>
        sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, id: 31, stackLevel: 2, purpose: 'TxProfile', kind: 'Relative', limit: 10, startSchedule: null, transactionId: transaction.id })),
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(t.get(request, 'chargingProfile.chargingProfilePurpose'), 'TxProfile', 'chargingProfilePurpose')
        t.equal(t.get(request, 'chargingProfile.transactionId'), transaction.id, 'transactionId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'NotifyEVChargingScheduleRequest with the schedule of step 1; NotifyEVChargingScheduleResponse status Accepted', () =>
      notifyEvSchedule(t, call.payload.chargingProfile as Record<string, unknown>, 'Accepted'),
    )
  },
})
