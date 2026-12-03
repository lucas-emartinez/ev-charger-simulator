// ---------------------------------------------------------------------------
// Scenario: Remote Control
// ---------------------------------------------------------------------------
// Simulates a CSMS-initiated workflow: the charger connects, boots,
// advertises availability, then idles while waiting for a RemoteStart
// command from the CSMS. After a timeout it falls back to a local session.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

export const remoteControlScenario: ScenarioDefinition = {
  id: 'remote-control',
  name: 'Remote Control',
  description:
    'Idle after boot waiting for CSMS-initiated RemoteStartTransaction; fall back to local session after timeout.',
  evseId: 0,
  loop: false,
  tags: ['remote', 'csms'],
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

    // --- Idle wait for remote command ---
    {
      type: 'delay',
      label: 'Waiting 5s for CSMS to send remote start...',
      delayMs: 5000,
      params: {},
    },
    {
      type: 'heartbeat',
      label: 'Heartbeat while idle',
      delayMs: 0,
      params: {},
    },
    {
      type: 'delay',
      label: 'Waiting for RemoteStartTransaction from CSMS (10s)...',
      delayMs: 10000,
      params: {},
    },

    // --- Fallback to local session ---
    {
      type: 'authorize',
      label: 'No remote start received -- local authorize with SIM-LOCAL-001',
      delayMs: 500,
      params: { idTag: 'SIM-LOCAL-001' },
    },
    {
      type: 'startTransaction',
      label: 'Start local charging on EVSE 1',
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
