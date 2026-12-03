import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  ChargingProfileRegistry,
  getChargingProfileRegistry,
  removeChargingProfileRegistry,
  stationShareKw,
  type ChargingProfile,
} from './charging-profile-store'
import { connectorLimitOptions } from '../simulation/power-limit'
import { MeterSimulator } from '../simulation/meter-simulator'

function profile(
  id: number,
  purpose: string,
  limitW: number,
  extra: Partial<ChargingProfile> = {},
): ChargingProfile {
  return {
    chargingProfileId: id,
    stackLevel: 0,
    chargingProfilePurpose: purpose,
    chargingProfileKind: 'Absolute',
    chargingSchedule: {
      chargingRateUnit: 'W',
      chargingSchedulePeriod: [{ startPeriod: 0, limit: limitW }],
    },
    ...extra,
  }
}

describe('charging profile registry', () => {
  test('profiles of one charger instance never limit another', () => {
    const a = getChargingProfileRegistry('instance-a')
    const b = getChargingProfileRegistry('instance-b')
    a.install(0, profile(1, 'TxDefaultProfile', 7000))
    assert.equal(a.getEffectiveLimitKw(1), 7)
    assert.equal(b.getEffectiveLimitKw(1), null)
    removeChargingProfileRegistry('instance-a')
    removeChargingProfileRegistry('instance-b')
    assert.equal(getChargingProfileRegistry('instance-a').getEffectiveLimitKw(1), null)
  })

  test('the station maximum caps a higher transaction profile', () => {
    const r = new ChargingProfileRegistry()
    r.install(0, profile(1, 'ChargePointMaxProfile', 10000))
    r.install(1, profile(2, 'TxProfile', 50000))
    assert.equal(r.getEffectiveLimitKw(1), 10)
  })

  test('a TxProfile replaces the TxDefaultProfile, even when higher', () => {
    const r = new ChargingProfileRegistry()
    r.install(0, profile(1, 'TxDefaultProfile', 7000))
    assert.equal(r.getEffectiveLimitKw(1), 7)
    r.install(1, profile(2, 'TxProfile', 11000))
    assert.equal(r.getEffectiveLimitKw(1), 11)
    assert.equal(r.getEffectiveLimitKw(2), 7)
  })

  test('the highest stack level wins and an EVSE profile beats a station one on a tie', () => {
    const r = new ChargingProfileRegistry()
    r.install(0, profile(1, 'TxDefaultProfile', 7000, { stackLevel: 1 }))
    r.install(1, profile(2, 'TxDefaultProfile', 3000, { stackLevel: 1 }))
    r.install(0, profile(3, 'TxDefaultProfile', 22000, { stackLevel: 0 }))
    assert.equal(r.getEffectiveLimitKw(1), 3)
    assert.equal(r.getEffectiveLimitKw(2), 7)
  })

  test('installing the same purpose and stack level on an EVSE replaces the old profile', () => {
    const r = new ChargingProfileRegistry()
    r.install(1, profile(1, 'TxDefaultProfile', 7000))
    r.install(1, profile(2, 'TxDefaultProfile', 4000))
    assert.equal(r.list().length, 1)
    assert.equal(r.getEffectiveLimitKw(1), 4)
  })

  test('amp limits use the period phases', () => {
    const r = new ChargingProfileRegistry()
    r.install(0, {
      ...profile(1, 'TxDefaultProfile', 0),
      chargingSchedule: {
        chargingRateUnit: 'A',
        chargingSchedulePeriod: [{ startPeriod: 0, limit: 16, numberPhases: 1 }],
      },
    })
    assert.equal(r.getEffectiveLimitKw(1), 3.68)
  })

  test('expired or not yet valid profiles do not constrain', () => {
    const r = new ChargingProfileRegistry()
    const now = new Date('2026-11-28T12:00:00Z')
    r.install(0, profile(1, 'TxDefaultProfile', 7000, { validTo: '2026-11-28T11:00:00Z' }))
    r.install(0, profile(2, 'ChargePointMaxProfile', 5000, { validFrom: '2026-11-28T13:00:00Z' }))
    assert.equal(r.getEffectiveLimitKw(1, { now }), null)
  })

  test('relative profiles run from the transaction start', () => {
    const r = new ChargingProfileRegistry()
    r.install(1, {
      ...profile(1, 'TxProfile', 0, { chargingProfileKind: 'Relative' }),
      chargingSchedule: {
        chargingRateUnit: 'W',
        chargingSchedulePeriod: [
          { startPeriod: 0, limit: 11000 },
          { startPeriod: 600, limit: 3000 },
        ],
      },
    })
    const transactionStart = new Date('2026-11-28T12:00:00Z')
    assert.equal(r.getEffectiveLimitKw(1, { transactionStart, now: new Date('2026-11-28T12:05:00Z') }), 11)
    assert.equal(r.getEffectiveLimitKw(1, { transactionStart, now: new Date('2026-11-28T12:15:00Z') }), 3)
  })

  test('DC amp limits use the DC bus voltage on one conductor, not 230 V x 3 phases', () => {
    const r = new ChargingProfileRegistry()
    r.install(1, {
      ...profile(1, 'TxProfile', 0),
      chargingSchedule: {
        chargingRateUnit: 'A',
        chargingSchedulePeriod: [{ startPeriod: 0, limit: 100, numberPhases: 3 }],
      },
    })
    const ccs = { type: 'cCCS2' as const, maxVoltage: 500 }
    assert.equal(r.getEffectiveLimitKw(1, connectorLimitOptions(ccs, 400)), 40)
    assert.equal(r.getEffectiveLimitKw(1, connectorLimitOptions(ccs)), 50)
  })

  test('the station maximum is shared by the charging EVSEs, never exceeded in total', () => {
    assert.equal(stationShareKw(22, []), 22)
    assert.equal(stationShareKw(22, [22]), 11)
    assert.equal(stationShareKw(22, [5]), 17)
    assert.equal(stationShareKw(22, [4, 30]), 9)

    const r = new ChargingProfileRegistry()
    r.install(0, profile(1, 'ChargePointMaxProfile', 22000))
    const sims = new Map<number, MeterSimulator>()
    const peers = (evseId: number) => [...sims.entries()]
      .filter(([id]) => id !== evseId)
      .map(([id, peer]) => Math.min(peer.ceilingKw(), r.getTxLimitKw(id) ?? Infinity))
    for (const evseId of [1, 2]) {
      sims.set(evseId, new MeterSimulator({
        ratedPowerKw: 22, evMaxPowerKw: 22, batteryCapacityKwh: 75, isAC: true, phases: 3, initialSoc: 10,
        profileLimitKw: () => r.getEffectiveLimitKw(evseId, { peerDemandsKw: peers(evseId) }),
      }))
    }
    for (let i = 0; i < 100; i++) {
      const total = sims.get(1)!.tick(10).powerKw + sims.get(2)!.tick(10).powerKw
      assert.ok(total <= 22 + 1e-9, `station delivered ${total} kW > 22 kW`)
    }
    assert.equal(r.getEffectiveLimitKw(1, { peerDemandsKw: peers(1) }), 11)
  })

  test('ending a transaction removes only its TxProfile, so the next session is not capped by it', () => {
    const r = new ChargingProfileRegistry()
    r.install(0, profile(1, 'ChargePointMaxProfile', 22000))
    r.install(1, profile(2, 'TxDefaultProfile', 11000))
    r.install(1, profile(3, 'TxProfile', 3000))
    r.install(2, profile(4, 'TxProfile', 4000))
    assert.equal(r.getEffectiveLimitKw(1), 3)
    assert.equal(r.clear({ evseId: 1, purpose: 'TxProfile' }), 1)
    assert.equal(r.getEffectiveLimitKw(1), 11)
    assert.equal(r.getEffectiveLimitKw(2), 4)
  })
})
