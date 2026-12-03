// ---------------------------------------------------------------------------
// Scenario: Full Charging Session
// ---------------------------------------------------------------------------
// Complete OCPP charging lifecycle: connect, boot, advertise availability,
// authorize + start transaction, stream meter values, stop, and disconnect.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

export const fullSessionScenario: ScenarioDefinition = {
  id: 'full-session',
  name: 'Full Charging Session',
  description:
    'Complete OCPP charging flow from connect to disconnect, including Boot, StatusNotification, Authorize, Transaction, MeterValues, and graceful teardown.',
  evseId: 0,
  loop: false,
  tags: ['charging', 'basic'],
  steps: [
    // 1. Connect to CSMS
    {
      type: 'reconnect',
      label: 'Connect to CSMS',
      delayMs: 0,
      params: {},
    },
    // 2. Send BootNotification
    {
      type: 'boot',
      label: 'Send BootNotification',
      delayMs: 500,
      params: {},
    },
    // 3. Wait 2s for CSMS to settle
    {
      type: 'delay',
      label: 'Wait for CSMS to process boot',
      delayMs: 2000,
      params: {},
    },
    // 4. StatusNotification (Available) for all EVSEs
    {
      type: 'statusNotification',
      label: 'Send StatusNotification (Available) for all EVSEs',
      delayMs: 500,
      params: { status: 'Available', all: true },
    },
    // 5. Wait 1s
    {
      type: 'delay',
      label: 'Settling period before charging',
      delayMs: 1000,
      params: {},
    },
    // 6. Authorize + Start charging on EVSE 1
    {
      type: 'authorize',
      label: 'Authorize idTag SIM-LOCAL-001',
      delayMs: 500,
      params: { idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'startTransaction',
      label: 'Start charging on EVSE 1, connector 1',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Charging) for EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Charging' },
    },
    // 7. Send 5 MeterValues with 5s intervals
    {
      type: 'meterValues',
      label: 'MeterValues sample 1/5',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 2/5',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 3/5',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 4/5',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 5/5',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    // 8. Stop charging on EVSE 1
    {
      type: 'stopTransaction',
      label: 'Stop charging on EVSE 1',
      delayMs: 1000,
      params: { evseId: 1 },
    },
    // 9. StatusNotification (Available)
    {
      type: 'statusNotification',
      label: 'StatusNotification (Available) for EVSE 1',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, status: 'Available' },
    },
    // 10. Wait 2s, disconnect
    {
      type: 'delay',
      label: 'Cooldown before disconnect',
      delayMs: 2000,
      params: {},
    },
    {
      type: 'disconnect',
      label: 'Disconnect from CSMS',
      delayMs: 0,
      params: {},
    },
  ],
}
