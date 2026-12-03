/**
 * TC_066_CSMS — Get Composite Schedule
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.19.2, Table 175, printed pages 151-152.
 * Feature profile: SmartCharging. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The GetCompositeSchedule.req is the operator's (generic protocol-control endpoint, see
 * _smartCharging.ts). The Charge Point answers with a hard-coded composite schedule.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { isoNow, sc16 } from './_smartCharging.ts'

export default defineCase16({
  id: 'TC_066_CSMS',
  title: 'Get Composite Schedule',
  profile: 'SmartCharging',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    const scheduleStart = isoNow()
    await t.csmsCall({
      step: '1-2',
      action: 'GetCompositeSchedule',
      trigger: () => t.csms.sendAction('GetCompositeSchedule', { connectorId, duration: sc16.compositeDuration, chargingRateUnit: sc16.chargingRateUnit }),
      validate: (request) => {
        t.equal(request.connectorId, connectorId, 'GetCompositeSchedule.req connectorId (<Configured ConnectorId>)')
        t.equal(request.duration, sc16.compositeDuration, 'GetCompositeSchedule.req duration (<Configured Charging Schedule Duration>)')
        t.equal(request.chargingRateUnit, sc16.chargingRateUnit, 'GetCompositeSchedule.req chargingRateUnit (<Configured Charging Rate Unit>)')
      },
      respond: {
        status: 'Accepted',
        connectorId,
        scheduleStart,
        chargingSchedule: {
          duration: sc16.compositeDuration,
          startSchedule: scheduleStart,
          chargingRateUnit: sc16.chargingRateUnit,
          chargingSchedulePeriod: [
            { startPeriod: 0, limit: 16, numberPhases: sc16.numberPhases },
            { startPeriod: 120, limit: 10, numberPhases: sc16.numberPhases },
          ],
        },
      },
    })
  },
})
