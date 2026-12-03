/**
 * Shared by TC_A_09 / TC_A_10: the "Manual Action" of use case A01 (the CSMS sends a
 * SetVariablesRequest that sets SecurityCtrlr.BasicAuthPassword). Not a case.
 */
import { randomBytes } from 'node:crypto'
import type { TestContext } from '../../../src/dsl/context.ts'

/** `<NewPassword>`: 32 chars of [0-9a-f], a valid identifierString of the 16-40 char range. */
export function newPassword(): string {
  return randomBytes(16).toString('hex')
}

/**
 * Operator request for SetVariables(SecurityCtrlr.BasicAuthPassword) with `<NewPassword>`
 * (operator command set_basic_auth_password). The CSMS keeps accepting the current password
 * until the station answers Accepted.
 */
export function requestPasswordChange(t: TestContext, password: string) {
  return t.csms.setBasicAuthPassword(password)
}
