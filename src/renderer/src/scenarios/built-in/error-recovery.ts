// ---------------------------------------------------------------------------
// Scenario: Error Recovery
// ---------------------------------------------------------------------------
// Injects a GroundFailure fault mid-transaction, lets it sit for a few
// seconds, clears the fault, and resumes normal charging until completion.
// Validates that the charger can recover gracefully from error states.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

export const errorRecoveryScenario: ScenarioDefinition = {
  id: 'error-recovery',
  name: 'Error Recovery',
  description:
    'Inject a GroundFailure fault during an active transaction, clear it, and resume normal charging.',
  evseId: 0,
  loop: false,
  tags: ['error', 'resilience'],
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

    // --- Start charging ---
    {
      type: 'startTransaction',
      label: 'Start charging on EVSE 1',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Charging) EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Charging' },
    },

    // --- Normal meter values ---
    {
      type: 'meterValues',
      label: 'MeterValues sample 1/2 (pre-fault)',
      delayMs: 4000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 2/2 (pre-fault)',
      delayMs: 4000,
      params: { evseId: 1, connectorId: 1 },
    },

    // --- Inject fault ---
    {
      type: 'triggerFault',
      label: 'Inject GroundFailure on EVSE 1',
      delayMs: 2000,
      params: { evseId: 1, errorCode: 'GroundFailure' },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Faulted) EVSE 1',
      delayMs: 500,
      params: { evseId: 1, connectorId: 1, status: 'Faulted' },
    },

    // --- Fault duration ---
    {
      type: 'delay',
      label: 'Fault active for 5 seconds',
      delayMs: 5000,
      params: {},
    },

    // --- Clear fault and resume ---
    {
      type: 'clearFault',
      label: 'Clear fault on EVSE 1',
      delayMs: 0,
      params: { evseId: 1 },
    },
    {
      type: 'statusNotification',
      label: 'StatusNotification (Charging) EVSE 1 -- resumed',
      delayMs: 1000,
      params: { evseId: 1, connectorId: 1, status: 'Charging' },
    },

    // --- Post-recovery meter values ---
    {
      type: 'meterValues',
      label: 'MeterValues sample 1/2 (post-recovery)',
      delayMs: 4000,
      params: { evseId: 1, connectorId: 1 },
    },
    {
      type: 'meterValues',
      label: 'MeterValues sample 2/2 (post-recovery)',
      delayMs: 4000,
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
