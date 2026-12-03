// ---------------------------------------------------------------------------
// Scenario: Offline Charging
// ---------------------------------------------------------------------------
// Simulates a transaction that survives a connection loss: starts normally,
// drops connection while charging, continues offline, reconnects, re-boots,
// flushes queued meter values, then stops the transaction.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

export const offlineChargeScenario: ScenarioDefinition = {
  id: 'offline-charge',
  name: 'Offline Charging',
  description:
    'Transaction during connection loss: start charging, lose connection, continue offline, reconnect and flush queued data.',
  evseId: 0,
  loop: false,
  tags: ['offline', 'resilience'],
  steps: [
    // --- Normal startup ---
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

    // --- Start charging ---
    {
      type: 'startTransaction',
      label: 'Start charging on EVSE 1',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 1/3 (online)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 2/3 (online)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 3/3 (online)',
      delayMs: 3000,
      params: { evseId: 1, connectorId: 1 },
    },

    // --- Connection loss ---
    {
      type: 'disconnect',
      label: 'Connection lost (simulated)',
      delayMs: 1000,
      params: {},
    },
    {
      type: 'delay',
      label: 'Charging continues offline (10s)',
      delayMs: 10000,
      params: {},
    },

    // --- Reconnection ---
    {
      type: 'reconnect',
      label: 'Reconnect to CSMS',
      delayMs: 0,
      params: {},
    },
    {
      type: 'boot',
      label: 'Re-send BootNotification after reconnect',
      delayMs: 500,
      params: {},
    },

    // --- Flush queued data ---
    {
      type: 'meterValues',
      label: 'Flush queued MeterValues 1/3',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'Flush queued MeterValues 2/3',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'Flush queued MeterValues 3/3',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1 },
    },

    // --- Stop and disconnect ---
    {
      type: 'stopTransaction',
      label: 'Stop charging on EVSE 1',
      delayMs: 1000,
      params: { evseId: 1 },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Available) for EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Available' },
    },
    {
      type: 'disconnect',
      label: 'Disconnect from CSMS',
      delayMs: 2000,
      params: {},
    },
  ],
}
