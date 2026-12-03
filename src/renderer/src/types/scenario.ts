// ---------------------------------------------------------------------------
// Scenario Types
// ---------------------------------------------------------------------------
// Defines reusable automation scenarios: sequences of timed steps that
// drive the charger simulator through realistic OCPP workflows.
// ---------------------------------------------------------------------------

/** All possible step types for a scenario */
export type ScenarioStepType =
  | 'boot'
  | 'heartbeat'
  | 'statusNotification'
  | 'authorize'
  | 'startTransaction'
  | 'stopTransaction'
  | 'meterValues'
  | 'dataTransfer'
  | 'delay'
  | 'plugIn'
  | 'plugOut'
  | 'setStatus'
  | 'setMetrics'
  | 'disconnect'
  | 'reconnect'
  | 'triggerFault'
  | 'clearFault'

/** A single step within a scenario */
export interface ScenarioStep {
  /** Type of action to perform */
  type: ScenarioStepType
  /** Human-readable label (shown in UI timeline) */
  label: string
  /** Delay in ms BEFORE executing this step */
  delayMs: number
  /** Arbitrary parameters for the step (varies by type) */
  params: Record<string, unknown>
}

/** A complete scenario definition */
export interface ScenarioDefinition {
  /** Unique identifier */
  id: string
  /** Display name */
  name: string
  /** Short description of what the scenario tests */
  description: string
  /** Target EVSE id (0 = all) */
  evseId: number
  /** Ordered list of steps */
  steps: ScenarioStep[]
  /** Whether to loop the scenario */
  loop: boolean
  /** Tags for filtering / grouping */
  tags: string[]
}
