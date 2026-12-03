/**
 * TC_K_57_CSMS — Renegotiating a Charging Schedule - Initiated by EV
 * OCPP 2.0.1 Edition 4 Part 6, printed page 797. Use case K17.
 * Requirements K17.FR.02, K17.FR.03, K17.FR.05, K17.FR.07, K17.FR.11.
 * Before: State is Authorized AND EVConnectedPreSession AND ISO15118SmartCharging.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { authorizedAndConnected, iso15118SmartCharging, needsThenProfile, notifyEvSchedule } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_57_CSMS',
  title: 'Renegotiating a Charging Schedule - Initiated by EV',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await authorizedAndConnected(t)
    await t.step('ISO15118SmartCharging', 'Before: reusable state ISO15118SmartCharging', () => iso15118SmartCharging(t))
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('No ongoing transaction after ISO15118SmartCharging')
    const profile = await needsThenProfile(t, transaction.id, { needs: '1-2', profile: '3-4' }, { allowProcessing: true })
    await t.step('5-6', 'NotifyEVChargingScheduleRequest with the schedule of step 3; NotifyEVChargingScheduleResponse status Accepted', () =>
      notifyEvSchedule(t, profile, 'Accepted'),
    )
  },
})
