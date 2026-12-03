/**
 * Strict validation of OCPP payloads against the official JSON Schemas (Part 3).
 *
 * The 2.0.1 schemas are draft-06 documents that only use keywords whose meaning is identical
 * in draft-07, so they are compiled with Ajv's default dialect after dropping `$schema`.
 * The 1.6 schemas (schemas/16, see SOURCE.md there) are draft-04 (core) and draft-06 (security
 * whitepaper); they use the same plain keywords plus local `$ref`, so they are compiled the same
 * way after dropping `$schema` and the draft-04 `id`.
 * `format: date-time` is enforced as RFC 3339 through ajv-formats.
 */
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv'
import addFormatsModule from 'ajv-formats'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HARNESS_ROOT } from '../csms/runtime.ts'

// ajv-formats is CommonJS; under ESM its callable export sits on `.default`.
const addFormats = (addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule

export type MessageKind = 'Request' | 'Response'

export interface SchemaViolation {
  path: string
  message: string
  keyword: string
}

export interface ValidationResult {
  ok: boolean
  violations: SchemaViolation[]
}

export class SchemaRegistry {
  readonly version: string
  private readonly dir: string
  private readonly ajv: Ajv
  private readonly compiled = new Map<string, ValidateFunction>()
  private readonly actions: Set<string>

  constructor(version: string, dir: string) {
    this.version = version
    this.dir = dir
    if (!existsSync(dir)) throw new Error(`No JSON schemas for OCPP ${version} at ${dir}`)
    this.ajv = new Ajv({ allErrors: true, strict: false, validateFormats: true })
    ;(addFormats as (ajv: Ajv) => void)(this.ajv)
    this.actions = new Set(
      readdirSync(dir)
        .filter((name) => name.endsWith('Request.json'))
        .map((name) => name.slice(0, -'Request.json'.length)),
    )
  }

  /** True when the action exists in this OCPP version (has a Request schema). */
  hasAction(action: string): boolean {
    return this.actions.has(action)
  }

  listActions(): string[] {
    return [...this.actions].sort()
  }

  validate(action: string, kind: MessageKind, payload: unknown): ValidationResult {
    const key = `${action}${kind}`
    let validator = this.compiled.get(key)
    if (!validator) {
      const file = join(this.dir, `${key}.json`)
      if (!existsSync(file)) {
        return { ok: false, violations: [{ path: '', message: `No schema ${key} in OCPP ${this.version}`, keyword: 'schema' }] }
      }
      const schema = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      delete schema.$schema
      delete schema.$id
      delete schema.id
      validator = this.ajv.compile(schema)
      this.compiled.set(key, validator)
    }
    if (validator(payload)) return { ok: true, violations: [] }
    return { ok: false, violations: (validator.errors ?? []).map(toViolation) }
  }
}

function toViolation(error: ErrorObject): SchemaViolation {
  const extra =
    error.keyword === 'additionalProperties'
      ? ` (${String((error.params as { additionalProperty?: string }).additionalProperty)})`
      : error.keyword === 'enum'
        ? ` (${JSON.stringify((error.params as { allowedValues?: unknown[] }).allowedValues)})`
        : ''
  return { path: error.instancePath || '/', message: `${error.message ?? 'invalid'}${extra}`, keyword: error.keyword }
}

export function formatViolations(violations: SchemaViolation[]): string {
  return violations.map((v) => `${v.path} ${v.message}`).join('; ')
}

const registries = new Map<string, SchemaRegistry>()
const SCHEMA_DIRS: Record<string, string> = {
  '2.0.1': join(HARNESS_ROOT, 'schemas', '201'),
  '2.1': join(HARNESS_ROOT, 'schemas', '21'),
  '1.6': join(HARNESS_ROOT, 'schemas', '16'),
}

export function schemasFor(version: string): SchemaRegistry {
  let registry = registries.get(version)
  if (!registry) {
    const dir = SCHEMA_DIRS[version]
    if (!dir) throw new Error(`Unknown OCPP version ${version}`)
    registry = new SchemaRegistry(version, dir)
    registries.set(version, registry)
  }
  return registry
}
