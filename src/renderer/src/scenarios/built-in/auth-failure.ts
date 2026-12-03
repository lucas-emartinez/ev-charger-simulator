// ---------------------------------------------------------------------------
// Scenario: Authorization Failure
// ---------------------------------------------------------------------------
// Attempts to start a transaction with an invalid idTag that should be
// rejected by the CSMS, then retries with a valid local tag and completes
// a normal charging session.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

export const authFailureScenario: ScenarioDefinition = {
  id: 'auth-failure',
  name: 'Auth Failure',
  description:
    'Attempt charging with a rejected idTag, then retry with a valid tag and complete the session.',
  evseId: 0,
  loop: false,
  tags: ['auth', 'error'],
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

    // --- Invalid authorization attempt ---
    {
      type: 'authorize',
      label: 'Authorize with INVALID idTag (expect rejection)',
      delayMs: 1000,
      params: { idTag: 'INVALID-TAG-999' },
    },
    {
      type: 'startTransaction',
      label: 'Attempt StartTransaction with INVALID-TAG-999',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, idTag: 'INVALID-TAG-999' },
    },

    // --- Pause after expected rejection ---
    {
      type: 'delay',
      label: 'Expected rejection -- waiting 3s before retry',
      delayMs: 3000,
      params: {},
    },

    // --- Retry with valid tag ---
    {
      type: 'authorize',
      label: 'Authorize with valid idTag SIM-LOCAL-001',
      delayMs: 500,
      params: { idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'startTransaction',
      label: 'Start charging with SIM-LOCAL-001 on EVSE 1',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Charging) EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Charging' },
    },

    // --- Meter values ---
    {
      type: 'meterValues',
      label: 'MeterValues sample 1/3',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 2/3',
      delayMs: 5000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 3/3',
      delayMs: 5000,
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
      label: 'StatusNotification (Available) EVSE 1',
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
