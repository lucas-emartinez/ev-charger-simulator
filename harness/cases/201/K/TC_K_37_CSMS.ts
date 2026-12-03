/**
 * TC_K_37_CSMS — Remote start transaction with charging profile - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 787. Use cases K05, F01.
 * Requirements K05.FR.02, F01.FR.08, F01.FR.09, F01.FR.11.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Manual action: the operator asks the CSMS for a RequestStartTransaction with a TxProfile.
 * The product has no operator endpoint for RequestStartTransaction (see AUTHORING.md), so the
 * case ends BLOCKED at step 1 until it does.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { firstSchedule } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_37_CSMS',
  title: 'Remote start transaction with charging profile - Success',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'RequestStartTransaction',
      trigger: () =>
        t.csms.requestStartTransaction({
          idToken: t.cfg.validIdToken,
          evseId: t.cfg.evseId,
          chargingProfile: {
            id: 1,
            stackLevel: 1,
            chargingProfilePurpose: 'TxProfile',
            chargingProfileKind: 'Relative',
            chargingSchedule: [
              { id: 1, chargingRateUnit: 'A', chargingSchedulePeriod: [{ startPeriod: 0, limit: 8, numberPhases: 3 }] },
            ],
          },
        }),
      validate: (request) => {
        t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'idToken.type')
        t.equal(request.evseId, t.cfg.evseId, 'RequestStartTransactionRequest.evseId')
        t.present(request.chargingProfile, 'RequestStartTransactionRequest.chargingProfile')
        const { profile, schedule } = firstSchedule({ chargingProfile: request.chargingProfile })
        t.equal(profile.chargingProfilePurpose, 'TxProfile', 'chargingProfile.chargingProfilePurpose')
        t.absent(profile.transactionId, 'chargingProfile.transactionId')
        t.oneOf(profile.chargingProfileKind, ['Relative', 'Absolute'], 'chargingProfile.chargingProfileKind')
        if (profile.chargingProfileKind === 'Relative') t.absent(schedule.startSchedule, 'chargingSchedule.startSchedule')
        if (profile.chargingProfileKind === 'Absolute') t.present(schedule.startSchedule, 'chargingSchedule.startSchedule')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest triggerReason RemoteStart with transactionInfo.remoteStartId; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'RemoteStart',
        remoteStartId: call.payload.remoteStartId as number,
        idToken: call.payload.idToken as typeof t.cfg.validIdToken,
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
      })
      void response
    })
  },
})
