/**
 * TC_B_14_CSMS — Get Base Report - SummaryInventory
 * OCPP 2.0.1 Edition 4 Part 6, printed page 644. Use case B07. Requirement B07.FR.09.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Prerequisite: the CSMS supports the optional SummaryInventory report.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { settleBootTraffic } from './lib/settle.ts'

export default defineCase({
  id: 'TC_B_14_CSMS',
  title: 'Get Base Report - SummaryInventory',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await settleBootTraffic(t)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetBaseReport',
      trigger: () => t.csms.getBaseReport('SummaryInventory'),
      match: (request) => request.reportBase === 'SummaryInventory',
      validate: (request) => {
        t.assert(Number.isInteger(request.requestId) && (request.requestId as number) >= 0, 'GetBaseReportRequest.requestId must be an integer >= 0', {
          expected: 'integer >= 0',
          received: request.requestId,
        })
        t.equal(request.reportBase, 'SummaryInventory', 'GetBaseReportRequest.reportBase')
      },
      respond: { status: 'Accepted' },
      // The script lets the station answer and then deliver the report (NotifyReport) for this requestId.
      followUp: true,
    })

    await t.manualValidation('CSMS receives all NotifyReportRequest messages for this requestId and can show the SummaryInventory result to an operator', async () => {
      await t.station.settle()
      const messageId = call.command?.messageId
      t.assert(messageId, 'The operator endpoint did not return the id of the command it queued')
      const attempt = await t.csms.waitCommandAttempt(messageId as string)
      t.assert(attempt, 'The CSMS has no record of the GetBaseReport command it sent', { expected: 'a stored command result', received: attempt })
      const model = await t.csms.deviceModel()
      t.assert(model, 'The CSMS must expose the reported inventory to the operator (GET /chargers/{id}/device-model)', { expected: 'a device model', received: model })
    })
  },
})
