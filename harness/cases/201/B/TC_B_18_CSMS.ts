/**
 * TC_B_18_CSMS — Get Custom Report - with componentCriteria and component/variables
 * OCPP 2.0.1 Edition 4 Part 6, printed page 645. Use case B08. Requirements B08.FR.01, B08.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

type Json = Record<string, unknown>
type ComponentVariable = { component?: { name?: string; evse?: { id?: number } }; variable?: { name?: string } }

const evse1Availability = [
  { component: { name: 'EVSE', evse: { id: 1 } }, variable: { name: 'AvailabilityState' } },
]

const validateRequest = (t: Parameters<Parameters<typeof defineCase>[0]['run']>[0], criterion: string) => (request: Json) => {
  const criteria = request.componentCriteria as string[] | undefined
  t.assert(Array.isArray(criteria) && criteria.length === 1 && criteria[0] === criterion, `GetReportRequest.componentCriteria must be ${criterion}`, {
    expected: [criterion],
    received: criteria,
  })
  const first = (request.componentVariable as ComponentVariable[] | undefined)?.[0]
  t.equal(first?.component?.name, 'EVSE', 'GetReportRequest.componentVariable[0].component.name')
  t.equal(first?.component?.evse?.id, 1, 'GetReportRequest.componentVariable[0].component.evse.id')
  t.equal(first?.variable?.name, 'AvailabilityState', 'GetReportRequest.componentVariable[0].variable.name')
}

export default defineCase({
  id: 'TC_B_18_CSMS',
  title: 'Get Custom Report - with componentCriteria and component/variables',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetReport',
      trigger: () => t.csms.sendAction('GetReport', { requestId: 1801, componentCriteria: ['Problem'], componentVariable: evse1Availability }),
      validate: validateRequest(t, 'Problem'),
      respond: { status: 'EmptyResultSet' },
    })

    const second = await t.csmsCall({
      step: '3-4',
      action: 'GetReport',
      trigger: () => t.csms.sendAction('GetReport', { requestId: 1802, componentCriteria: ['Available'], componentVariable: evse1Availability }),
      validate: validateRequest(t, 'Available'),
      respond: { status: 'Accepted' },
    })

    await t.step('5-6', 'NotifyReportRequest with the EVSE #1 AvailabilityState; NotifyReportResponse', async () => {
      const entry = t.station.model.variables.find(
        (item) => item.component.name === 'EVSE' && item.component.evse?.id === 1 && item.variable.name === 'AvailabilityState',
      )
      t.assert(entry, 'The station model has no EVSE #1 AvailabilityState variable (harness bug)')
      await t.station.send('NotifyReport', {
        requestId: second.payload.requestId,
        generatedAt: t.station.now(),
        seqNo: 0,
        reportData: [
          {
            component: entry!.component,
            variable: entry!.variable,
            variableAttribute: entry!.attributes.map((attribute) => ({
              type: attribute.type,
              ...(attribute.value !== undefined ? { value: attribute.value } : {}),
              mutability: attribute.mutability,
            })),
            variableCharacteristics: entry!.characteristics,
          },
        ],
      })
    })
  },
})
