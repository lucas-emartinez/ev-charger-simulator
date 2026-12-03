/**
 * TC_K_43_CSMS — Get Composite Schedule - Specific EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 788. Use case K08. Requirement K08.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { isoNow, kCfg } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_43_CSMS',
  title: 'Get Composite Schedule - Specific EVSE',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const evseId = t.cfg.evseId
    await t.csmsCall({
      step: '1-2',
      action: 'GetCompositeSchedule',
      trigger: () => t.csms.sendAction('GetCompositeSchedule', { evseId, duration: kCfg.compositeDuration, chargingRateUnit: kCfg.chargingRateUnit }),
      validate: (request) => {
        t.equal(request.evseId, evseId, 'GetCompositeScheduleRequest.evseId')
        t.equal(request.duration, kCfg.compositeDuration, 'GetCompositeScheduleRequest.duration')
        t.equal(request.chargingRateUnit, kCfg.chargingRateUnit, 'GetCompositeScheduleRequest.chargingRateUnit')
      },
      // Step 2: Accepted, schedule.evseId, duration 300, the unit of step 1, period 0 with limit 10 (x1000 if W).
      respond: (request) => ({
        status: 'Accepted',
        schedule: {
          evseId,
          duration: 300,
          scheduleStart: isoNow(),
          chargingRateUnit: request.chargingRateUnit,
          chargingSchedulePeriod: [{ startPeriod: 0, limit: request.chargingRateUnit === 'W' ? 10000 : 10 }],
        },
      }),
    })
  },
})
