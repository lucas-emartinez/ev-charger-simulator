/**
 * TC_057_CSMS — Central Smart Charging - TxProfile
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.19.1, Table 174, printed pages 150-151.
 * Feature profile: SmartCharging. Before: Charging.
 *
 * The script has no manual action: "The Central System sets a schedule for a running
 * transaction". The SetChargingProfile.req validated here is the one the product builds itself
 * for a running transaction when its location has a site power limit (smart-charging rebalance),
 * not a payload written by the harness. Getting there takes operator configuration the script
 * does not have, run as an EXTRA MANUAL ACTION: the station's power (setup wizard) and a site
 * power limit on its location (POST /smart-charging/locations/{id}/power-limit), which makes the
 * CSMS rebalance at once. `<Configured connectorId>` is the connector of the Charging state and
 * `<Generated transactionId>` the transactionId the Central System gave in Charging.3-4.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { checkTxProfileKind } from './_smartCharging.ts'

type Json = Record<string, unknown>

/** Site limit below the station's power, so the CSMS has a reason to limit the transaction. */
const SITE_LIMIT_KW = 11
const STATION_POWER_KW = 22

export default defineCase16({
  id: 'TC_057_CSMS',
  title: 'Central Smart Charging - TxProfile',
  profile: 'SmartCharging',
  versions: ['1.6'],
  before: 'Charging',
  async run(t) {
    const transactionId = t.station.ongoingTransaction(t.cfg.connectorId)?.transactionId
    if (transactionId === undefined) throw new Error('Charging left no transaction on the configured connector')
    const profileCall = t.station.expectCall('SetChargingProfile', {
      step: '1-2',
      match: (request) => t.get(request, 'csChargingProfiles.chargingProfilePurpose') === 'TxProfile',
      validate: (request) => {
        const profile = (request.csChargingProfiles ?? {}) as Json
        t.equal(request.connectorId, t.cfg.connectorId, 'SetChargingProfile.req connectorId (<Configured connectorId>)')
        t.equal(profile.chargingProfilePurpose, 'TxProfile', 'csChargingProfiles.ChargingProfilePurpose')
        t.equal(profile.transactionId, transactionId, 'csChargingProfiles.transactionId (<Generated transactionId>)')
        checkTxProfileKind(t, profile, 'csChargingProfiles')
      },
      respond: { status: 'Accepted' },
      timeoutMs: 20_000,
    })
    await t.extraManualAction(
      '1',
      `Operator sets the station power (${STATION_POWER_KW} kW) and a ${SITE_LIMIT_KW} kW site power limit on its location, so the Central System limits the running transaction`,
      'PUT /api/v1/chargers/{id}/onboarding/complete and POST /api/v1/smart-charging/locations/{id}/power-limit',
      async () => {
        const answer = await t.csms.setSitePowerLimit(t.cfg.connectorId, SITE_LIMIT_KW, STATION_POWER_KW)
        t.note(`Site power limit answer: ${JSON.stringify(answer).slice(0, 600)}`)
      },
    )
    await t.step('1-2', 'SetChargingProfile.req (TxProfile built by the Central System); SetChargingProfile.conf', () => profileCall)
  },
})
