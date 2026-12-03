/**
 * TC_K_60_CSMS — Set Charging Profile - TxProfile with ongoing transaction on the specified EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 786. Use case K01. Requirements K01.FR.03, K01.FR.31.
 * Before: State is EnergyTransferStarted.
 * The script accepts Relative or Absolute; the manual action asks for Relative.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { firstSchedule, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_60_CSMS',
  title: 'Set Charging Profile - TxProfile with ongoing transaction on the specified EVSE',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable state EnergyTransferStarted did not start a transaction')
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.chargingProfilePurpose') === 'TxProfile',
      trigger: () =>
        sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, purpose: 'TxProfile', kind: 'Relative', limit: 8, startSchedule: null, transactionId: transaction.id })),
      validate: (request) => {
        const { profile, schedule } = firstSchedule(request)
        t.equal(profile.chargingProfilePurpose, 'TxProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(profile.transactionId, transaction.id, 'chargingProfile.transactionId')
        t.oneOf(profile.chargingProfileKind, ['Relative', 'Absolute'], 'chargingProfile.chargingProfileKind')
        if (profile.chargingProfileKind === 'Relative') t.absent(schedule.startSchedule, 'chargingSchedule.startSchedule')
        if (profile.chargingProfileKind === 'Absolute') t.present(schedule.startSchedule, 'chargingSchedule.startSchedule')
      },
      respond: { status: 'Accepted' },
    })
  },
})
