/**
 * TC_I_01_CSMS — Show EV Driver running total cost during charging - costUpdatedRequest
 * OCPP 2.0.1 Edition 4 Part 6, printed page 752. Use case I02. Requirement I02.FR.01.
 * Before: N/a (station Booted).
 *
 * Step 3 as printed says eventType Updated, but a transaction cannot begin with Updated
 * (no transactionId exists yet and the following reusable states assume a started
 * transaction): the first TransactionEvent of the transaction is sent as Started, exactly as
 * the reusable state Authorized does.
 * Step 9 is attached to every TransactionEventResponse without totalCost: when the response
 * has no totalCost the CSMS must send CostUpdatedRequest (validated: transactionId).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_I_01_CSMS',
  title: 'Show EV Driver running total cost during charging - costUpdatedRequest',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'AuthorizeRequest with the configured valid idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(t.cfg.validIdToken)
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
    })
    await t.step('3-4', 'TransactionEventRequest triggerReason Authorized with idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'Authorized',
        idToken: t.cfg.validIdToken,
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
      })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
    // The transaction is Authorized (and not yet EVConnected) when steps 5 and 6 run.
    t.state.current = 'Authorized'
    t.state.evConnected = false
    await t.step(5, 'Execute Reusable State EVConnectedPreSession', () => t.state.evConnectedPreSession())
    t.state.current = 'Authorized' // Authorized and EVConnected
    await t.step(6, 'Execute Reusable State EnergyTransferStarted', () => t.state.energyTransferStarted())

    // "The Test System will end the testcase after two MeterValues."
    for (let sample = 1; sample <= 2; sample++) {
      await t.sleep(t.cfg.meterValuesIntervalMs)
      t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
      const transactionId = t.station.ongoingTransaction(t.cfg.evseId)?.id
      // Registered before the event so that a CostUpdated sent right after the response is not missed.
      const costUpdated = t.station.expectCall('CostUpdated', {
        step: 9,
        timeoutMs: 5000,
        validate: (request) => {
          t.equal(request.transactionId, transactionId, 'CostUpdatedRequest.transactionId')
        },
        respond: {},
      })
      costUpdated.catch(() => undefined)
      const response = await t.step('7-8', `TransactionEventRequest MeterValuePeriodic / Updated with Sample.Periodic (${sample} of 2); TransactionEventResponse`, () =>
        t.station.transactionEvent({
          eventType: 'Updated',
          triggerReason: 'MeterValuePeriodic',
          meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Sample.Periodic')],
        }),
      )
      if (response.totalCost !== undefined) {
        t.station.cancelExpectation('CostUpdated')
        t.note(`TransactionEventResponse ${sample} carried totalCost=${JSON.stringify(response.totalCost)}: step 9 not applicable`)
      } else {
        await t.step(9, `CSMS sends CostUpdatedRequest (the TransactionEventResponse ${sample} had no totalCost); Test System responds CostUpdatedResponse`, () => costUpdated)
      }
    }
  },
})
