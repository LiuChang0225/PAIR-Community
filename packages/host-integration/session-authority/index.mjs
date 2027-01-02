/**
 * PAIR internal physical session-envelope and identity invariants.
 * Native DSH owns logical Session validation; storage, authorization, leases,
 * event appends, routing and SDK recovery remain the host's responsibility.
 * Deliberately no service registration, filesystem IO or V5 writer in this module.
 */
import { createHash } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { SESSION_FORMAT_VERSION, SessionLogOffset, checkSessionLog } from '@deepseek-ai/dsh-session'

export const V5_PHYSICAL_FORMAT = 5
export const V5_EVENT_SCHEMA = 4
// Bound only NEW physical V5 header reads. Legacy readers retain their limits.
// Allows long native Windows paths and escaped Unicode path components.
export const MAX_V5_HEADER_BYTES = 256 * 1024
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const sessionId = /^session-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const nativeCommonKeys = ['version', 'id', 'createdAt', 'isSeeded']
const nativeOptionalKeys = ['delegationDepth', 'cwd', 'agentPreset']
const v5Keys = ['type', 'version', 'eventSchema', 'id', 'createdAt', 'isSeeded', 'delegationDepth', 'engineBinding']
const v5Optional = ['cwd', 'agentPreset', 'hostReceiptSchema']
const validatedEnvelopes = new WeakSet()
const validatedObservations = new WeakSet()

export class SessionAuthorityError extends Error {
  constructor(code) {
    // Return stable categories, never paths, raw record bytes, or account data.
    super(code)
    this.name = 'SessionAuthorityError'
    this.code = code
  }
}
const fail = code => { throw new SessionAuthorityError(code) }
const validNumber = n => Number.isSafeInteger(n) && n >= 0 && !Object.is(n, -0)
const validId = id => typeof id === 'string' && sessionId.test(id)
function requireId(id) {
  if (!validId(id)) fail('PAIR_SESSION_ID_INVALID')
  return id
}
function record(value, required, optional = []) {
  if (value === null || typeof value !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('PAIR_SESSION_HEADER_INVALID')
  const entries = Object.getOwnPropertyDescriptors(value)
  for (const key of Reflect.ownKeys(entries)) {
    if (typeof key !== 'string' || (!required.includes(key) && !optional.includes(key)) ||
        !entries[key].enumerable || !Object.hasOwn(entries[key], 'value')) fail('PAIR_SESSION_HEADER_INVALID')
  }
  if (required.some(key => !Object.hasOwn(entries, key))) fail('PAIR_SESSION_HEADER_INVALID')
  // Detached plain data only. No invoking accessor properties or storing input objects.
  return Object.fromEntries(Object.entries(entries).map(([key, desc]) => [key, desc.value]))
}
/** Canonical detached binding shared by physical storage and host admission.
 * V2 is a nonsecret reservation identity, not an execution permit. */
export function parseEngineBinding(input) {
  const b = record(input, ['engineId', 'engineContractVersion', 'recoveryId'], ['routeRef'])
  if (!['pi', 'copilot-sdk'].includes(b.engineId) || ![1,2,3,4,5,6,7,8].includes(b.engineContractVersion)) fail('PAIR_SESSION_ENGINE_UNSUPPORTED')
  if (typeof b.recoveryId !== 'string' || !uuid.test(b.recoveryId)) fail('PAIR_SESSION_RECOVERY_ID_INVALID')
  const base = {engineId:b.engineId, engineContractVersion:b.engineContractVersion, recoveryId:b.recoveryId}
  if (b.engineContractVersion === 1) {
    if(Object.hasOwn(b,'routeRef'))fail('PAIR_SESSION_HEADER_INVALID')
    return Object.freeze(base)
  }
  if(b.engineId!=='copilot-sdk'||!Object.hasOwn(b,'routeRef'))fail('PAIR_SESSION_ENGINE_UNSUPPORTED')
  const r=record(b.routeRef,['provider','model','wireApi','revision'])
  const hosted=b.engineContractVersion===8&&r.wireApi==='host-native'
  if((hosted?typeof r.provider!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u.test(r.provider):r.provider!=='opencode-go')||typeof r.model!=='string'||(b.engineContractVersion===2?!(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/u.test(r.model)):!r.model.length||!r.model.isWellFormed()||/[\x00-\x20\x7f]/u.test(r.model))||
     !hosted&&!(b.engineContractVersion===2?['openai-completions']:['openai-completions','openai-responses']).includes(r.wireApi)||typeof r.revision!=='string'||!(/^[0-9a-f]{64}$/u.test(r.revision)))
    fail('PAIR_SESSION_ROUTE_REF_INVALID')
  return Object.freeze({...base,routeRef:Object.freeze({provider:r.provider,model:r.model,wireApi:r.wireApi,revision:r.revision})})
}
export function sameEngineBinding(a,b) {
  return JSON.stringify(parseEngineBinding(a))===JSON.stringify(parseEngineBinding(b))
}
function common(input) {
  const h = record(input, nativeCommonKeys, nativeOptionalKeys)
  if (SESSION_FORMAT_VERSION !== V5_EVENT_SCHEMA || h.version !== V5_EVENT_SCHEMA) fail('PAIR_SESSION_EVENT_SCHEMA_UNSUPPORTED')
  requireId(h.id)
  if (!validNumber(h.createdAt)) fail('PAIR_SESSION_HEADER_INVALID')
  if (h.isSeeded !== false || (Object.hasOwn(h, 'delegationDepth') && h.delegationDepth !== 0)) fail('PAIR_SESSION_SEED_UNSUPPORTED')
  if (Object.hasOwn(h, 'delegationDepth') && !validNumber(h.delegationDepth)) fail('PAIR_SESSION_HEADER_INVALID')
  const logical = { version: V5_EVENT_SCHEMA, id: h.id, createdAt: h.createdAt, isSeeded: false, delegationDepth: 0 }
  if (Object.hasOwn(h, 'cwd')) {
    if (typeof h.cwd !== 'string' || h.cwd.includes('\0') || h.cwd.length > 32767 || !isAbsolute(h.cwd)) fail('PAIR_SESSION_HEADER_INVALID')
    logical.cwd = h.cwd
  }
  if (Object.hasOwn(h, 'agentPreset')) {
    if (typeof h.agentPreset !== 'string' || h.agentPreset.includes('\0') || h.agentPreset.length > 1024) fail('PAIR_SESSION_HEADER_INVALID')
    logical.agentPreset = h.agentPreset
  }
  try {
    // Preserve the actual native V4 logical header invariant and replay schema.
    return checkSessionLog(h.id, logical, [], SessionLogOffset(0), 'snapshot').header
  } catch { fail('PAIR_SESSION_HEADER_INVALID') }
}
function physical(logical, binding, receiptSchema) {
  return { type: 'session', version: V5_PHYSICAL_FORMAT, eventSchema: V5_EVENT_SCHEMA,
    id: logical.id, createdAt: logical.createdAt, isSeeded: false, delegationDepth: 0,
    ...logical.cwd === undefined ? {} : { cwd: logical.cwd },
    ...logical.agentPreset === undefined ? {} : { agentPreset: logical.agentPreset },
    engineBinding: binding,
    ...receiptSchema === undefined ? {} : { hostReceiptSchema: receiptSchema } }
}
function receiptSchema(value, binding) {
  if (binding.engineContractVersion>=2) { if(value!==2)fail('PAIR_RECEIPT_SCHEMA_UNSUPPORTED');return value }
  if (value === undefined) return value
  if (![1,2].includes(value) || binding.engineId !== 'copilot-sdk' || binding.engineContractVersion !== 1)
    fail('PAIR_RECEIPT_SCHEMA_UNSUPPORTED')
  return value
}
function bytesOf(logical, binding, schema) {
  const bytes = Buffer.from(JSON.stringify(physical(logical, binding, receiptSchema(schema, binding))) + '\n', 'utf8')
  if (bytes.length > MAX_V5_HEADER_BYTES) fail('PAIR_SESSION_HEADER_TOO_LARGE')
  return bytes
}

/** Encode exactly one canonical NEW ordinary V5 physical header line. */
export function encodeV5Header(logicalHeader, engineBinding, hostReceiptSchema) {
  return bytesOf(common(logicalHeader), parseEngineBinding(engineBinding), hostReceiptSchema)
}
/**
 * Decode only one bounded decompressed first record, including final LF.
 * Canonical bytes are required: duplicate JSON keys, alternate numerics,
 * extra lines/BOM/CRLF and unknown keys cannot become accepted ownership.
 * No old-generation reinterpretation as V5.
 */
export function decodeV5Header(bytes, expectedId) {
  requireId(expectedId)
  if (!(bytes instanceof Uint8Array)) fail('PAIR_SESSION_HEADER_INVALID')
  if (bytes.byteLength > MAX_V5_HEADER_BYTES) fail('PAIR_SESSION_HEADER_TOO_LARGE')
  // Snapshot exactly the requested view; no borrowed mutable bytes.
  const raw = Buffer.from(bytes)
  let parsed
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) }
  catch { fail('PAIR_SESSION_HEADER_INVALID') }
  const h = record(parsed, v5Keys, v5Optional)
  if (h.type !== 'session') fail('PAIR_SESSION_HEADER_INVALID')
  if (h.version !== V5_PHYSICAL_FORMAT) fail('PAIR_SESSION_FORMAT_UNSUPPORTED')
  if (h.eventSchema !== V5_EVENT_SCHEMA) fail('PAIR_SESSION_EVENT_SCHEMA_UNSUPPORTED')
  if (requireId(h.id) !== expectedId) fail('PAIR_SESSION_ID_MISMATCH')
  const logicalHeader = common({ version: h.eventSchema, id: h.id, createdAt: h.createdAt, isSeeded: h.isSeeded,
    delegationDepth: h.delegationDepth,
    ...Object.hasOwn(h, 'cwd') ? { cwd: h.cwd } : {},
    ...Object.hasOwn(h, 'agentPreset') ? { agentPreset: h.agentPreset } : {} })
  const engineBinding = parseEngineBinding(h.engineBinding)
  const schema = receiptSchema(h.hostReceiptSchema, engineBinding)
  if (!bytesOf(logicalHeader, engineBinding, schema).equals(raw)) fail('PAIR_SESSION_HEADER_NONCANONICAL')
  const result = Object.freeze({ physicalVersion: V5_PHYSICAL_FORMAT, eventSchema: V5_EVENT_SCHEMA, logicalHeader,
    engineBinding, ...schema === undefined ? {} : { hostReceiptSchema: schema }, headerSha256: createHash('sha256').update(raw).digest('hex') })
  validatedEnvelopes.add(result)
  return result
}

/** Physical generation selection only; not authorization or a storage operation. */
export function classifyPhysicalGeneration(store, version) {
  if (!validNumber(version)) fail('PAIR_SESSION_FORMAT_UNSUPPORTED')
  if (store === 'legacy' && version <= V5_EVENT_SCHEMA) return 'native-legacy'
  if (store === 'v5' && version === V5_PHYSICAL_FORMAT) return 'pair-v5'
  fail('PAIR_SESSION_FORMAT_ROOT_MISMATCH')
}

/**
 * Check raw discovered directory identities, including unreadable/unknown
 * generation candidates. Caller must supply a complete inventory observed
 * through the host storage backend, never the old filtered Session list.
 * Does not enumerate paths or lock across roots.
 */
export function assertV5Location(id, locations, operation) {
  requireId(id)
  if (!Array.isArray(locations) || !['create', 'open'].includes(operation)) fail('PAIR_SESSION_INVENTORY_INVALID')
  let found = 0, v5 = false
  for (const x of locations) {
    // The directory ID belongs to existing native path decoding, not to header
    // decoding. Legacy arbitrary IDs must not be subjected to the new UUID rule.
    if (!x || !['legacy','v5'].includes(x.store) || typeof x.directoryId !== 'string') fail('PAIR_SESSION_INVENTORY_INVALID')
    if (x.directoryId.toLowerCase() === id) {
      found++
      v5 = x.store === 'v5' && x.directoryId === id
    }
  }
  if (operation === 'create') {
    if (found !== 0) fail('PAIR_SESSION_ID_CONFLICT')
    return
  }
  if (found === 0) fail('PAIR_SESSION_NOT_FOUND')
  if (found !== 1) fail('PAIR_SESSION_ID_CONFLICT')
  if (!v5) fail('PAIR_SESSION_FORMAT_ROOT_MISMATCH')
}

/** Record a native stat/lease observation; compare before-and-under-lease. */
export function observeV5(envelope, storage) {
  if (!validatedEnvelopes.has(envelope)) fail('PAIR_SESSION_HEADER_INVALID')
  const opaque = x => typeof x === 'string' && x.length > 0 && x.length <= MAX_V5_HEADER_BYTES
  if (storage?.store !== 'v5' || !opaque(storage.storeIdentity) || !opaque(storage.revision)) fail('PAIR_SESSION_OBSERVATION_INVALID')
  const o = Object.freeze({ envelope, store: 'v5', storeIdentity: storage.storeIdentity, revision: storage.revision })
  validatedObservations.add(o)
  return o
}
/**
 * Reject changed header (including binding), storage identity, revision,
 * or session id. Actual native lease acquisition and authorization precede
 * this check and must be retained across the subsequent write.
 */
export function assertUnchangedV5(before, after) {
  if (!validatedObservations.has(before) || !validatedObservations.has(after)) fail('PAIR_SESSION_OBSERVATION_INVALID')
  if (before.storeIdentity !== after.storeIdentity || before.revision !== after.revision ||
      before.envelope.logicalHeader.id !== after.envelope.logicalHeader.id ||
      before.envelope.headerSha256 !== after.envelope.headerSha256) fail('PAIR_SESSION_OBSERVATION_CHANGED')
}
