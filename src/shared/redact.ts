/**
 * Secret redaction: the one place that decides what a log may show. Used by the simulator
 * (message console, saved and exported configs, connection URLs) and by the conformance harness
 * (exchange log of OCPP frames and operator REST calls, case results, every report and the
 * --verbose console output), so a secret never reaches a screen, a file or the clipboard,
 * whichever CSMS the tools are pointed at.
 *
 * Masked:
 * - JSON keys that hold credentials (password, authorization_key, basicAuthPassword,
 *   access_token, privateKey, ...), at any depth.
 * - OCPP configuration values of AuthorizationKey (1.6) and BasicAuthPassword (2.0.1/2.1):
 *   ChangeConfiguration / GetConfiguration `{ key, value }`, SetVariables / GetVariables
 *   `{ variable: { name }, attributeValue }` and NotifyReport `variableAttribute[].value`.
 * - Inside any string: PEM blocks (private keys and certificates), `Authorization` header values
 *   (any case, any scheme), bare JWTs, the userinfo part of URLs, `key=value` / `key: value`
 *   pairs and query-string parameters whose key is a credential, and JSON embedded in the text
 *   (parsed and redacted like any payload).
 * - OCPP frames that are not valid JSON: the parts that parse are redacted as JSON, the rest by
 *   pattern (credential keys, and every `value` / `attributeValue` of a frame that names
 *   AuthorizationKey or BasicAuthPassword).
 *
 * The input is never modified; a redacted copy is returned. Masks keep the length so the
 * evidence still shows that a value was there (`<redacted len=N>`).
 */

/** JSON keys whose value is a credential, compared without case, `_` or `-`. */
const SECRET_KEYS = new Set(
  [
    'password',
    'passwd',
    'newPassword',
    'oldPassword',
    'secret',
    'clientSecret',
    'authorizationKey',
    'basicAuthPassword',
    'token',
    'apiToken',
    'authToken',
    'sessionToken',
    'accessToken',
    'refreshToken',
    'idTokenJwt',
    'jwt',
    'apiKey',
    'privateKey',
    'authorization',
    'cookie',
    'setCookie',
  ].map((key) => normalizeKey(key)),
)

/** OCPP configuration keys / variable names whose value is a credential. */
const SECRET_VARIABLES = new Set(['authorizationkey', 'basicauthpassword'])

function normalizeKey(key: string): string {
  return key.replace(/[_-]/g, '').toLowerCase()
}

export function mask(value: unknown): string {
  return `<redacted len=${typeof value === 'string' ? value.length : JSON.stringify(value ?? '').length}>`
}

export function isSecretKey(key: string): boolean {
  return SECRET_KEYS.has(normalizeKey(key))
}

function isSecretVariable(name: unknown): boolean {
  return typeof name === 'string' && SECRET_VARIABLES.has(name.toLowerCase())
}

/**
 * Whether a label (an assertion's field name, a log caption) names a credential: one of its
 * identifiers is a credential key or AuthorizationKey / BasicAuthPassword.
 */
export function mentionsSecret(label: string): boolean {
  return (label.match(/[A-Za-z][A-Za-z0-9_-]*/g) ?? []).some((word) => isSecretKey(word) || isSecretVariable(word))
}

const PEM = /-----BEGIN ([A-Z0-9 ]+)-----[\s\S]*?(?:-----END \1-----|$)/g
/** `Authorization: <scheme> <credential>` / `authorization=<credential>`, any case. */
const AUTH_HEADER_LINE = /\b(authorization\\?["']?\s*[:=]\s*\\?["']?)(?:([A-Za-z][\w-]*)\s+)?(?!<redacted)([^\s,;"'\\]+)/gi
const AUTH_HEADER = /\b(Bearer|Basic)\s+([A-Za-z0-9._~+/=-]{8,})/gi
/** JWT: base64url header starting with `{"` (eyJ), or any three long base64url segments. */
const JWT = /\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]*|\b[\w-]{16,}\.[\w-]{16,}\.[\w-]{16,}\b/g
const URL_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:"']+(?::[^\s/@"']*)?@/gi
/**
 * `key: value`, `key=value` (query strings too), `"key": "value"` and `\"key\":\"value\"`
 * (JSON escaped inside a string). Group 2 is the key; the value is group 4 (quoted, quote in
 * group 3) or group 5 (bare).
 */
const PAIR = /(?<![\w-])(\\?["'])?([A-Za-z][\w-]*)\1\s*[:=]\s*(?:(\\?["'])(.*?)\3|([^\s&,;"'<>{}[\]\\]+))/g
const SECRET_VARIABLE_NAME = /authorization[_-]?key|basic[_-]?auth[_-]?password/i
const VALUE_KEYS = new Set(['value', 'attributevalue'])

/** A token or base64 credential, not an English word ("Basic authentication"). */
function looksLikeCredential(text: string): boolean {
  return /[0-9=+/._~-]/.test(text) || (/[a-z]/.test(text) && /[A-Z]/.test(text.slice(1)))
}

/**
 * Masks PEM blocks, Authorization header values, JWTs, URL credentials, credential pairs and
 * JSON embedded inside free text.
 */
export function redactText(text: string): string {
  return redactTextAt(text, 0)
}

function redactTextAt(text: string, depth: number): string {
  const nameIsSecret = SECRET_VARIABLE_NAME.test(text)
  const redacted = redactEmbeddedJson(text, depth)
    .replace(PEM, (block, label: string) => `<redacted PEM ${label.trim()} len=${block.length}>`)
    .replace(AUTH_HEADER_LINE, (_match, prefix: string, scheme: string | undefined) => `${prefix}${scheme ? `${scheme} ` : ''}<redacted>`)
    .replace(AUTH_HEADER, (match, scheme: string, credential: string) => (looksLikeCredential(credential) ? `${scheme} <redacted>` : match))
    .replace(JWT, (jwt) => `<redacted JWT len=${jwt.length}>`)
    .replace(URL_USERINFO, '$1<redacted>@')
  return redactPairs(redacted, nameIsSecret)
}

/**
 * Masks the value of every credential pair. A pair whose key is not a credential is skipped
 * from just after its key, so its value (`https://host/?token=...`) is still scanned.
 */
function redactPairs(text: string, nameIsSecret: boolean): string {
  const pair = new RegExp(PAIR.source, 'g')
  let out = ''
  let last = 0
  for (let match = pair.exec(text); match; match = pair.exec(text)) {
    const [whole, keyQuote, key, valueQuote, quoted, bare] = match as unknown as [string, string | undefined, string, string | undefined, string | undefined, string | undefined]
    const value = quoted ?? bare ?? ''
    const normalized = normalizeKey(key)
    // Authorization values are handled by AUTH_HEADER_LINE, which keeps the scheme.
    const secret = (isSecretKey(key) && normalized !== 'authorization') || (nameIsSecret && keyQuote !== undefined && VALUE_KEYS.has(normalized))
    if (!secret || value.startsWith('<redacted') || (bare !== undefined && /^(null|true|false)$/.test(bare))) {
      pair.lastIndex = match.index + (keyQuote?.length ?? 0) + key.length
      continue
    }
    const at = match.index + whole.length - value.length - (valueQuote?.length ?? 0)
    out += `${text.slice(last, at)}${valueQuote ?? ''}${mask(value)}${valueQuote ?? ''}`
    last = match.index + whole.length
  }
  return out + text.slice(last)
}

/** Index of the bracket that closes the one at `start`, or -1. Strings are skipped. */
function closingBracket(text: string, start: number): number {
  let depth = 0
  let inString = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/** JSON objects and arrays inside a string, parsed and redacted; the rest of the text is kept. */
function redactEmbeddedJson(text: string, depth: number): string {
  if (depth > 32 || !/[{[]/.test(text)) return text
  let out = ''
  let attempts = 0
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if ((c === '{' || c === '[') && attempts < 256) {
      attempts++
      const end = closingBracket(text, i)
      if (end > i) {
        const slice = text.slice(i, end + 1)
        try {
          const parsed: unknown = JSON.parse(slice)
          if (parsed !== null && typeof parsed === 'object') {
            const redacted = JSON.stringify(walk(parsed, depth + 1))
            out += redacted === JSON.stringify(parsed) ? slice : redacted
            i = end + 1
            continue
          }
        } catch {
          // Not JSON: left to the patterns.
        }
      }
    }
    out += c
    i++
  }
  return out
}

/** URL with username, password and credential query parameters removed, for logs. */
export function safeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (!parsed.username && !parsed.password) return redactText(url)
    parsed.username = ''
    parsed.password = ''
    return redactText(parsed.toString().replace(/\/$/, url.endsWith('/') ? '/' : ''))
  } catch {
    return redactText(url)
  }
}

/** Redacted deep copy of a JSON-like value (OCPP payload, REST body, failure detail). */
export function redact<T>(value: T): T {
  return walk(value, 0) as T
}

function walk(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return redactTextAt(value, depth)
  if (value === null || typeof value !== 'object' || depth > 64) return value
  if (Array.isArray(value)) return value.map((item) => walk(item, depth + 1))
  const source = value as Record<string, unknown>
  const variableName = (source.variable as { name?: unknown } | undefined)?.name
  // ChangeConfiguration / GetConfiguration.configurationKey[] (1.6).
  const secretKeyValue = isSecretVariable(source.key)
  // SetVariables / GetVariables / NotifyReport entries (2.0.1, 2.1).
  const secretVariable = isSecretVariable(variableName)
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(source)) {
    if (item !== undefined && item !== null && isSecretKey(key)) out[key] = mask(item)
    else if (secretKeyValue && key === 'value' && item !== undefined) out[key] = mask(item)
    else if (secretVariable && key === 'attributeValue' && item !== undefined) out[key] = mask(item)
    else if (secretVariable && key === 'variableAttribute' && Array.isArray(item)) {
      out[key] = item.map((attribute) =>
        attribute && typeof attribute === 'object' && 'value' in attribute ? { ...walk(attribute, depth + 1) as object, value: mask((attribute as { value: unknown }).value) } : walk(attribute, depth + 1),
      )
    } else out[key] = walk(item, depth + 1)
  }
  return out
}

/**
 * Redacted copy of a raw OCPP-J frame (or any JSON text). Text that is not valid JSON goes
 * through redactText: its JSON parts are redacted as JSON and the rest by pattern.
 */
export function redactRaw(raw: string): string {
  try {
    return JSON.stringify(redact(JSON.parse(raw)))
  } catch {
    return redactText(raw)
  }
}
