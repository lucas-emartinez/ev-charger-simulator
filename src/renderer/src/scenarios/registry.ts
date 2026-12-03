// ---------------------------------------------------------------------------
// Scenario Registry
// ---------------------------------------------------------------------------
// Central catalogue of all built-in scenarios. Import additional scenario
// files here and append them to the SCENARIOS array.
// ---------------------------------------------------------------------------

import type { ScenarioDefinition } from '@/types/scenario'

import { fullSessionScenario } from './built-in/full-session'
import { offlineChargeScenario } from './built-in/offline-charge'
import { concurrentChargingScenario } from './built-in/concurrent-charging'
import { errorRecoveryScenario } from './built-in/error-recovery'
import { remoteControlScenario } from './built-in/remote-control'
import { authFailureScenario } from './built-in/auth-failure'

/** All available built-in scenarios, ordered for UI display. */
export const SCENARIOS: ScenarioDefinition[] = [
  fullSessionScenario,
  offlineChargeScenario,
  concurrentChargingScenario,
  errorRecoveryScenario,
  remoteControlScenario,
  authFailureScenario,
]

/** Look up a scenario by its unique id. */
export function getScenarioById(id: string): ScenarioDefinition | undefined {
  return SCENARIOS.find((s) => s.id === id)
}

/** Return scenarios that match ALL of the provided tags. */
export function getScenariosByTags(tags: string[]): ScenarioDefinition[] {
  return SCENARIOS.filter((s) => tags.every((t) => s.tags.includes(t)))
}
