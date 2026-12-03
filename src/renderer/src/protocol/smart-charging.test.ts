import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { ChargingProfileRegistry } from '../stores/charging-profile-store'
import { evseRatedPowerKw } from '../simulation/power-limit'
import type { ProtocolContext } from './base'
import { handleV16IncomingCall } from './v16/incoming'
import { handleV201IncomingCall } from './v201/incoming'
import { compositeSchedule } from './smart-charging'

const config = {
  evses: [
    { id: 1, connectors: [{ id: 1, type: 'cCCS2' as const, maxPowerKw: 150, maxVoltage: 500, maxAmperage: 300 }] },
    {
      id: 2,
      connectors: [{
        id: 1, type: 'sType2' as const, maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32,
        phaseConfig: { count: 3 as const },
      }],
    },
  ],
}

function context(transactions: Record<number, string | number> = {}): ProtocolContext {
  return {
    profiles: new ChargingProfileRegistry(),
    ratedPowerKw: (id) => evseRatedPowerKw(config, id),
    activeTransactionId: (id) => transactions[id] ?? null,
  }
}

const txProfile = (extra: Record<string, unknown> = {}) => ({
  ...txDefault(5000), chargingProfilePurpose: 'TxProfile', ...extra,
})

const txDefault = (limit: number) => ({
  stackLevel: 0,
  chargingProfilePurpose: 'TxDefaultProfile',
  chargingProfileKind: 'Absolute',
  chargingSchedule: { chargingRateUnit: 'W', chargingSchedulePeriod: [{ startPeriod: 0, limit }] },
})

describe('OCPP 1.6 smart charging', () => {
  test('SetChargingProfile installs on this charger and limits its EVSE', () => {
    const ctx = context()
    const result = handleV16IncomingCall('SetChargingProfile', {
      connectorId: 2,
      csChargingProfiles: { chargingProfileId: 9, ...txDefault(7000) },
    }, ctx)
    assert.equal(result.response.status, 'Accepted')
    assert.equal(ctx.profiles.getEffectiveLimitKw(2), 7)
    assert.equal(ctx.profiles.getEffectiveLimitKw(1), null)
  })

  test('SetChargingProfile on an unknown connector is rejected', () => {
    const ctx = context()
    const result = handleV16IncomingCall('SetChargingProfile', {
      connectorId: 7,
      csChargingProfiles: { chargingProfileId: 9, ...txDefault(7000) },
    }, ctx)
    assert.equal(result.response.status, 'Rejected')
    assert.equal(ctx.profiles.list().length, 0)
  })

  test('GetCompositeSchedule reports the rated power, not a fixed number', () => {
    const result = handleV16IncomingCall('GetCompositeSchedule', { connectorId: 2, duration: 600 }, context())
    const schedule = result.response.chargingSchedule as { chargingSchedulePeriod: { limit: number }[] }
    assert.equal(schedule.chargingSchedulePeriod[0].limit, 22000)
  })

  test('GetCompositeSchedule caps an installed limit above the rating', () => {
    const ctx = context()
    ctx.profiles.install(2, { chargingProfileId: 1, ...txDefault(50000) } as never)
    const result = handleV16IncomingCall('GetCompositeSchedule', { connectorId: 2, duration: 600 }, ctx)
    const schedule = result.response.chargingSchedule as { chargingSchedulePeriod: { limit: number }[] }
    assert.equal(schedule.chargingSchedulePeriod[0].limit, 22000)
  })
})

describe('OCPP 2.0.1 smart charging', () => {
  test('SetChargingProfile installs on this charger and limits its EVSE', () => {
    const ctx = context()
    const result = handleV201IncomingCall('SetChargingProfile', {
      evseId: 1,
      chargingProfile: { id: 4, ...txDefault(11000), chargingSchedule: [txDefault(11000).chargingSchedule] },
    }, ctx)
    assert.equal(result.response.status, 'Accepted')
    assert.equal(ctx.profiles.getEffectiveLimitKw(1), 11)
    assert.equal(ctx.profiles.getEffectiveLimitKw(2), null)
  })

  test('GetCompositeSchedule reports the rated power with the required fields', () => {
    const result = handleV201IncomingCall('GetCompositeSchedule', { evseId: 1, duration: 300 }, context())
    const schedule = result.response.schedule as Record<string, unknown> & { chargingSchedulePeriod: { limit: number }[] }
    assert.equal(result.response.status, 'Accepted')
    assert.equal(schedule.chargingSchedulePeriod[0].limit, 150000)
    assert.equal(schedule.duration, 300)
    assert.equal(typeof schedule.scheduleStart, 'string')
  })

  test('GetCompositeSchedule on an unknown EVSE is rejected', () => {
    const result = handleV201IncomingCall('GetCompositeSchedule', { evseId: 9, duration: 300 }, context())
    assert.equal(result.response.status, 'Rejected')
  })
})

describe('SetChargingProfile purpose rules', () => {
  test('OCPP 1.6 rejects a TxProfile without a transaction, on connector 0 or for another transaction', () => {
    const idle = context()
    const set16 = (ctx: ProtocolContext, connectorId: number, profile: Record<string, unknown>) =>
      handleV16IncomingCall('SetChargingProfile', { connectorId, csChargingProfiles: { chargingProfileId: 5, ...profile } }, ctx)
        .response.status
    assert.equal(set16(idle, 1, txProfile()), 'Rejected')
    const busy = context({ 1: 77 })
    assert.equal(set16(busy, 0, txProfile()), 'Rejected')
    assert.equal(set16(busy, 1, txProfile({ transactionId: 78 })), 'Rejected')
    assert.equal(busy.profiles.list().length, 0)
    assert.equal(set16(busy, 1, txProfile()), 'Accepted')
    assert.equal(set16(busy, 1, txProfile({ transactionId: 77 })), 'Accepted')
  })

  test('OCPP 1.6 accepts ChargePointMaxProfile only on connector 0', () => {
    const ctx = context()
    const max = { chargingProfileId: 6, ...txDefault(20000), chargingProfilePurpose: 'ChargePointMaxProfile' }
    assert.equal(handleV16IncomingCall('SetChargingProfile', { connectorId: 1, csChargingProfiles: max }, ctx).response.status, 'Rejected')
    assert.equal(handleV16IncomingCall('SetChargingProfile', { connectorId: 0, csChargingProfiles: max }, ctx).response.status, 'Accepted')
  })

  test('OCPP 2.0.1 requires the TxProfile to name the running transaction', () => {
    const ctx = context({ 1: 'tx-1' })
    const set201 = (evseId: number, profile: Record<string, unknown>) =>
      handleV201IncomingCall('SetChargingProfile', { evseId, chargingProfile: { id: 5, ...profile } }, ctx).response.status
    assert.equal(set201(1, txProfile()), 'Rejected')
    assert.equal(set201(1, txProfile({ transactionId: 'tx-2' })), 'Rejected')
    assert.equal(set201(2, txProfile({ transactionId: 'tx-1' })), 'Rejected')
    assert.equal(set201(0, txProfile({ transactionId: 'tx-1' })), 'Rejected')
    assert.equal(set201(1, { ...txDefault(20000), chargingProfilePurpose: 'ChargingStationMaxProfile' }), 'Rejected')
    assert.equal(set201(1, txProfile({ transactionId: 'tx-1' })), 'Accepted')
    assert.equal(ctx.profiles.getEffectiveLimitKw(1), 5)
  })

  test('the remote start carries its TxProfile and rejects other purposes', () => {
    const v16 = handleV16IncomingCall('RemoteStartTransaction', {
      connectorId: 1, idTag: 'A', chargingProfile: { chargingProfileId: 3, ...txProfile() },
    }, context())
    assert.equal(v16.response.status, 'Accepted')
    const effect = v16.sideEffects?.[0]
    assert.equal(effect?.type, 'REMOTE_START')
    assert.equal(effect?.type === 'REMOTE_START' && effect.data.chargingProfile?.chargingProfilePurpose, 'TxProfile')
    const v201 = handleV201IncomingCall('RequestStartTransaction', {
      evseId: 1, remoteStartId: 1, idToken: { idToken: 'A', type: 'ISO14443' },
      chargingProfile: { id: 3, ...txDefault(5000) },
    }, context())
    assert.equal(v201.response.status, 'Rejected')
  })
})

describe('GetCompositeSchedule reports what the meter enforces', () => {
  type Periods = { chargingRateUnit: string; chargingSchedulePeriod: { startPeriod: number; limit: number }[] }
  const v16Schedule = (ctx: ProtocolContext, extra: Record<string, unknown> = {}) =>
    handleV16IncomingCall('GetCompositeSchedule', { connectorId: 2, duration: 3600, ...extra }, ctx)
      .response.chargingSchedule as Periods

  test('TxDefault and ChargePointMax together give the lower of the two', () => {
    const ctx = context()
    ctx.profiles.install(2, { chargingProfileId: 1, ...txDefault(11000), stackLevel: 1 } as never)
    ctx.profiles.install(0, {
      chargingProfileId: 2, ...txDefault(7000), chargingProfilePurpose: 'ChargePointMaxProfile',
    } as never)
    assert.equal(ctx.profiles.getEffectiveLimitKw(2), 7)
    assert.deepEqual(v16Schedule(ctx).chargingSchedulePeriod, [{ startPeriod: 0, limit: 7000 }])
    const v201 = handleV201IncomingCall('GetCompositeSchedule', { evseId: 2, duration: 3600 }, ctx)
      .response.schedule as Periods
    assert.deepEqual(v201.chargingSchedulePeriod, [{ startPeriod: 0, limit: 7000 }])
  })

  test('an expired profile is not reported', () => {
    const ctx = context()
    ctx.profiles.install(2, {
      chargingProfileId: 1, ...txDefault(3000), validTo: new Date(Date.now() - 60_000).toISOString(),
    } as never)
    assert.deepEqual(v16Schedule(ctx).chargingSchedulePeriod, [{ startPeriod: 0, limit: 22000 }])
  })

  test('period changes inside the duration become composite periods', () => {
    const ctx = context()
    const now = new Date('2026-11-28T12:00:00Z')
    ctx.profiles.install(2, {
      chargingProfileId: 1, ...txDefault(0),
      chargingSchedule: {
        chargingRateUnit: 'W',
        startSchedule: now.toISOString(),
        chargingSchedulePeriod: [{ startPeriod: 0, limit: 11000 }, { startPeriod: 600, limit: 4000 }],
      },
    } as never)
    const schedule = compositeSchedule(ctx, 2, { durationSec: 3600, now })!
    assert.deepEqual(schedule.chargingSchedulePeriod, [
      { startPeriod: 0, limit: 11000 },
      { startPeriod: 600, limit: 4000 },
    ])
    assert.deepEqual(compositeSchedule(ctx, 2, { durationSec: 300, now })!.chargingSchedulePeriod, [
      { startPeriod: 0, limit: 11000 },
    ])
  })

  test('the requested unit is honoured and amp schedules are capped at the rating', () => {
    const ctx = context()
    ctx.profiles.install(2, {
      chargingProfileId: 1, ...txDefault(0),
      chargingSchedule: { chargingRateUnit: 'A', chargingSchedulePeriod: [{ startPeriod: 0, limit: 63 }] },
    } as never)
    const amps = v16Schedule(ctx, { chargingRateUnit: 'A' })
    assert.equal(amps.chargingRateUnit, 'A')
    assert.equal(amps.chargingSchedulePeriod[0].limit, 31.8)
    const watts = v16Schedule(ctx)
    assert.equal(watts.chargingRateUnit, 'W')
    assert.equal(watts.chargingSchedulePeriod[0].limit, 22000)
  })
})

describe('ClearChargingProfile honours its filters', () => {
  function seeded(): ProtocolContext {
    const ctx = context()
    ctx.profiles.install(1, { chargingProfileId: 1, id: 1, ...txDefault(7000) } as never)
    ctx.profiles.install(2, { chargingProfileId: 2, id: 2, ...txDefault(3000) } as never)
    ctx.profiles.install(0, {
      chargingProfileId: 3, id: 3, ...txDefault(20000), chargingProfilePurpose: 'ChargePointMaxProfile',
    } as never)
    return ctx
  }

  test('OCPP 1.6 clears only the matching id or connector', () => {
    const ctx = seeded()
    assert.equal(handleV16IncomingCall('ClearChargingProfile', { id: 2 }, ctx).response.status, 'Accepted')
    assert.deepEqual(ctx.profiles.list().map((p) => p.profile.chargingProfileId), [1, 3])
    assert.equal(handleV16IncomingCall('ClearChargingProfile', { connectorId: 1 }, ctx).response.status, 'Accepted')
    assert.deepEqual(ctx.profiles.list().map((p) => p.profile.chargingProfileId), [3])
    assert.equal(handleV16IncomingCall('ClearChargingProfile', { id: 42 }, ctx).response.status, 'Unknown')
    assert.equal(ctx.profiles.list().length, 1)
  })

  test('OCPP 2.0.1 clears by id or criteria', () => {
    const ctx = seeded()
    const byPurpose = handleV201IncomingCall('ClearChargingProfile', {
      chargingProfileCriteria: { chargingProfilePurpose: 'ChargePointMaxProfile' },
    }, ctx)
    assert.equal(byPurpose.response.status, 'Accepted')
    assert.deepEqual(ctx.profiles.list().map((p) => p.profile.id), [1, 2])
    assert.equal(handleV201IncomingCall('ClearChargingProfile', { chargingProfileId: 1 }, ctx).response.status, 'Accepted')
    assert.deepEqual(ctx.profiles.list().map((p) => p.profile.id), [2])
    assert.equal(handleV201IncomingCall('ClearChargingProfile', {}, ctx).response.status, 'Accepted')
    assert.equal(ctx.profiles.list().length, 0)
    assert.equal(handleV201IncomingCall('ClearChargingProfile', {}, ctx).response.status, 'Unknown')
  })
})
