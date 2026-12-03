// ---------------------------------------------------------------------------
// UUID / ID Generation Utilities
// ---------------------------------------------------------------------------

/** Generate a full UUID v4 via the Web Crypto API */
export function generateId(): string {
  return crypto.randomUUID()
}

/** Generate a short (8 char) random alphanumeric identifier */
export function shortId(): string {
  return Math.random().toString(36).substring(2, 10)
}
