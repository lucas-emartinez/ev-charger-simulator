// ---------------------------------------------------------------------------
// Basic-auth key changes sent by the CSMS
// ---------------------------------------------------------------------------
// OCPP 1.6 sets the key with ChangeConfiguration(AuthorizationKey) and
// OCPP 2.0.1/2.1 with SetVariables(SecurityCtrlr.BasicAuthPassword). The
// charger must use the new key on its next connection, so the value has to
// reach the connection config, which is what gets persisted.
// ---------------------------------------------------------------------------

import type { SideEffect } from './base'

/** The new basic-auth password a side effect carries, or null. */
export function basicAuthKeyChange(effect: SideEffect): string | null {
  if (effect.type === 'CONFIG_CHANGED') {
    return effect.data.key === 'AuthorizationKey' ? effect.data.value : null
  }
  if (effect.type === 'SET_VARIABLES') {
    const entries = effect.data.setVariableData as Array<{
      component?: { name?: string }
      variable?: { name?: string }
      attributeValue?: string
    }>
    const entry = [...entries].reverse().find(
      (e) => e.component?.name === 'SecurityCtrlr' && e.variable?.name === 'BasicAuthPassword',
    )
    return typeof entry?.attributeValue === 'string' ? entry.attributeValue : null
  }
  return null
}
