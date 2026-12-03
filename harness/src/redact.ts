/**
 * The harness uses the simulator's single redaction module (src/shared/redact.ts), so the
 * desktop app and the harness mask exactly the same secrets.
 */
export { isSecretKey, mask, mentionsSecret, redact, redactRaw, redactText, safeUrl } from '../../src/shared/redact.ts'
