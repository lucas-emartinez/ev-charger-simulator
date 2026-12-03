import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { ConnectorConfig } from '../types/charger'
import {
  clampConnectorPowerKw,
  deliverablePowerKw,
  electricalRatingKw,
  evseRatedPowerKw,
  isDcConnector,
  maxScheduleLimit,
  ratedPowerKw,
  scheduleLimitToKw,
} from './power-limit'
import { MeterSimulator } from './meter-simulator'

const ac22: ConnectorConfig = {
  id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 },
}
const dc150: ConnectorConfig = { id: 1, type: 'cCCS2', maxPowerKw: 150, maxVoltage: 500, maxAmperage: 300 }

describe('deliverable power', () => {
  test('is the minimum of rated, profile and EV limits', () => {
    assert.equal(deliverablePowerKw({ ratedKw: 22, profileLimitKw: 11, evMaxKw: 250 }), 11)
    assert.equal(deliverablePowerKw({ ratedKw: 22, profileLimitKw: 50, evMaxKw: 7 }), 7)
    assert.equal(deliverablePowerKw({ ratedKw: 22, profileLimitKw: 500, evMaxKw: 250 }), 22)
  })

  test('missing limits never lift the rated cap', () => {
    assert.equal(deliverablePowerKw({ ratedKw: 22, profileLimitKw: null, evMaxKw: undefined }), 22)
    assert.equal(deliverablePowerKw({ ratedKw: 22, profileLimitKw: Number.NaN }), 22)
    assert.equal(deliverablePowerKw({ ratedKw: Number.NaN, evMaxKw: 50 }), 0)
  })
})

describe('connector rating', () => {
  test('follows voltage and current', () => {
    assert.equal(electricalRatingKw(dc150), 150)
    assert.equal(electricalRatingKw(ac22), 22.17)
    assert.equal(electricalRatingKw({ ...ac22, maxVoltage: 230, phaseConfig: { count: 1 } }), 7.36)
  })

  test('a tethered Type 2 (cType2) connector is AC, not DC', () => {
    const cType2: ConnectorConfig = { ...ac22, type: 'cType2' }
    assert.equal(isDcConnector(cType2), false)
    assert.equal(isDcConnector({ type: 'cType1' }), false)
    assert.equal(electricalRatingKw(cType2), 22.17)
    assert.equal(ratedPowerKw(cType2), 22)
    assert.equal(isDcConnector(dc150), true)
    assert.equal(isDcConnector({ type: 'cGBT' }), true)
    assert.equal(isDcConnector({ type: 'cChaoJi' }), true)
  })

  test('rated power never exceeds the electrical rating', () => {
    assert.equal(ratedPowerKw({ ...ac22, maxPowerKw: 50 }), 22.17)
    assert.equal(ratedPowerKw(ac22), 22)
  })

  test('the user cannot set more than the connector is rated for', () => {
    assert.equal(clampConnectorPowerKw(ac22, 500), 22.17)
    assert.equal(clampConnectorPowerKw(ac22, 11), 11)
    assert.equal(clampConnectorPowerKw(ac22, -5), 0)
    assert.equal(clampConnectorPowerKw(ac22, Number.NaN), 0)
  })

  test('EVSE rating is its strongest connector; station rating sums the EVSEs', () => {
    const config = { evses: [{ id: 1, connectors: [dc150] }, { id: 2, connectors: [ac22] }] }
    assert.equal(evseRatedPowerKw(config, 1), 150)
    assert.equal(evseRatedPowerKw(config, 2), 22)
    assert.equal(evseRatedPowerKw(config, 0), 172)
    assert.equal(evseRatedPowerKw(config, 3), null)
  })

  test('schedule limits convert both ways around the rated power', () => {
    assert.equal(scheduleLimitToKw(11000, 'W', 3), 11)
    assert.equal(scheduleLimitToKw(16, 'A', 3), 11.04)
    assert.equal(maxScheduleLimit(22, 'W', 3), 22000)
    assert.equal(maxScheduleLimit(22, 'A', 3), 31.8)
  })
})

describe('meter simulator power clamp', () => {
  const ticks = (sim: MeterSimulator, n: number): number[] =>
    Array.from({ length: n }, () => sim.tick(10).powerKw)

  test('a 250 kW EV on a 22 kW AC connector never reports more than 22 kW', () => {
    const sim = new MeterSimulator({
      ratedPowerKw: 22, evMaxPowerKw: 250, batteryCapacityKwh: 75, isAC: true, initialSoc: 10,
    })
    for (const p of ticks(sim, 200)) assert.ok(p <= 22, `${p} kW > 22 kW`)
  })

  test('a charging profile limit below the rating caps delivered power', () => {
    let limit: number | null = 7
    const sim = new MeterSimulator({
      ratedPowerKw: 150, evMaxPowerKw: 250, batteryCapacityKwh: 75, isAC: false, initialSoc: 10,
      profileLimitKw: () => limit,
    })
    for (const p of ticks(sim, 50)) assert.ok(p <= 7, `${p} kW > 7 kW`)
    limit = null
    for (const p of ticks(sim, 50)) assert.ok(p <= 150)
  })

  test('a profile above the rating does not lift the cap', () => {
    const sim = new MeterSimulator({
      ratedPowerKw: 50, batteryCapacityKwh: 75, isAC: false, initialSoc: 10, profileLimitKw: () => 1000,
    })
    assert.equal(sim.currentLimitKw(), 50)
    for (const p of ticks(sim, 100)) assert.ok(p <= 50)
  })

  test('3-phase AC reports the per-phase current, within the connector amp rating', () => {
    const sim = new MeterSimulator({
      ratedPowerKw: ratedPowerKw(ac22), batteryCapacityKwh: 75, isAC: true, phases: 3, initialSoc: 10,
    })
    let maxCurrent = 0
    for (let i = 0; i < 200; i++) {
      const m = sim.tick(10)
      maxCurrent = Math.max(maxCurrent, m.current)
      assert.equal(m.voltage, 230)
    }
    assert.ok(maxCurrent <= ac22.maxAmperage, `${maxCurrent} A > ${ac22.maxAmperage} A`)
    assert.ok(maxCurrent > 31.5, `full power should draw about 31.9 A, got ${maxCurrent} A`)
  })

  test('a 16 A amp profile on 3-phase AC reports 16 A, not the total current', () => {
    const sim = new MeterSimulator({
      ratedPowerKw: 22, batteryCapacityKwh: 75, isAC: true, phases: 3, initialSoc: 10,
      profileLimitKw: () => scheduleLimitToKw(16, 'A', 3),
    })
    for (let i = 0; i < 50; i++) assert.ok(sim.tick(10).current <= 16)
  })

  test('the AC voltage follows the phases, not the power: an 11 kW 3-phase capped at 7 kW is still 3-phase', () => {
    const sim = new MeterSimulator({
      ratedPowerKw: 11, evMaxPowerKw: 7, batteryCapacityKwh: 75, isAC: true, phases: 3, initialSoc: 10,
    })
    const m = sim.tick(10)
    assert.equal(m.voltage, 230)
    assert.ok(Math.abs(m.current - (m.powerKw * 1000) / 690) < 0.05)
  })

  test('the EV limit applies when lower than rated and profile', () => {
    const sim = new MeterSimulator({
      ratedPowerKw: 150, evMaxPowerKw: 50, batteryCapacityKwh: 60, isAC: false, initialSoc: 10,
      profileLimitKw: () => 100,
    })
    assert.equal(sim.currentLimitKw(), 50)
    for (const p of ticks(sim, 100)) assert.ok(p <= 50)
  })
})
