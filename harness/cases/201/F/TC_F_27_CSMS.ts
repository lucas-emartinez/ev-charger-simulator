/**
 * TC_F_27_CSMS — Trigger message - NotImplemented
 * OCPP 2.0.1 Edition 4 Part 6, printed page 726. Use case F06. Requirement(s): F06.FR.08.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * The script names no requestedMessage and no validation: the operator asks for a message the station does
 * not implement (PublishFirmwareStatusNotification) and the Test System answers NotImplemented.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_27_CSMS',
  title: 'Trigger message - NotImplemented',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('PublishFirmwareStatusNotification'),
      respond: { status: 'NotImplemented' },
    })
  },
})
