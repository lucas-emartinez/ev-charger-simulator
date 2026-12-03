/**
 * TC_067_CSMS — Clear Charging Profile
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.19.3, Table 176, printed pages 152-153.
 * Feature profile: SmartCharging. Before: Charging.
 *
 * Manual actions: set three different charging profiles (steps 1-2 three times, labelled
 * 1-2.a/b/c), clear one by id, one by criteria, then all the remaining ones. Every request is the
 * operator's (generic protocol-control endpoint, see _smartCharging.ts).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { newProfileId, profile16, sc16, setChargingProfile } from './_smartCharging.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_067_CSMS',
  title: 'Clear Charging Profile',
  profile: 'SmartCharging',
  versions: ['1.6'],
  before: 'Charging',
  async run(t) {
    const connectorId = t.cfg.connectorId
    const transactionId = t.station.ongoingTransaction(connectorId)?.transactionId
    if (transactionId === undefined) throw new Error('Charging left no transaction on the configured connector')
    const base = newProfileId()
    const profiles = [
      { label: 'a', name: 'Charging profile 1', connectorId: 0, purpose: 'ChargePointMaxProfile' as const, chargingProfileId: base + 1, transactionId: undefined },
      { label: 'b', name: 'Charging profile 2', connectorId, purpose: 'TxDefaultProfile' as const, chargingProfileId: base + 2, transactionId: undefined },
      { label: 'c', name: 'Charging profile 3', connectorId, purpose: 'TxProfile' as const, chargingProfileId: base + 3, transactionId },
    ]
    const sentIds: number[] = []
    for (const [index, entry] of profiles.entries()) {
      const call = await t.csmsCall({
        step: `1-2.${entry.label}`,
        action: 'SetChargingProfile',
        match: (request) => t.get(request, 'csChargingProfiles.chargingProfileId') === entry.chargingProfileId,
        trigger: () => setChargingProfile(t, profile16({ connectorId: entry.connectorId, chargingProfileId: entry.chargingProfileId, purpose: entry.purpose, transactionId: entry.transactionId })),
        validate: (request) => {
          const profile = request.csChargingProfiles as Json
          t.equal(request.connectorId, entry.connectorId, `${entry.name}: SetChargingProfile.req connectorId${entry.connectorId === 0 ? '' : ' (<Configured ConnectorId>)'}`)
          t.equal(profile.chargingProfilePurpose, entry.purpose, `${entry.name}: csChargingProfiles.chargingProfilePurpose`)
          t.equal(profile.stackLevel, sc16.stackLevel, `${entry.name}: csChargingProfiles.stackLevel (<Configured Stack Level>)`)
          if (entry.transactionId === undefined) t.absent(profile.transactionId, `${entry.name}: csChargingProfiles.transactionId`)
          else t.equal(profile.transactionId, entry.transactionId, `${entry.name}: csChargingProfiles.transactionId (<Generated transactionId by Central System>)`)
        },
        respond: { status: 'Accepted' },
      })
      sentIds[index] = t.get(call.payload, 'csChargingProfiles.chargingProfileId') as number
    }
    t.assert(new Set(sentIds).size === 3, 'The chargingProfileId of each of the three profiles must differ from the other two', { expected: 'three different ids', received: sentIds })

    await t.csmsCall({
      step: '3-4',
      action: 'ClearChargingProfile',
      trigger: () => t.csms.sendAction('ClearChargingProfile', { id: sentIds[0] }),
      validate: (request) => {
        t.equal(request.id, sentIds[0], 'ClearChargingProfile.req id (<Generated Id from charging profile 1>)')
        t.absent(request.connectorId, 'ClearChargingProfile.req connectorId')
        t.absent(request.chargingProfilePurpose, 'ClearChargingProfile.req chargingProfilePurpose')
        t.absent(request.stackLevel, 'ClearChargingProfile.req stackLevel')
      },
      respond: { status: 'Accepted' },
    })
    await t.csmsCall({
      step: '5-6',
      action: 'ClearChargingProfile',
      trigger: () => t.csms.sendAction('ClearChargingProfile', { connectorId, chargingProfilePurpose: 'TxDefaultProfile', stackLevel: sc16.stackLevel }),
      validate: (request) => {
        t.absent(request.id, 'ClearChargingProfile.req id')
        t.equal(request.connectorId, connectorId, 'ClearChargingProfile.req connectorId (<Configured ConnectorId>)')
        t.equal(request.chargingProfilePurpose, 'TxDefaultProfile', 'ClearChargingProfile.req chargingProfilePurpose')
        t.equal(request.stackLevel, sc16.stackLevel, 'ClearChargingProfile.req stackLevel (<Configured Stack Level>)')
      },
      respond: { status: 'Accepted' },
    })
    await t.csmsCall({
      step: '7-8',
      action: 'ClearChargingProfile',
      trigger: () => t.csms.sendAction('ClearChargingProfile', {}),
      validate: (request) => t.assert(Object.keys(request).length === 0, 'ClearChargingProfile.req: all fields should be omitted', { expected: {}, received: request }),
      respond: { status: 'Accepted' },
    })
  },
})
