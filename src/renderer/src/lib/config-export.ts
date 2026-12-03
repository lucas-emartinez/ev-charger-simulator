import type { ChargerConfig } from '../types/charger'

/**
 * Saved and exported charger configs never carry the Basic Auth password: the
 * file is easy to share (issues, chat, committed fixtures) and its name does not
 * say it holds a credential. The password stays in the app; whoever loads the
 * file types it in the charger settings.
 */
export function configForFile(config: ChargerConfig): ChargerConfig & { authPasswordOmitted?: true } {
  const { authPassword, ...rest } = config
  return authPassword ? { ...rest, authPassword: '', authPasswordOmitted: true } : { ...rest, authPassword: '' }
}

/**
 * A config read from a file: an empty or omitted password never replaces the
 * one already set in the app.
 */
export function configFromFile(parsed: Record<string, unknown>): Partial<ChargerConfig> {
  const { authPasswordOmitted: _omitted, ...rest } = parsed
  if (typeof rest.authPassword !== 'string' || rest.authPassword === '') delete rest.authPassword
  return rest as Partial<ChargerConfig>
}
