// ---------------------------------------------------------------------------
// Scenario: Concurrent Charging
// ---------------------------------------------------------------------------
// Starts two EVSEs simultaneously and streams interleaved meter values.
// EVSE 1 uses CCS2 (DC fast), EVSE 2 uses Type2 (AC).
// Stops them sequentially to validate independent transaction lifecycle.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

export const concurrentChargingScenario: ScenarioDefinition = {
  id: 'concurrent-charging',
  name: 'Concurrent Charging',
  description:
    'Start two EVSEs simultaneously with independent transactions and interleaved MeterValues.',
  evseId: 0,
  loop: false,
  tags: ['multi', 'charging'],
  steps: [
    // --- Startup ---
    {
      type: 'reconnect',
      label: 'Connect to CSMS',
      delayMs: 0,
      params: {},
    },
    {
      type: 'boot',
      label: 'Send BootNotification',
      delayMs: 500,
      params: {},
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Available) for all EVSEs',
      delayMs: 1000,
      params: { status: 'Available', all: true },
    },

    // --- Start EVSE 1 (CCS2 DC) ---
    {
      type: 'startTransaction',
      label: 'Start charging on EVSE 1 (CCS2)',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Charging) EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Charging' },
    },

    // --- Start EVSE 2 (Type2 AC) ---
    {
      type: 'startTransaction',
      label: 'Start charging on EVSE 2 (Type2)',
      delayMs: 2000,
      params: { evseId: 2, connectorId: 1, idTag: 'SIM-LOCAL-002' },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Charging) EVSE 2',
      delayMs: 500,
      params: { evseId: 2, connectorId: 1, status: 'Charging' },
    },

    // --- Interleaved MeterValues (5 rounds) ---
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 1 (round 1/5)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 2 (round 1/5)',
      delayMs: 1000,
      params: { evseId: 2, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 1 (round 2/5)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 2 (round 2/5)',
      delayMs: 1000,
      params: { evseId: 2, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 1 (round 3/5)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 2 (round 3/5)',
      delayMs: 1000,
      params: { evseId: 2, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 1 (round 4/5)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 2 (round 4/5)',
      delayMs: 1000,
      params: { evseId: 2, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 1 (round 5/5)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues EVSE 2 (round 5/5)',
      delayMs: 1000,
      params: { evseId: 2, connectorId: 1 },
    },

    // --- Stop EVSE 1 first ---
    {
      type: 'stopTransaction',
      label: 'Stop charging on EVSE 1',
      delayMs: 1000,
      params: { evseId: 1 },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Available) EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Available' },
    },

    // --- Wait, then stop EVSE 2 ---
    {
      type: 'delay',
      label: 'EVSE 2 continues charging alone (3s)',
      delayMs: 3000,
      params: {},
    },
    {
      type: 'stopTransaction',
      label: 'Stop charging on EVSE 2',
      delayMs: 0,
      params: { evseId: 2 },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Available) EVSE 2',
      delayMs: 500,
      params: { evseId: 2, connectorId: 1, status: 'Available' },
    },

    // --- Teardown ---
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
