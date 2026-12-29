import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

export const name = 'pair-kb-standard'
export const inject = ['webServer']
const bindings = new WeakMap()
const pendingProfiles = new WeakMap()
const usedProfiles = new WeakSet()
const assetRoots = ['/pair/knowledge-native', '/pair/wiki-native']
const frame = assetRoots[0] + '/index.html'
const pdfDecoderPath = assetRoots[0] + '/pdfjs/wasm/'
const pdfWorkerPath = /^\/pair\/knowledge-native\/assets\/pdf\.worker\.min-[A-Za-z0-9_-]{8,32}\.js$/u
const project = '/api/pair-knowledge/project-workbench'
const actionNames = new Map([
  ['catalog', 'GET'], ['select', 'POST'], ['documents', 'POST'],
  ['inspect', 'POST'], ['original', 'POST'], ['versions', 'POST'],
].map(([action, verb]) => [project + '/' + action, verb]))
const sha256 = /^[a-f0-9]{64}$/u
const assetPath = /^\/pair\/(?:knowledge-native|wiki-native)\/[A-Za-z0-9_./+-]+$/u
const maxAsset = 64 * 1024 * 1024
const framePolicy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
const mime = new Map(Object.entries({
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8', wasm: 'application/wasm',
  png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', webmanifest: 'application/manifest+json',
}))
const invalid = () => Error('PAIRKB_STANDARD_ATTACHMENT_INVALID')
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino && a.nlink === b.nlink &&
  a.mode === b.mode && a.size === b.size && a.ctimeMs === b.ctimeMs && a.mtimeMs === b.mtimeMs
const ownerPeer = peer => peer?.principal?.kind === 'owner'

/**
 * Only the trusted native launcher calls this after the existing bundle
 * admission. This connects existing capabilities, not a review source.
 * Nothing is taken from Cordis row configuration, a profile or the network.
 *
 * startOwned(signal) starts/attaches the separately admitted Standard run and
 * returns {kind:'standard-091-owned', lifetime, current, documents, close}.
 * documents is either the existing KnowledgeHttp returned by
 * openExistingStandardDocuments, or null for an explicitly empty owner.
 * In particular it is never the general LocalKnowledge/write router.
 */
function checkedBinding({ composition, hostLifetime, startOwned }) {
  if (composition?.kind !== 'reviewed-standard-091-production' ||
      typeof composition.app !== 'string' || !isAbsolute(composition.app) || resolve(composition.app) !== composition.app ||
      !composition.app.endsWith('.app') || !(composition.workspace instanceof Map) ||
      !(hostLifetime instanceof AbortSignal) || typeof startOwned !== 'function') throw invalid()
  hostLifetime.throwIfAborted()
  const bytes = new Map()
  for (const [p, digest] of composition.workspace) {
    if (typeof p !== 'string' || !assetPath.test(p) || p.split('/').some((s, i) => i > 0 && (!s || s === '.' || s === '..')) ||
        typeof digest !== 'string' || !sha256.test(digest)) throw invalid()
    bytes.set(p, digest)
  }
  if (!bytes.has(frame) || !bytes.has(assetRoots[1] + '/workspace.json')) throw invalid()
  return Object.freeze({ app: composition.app, bytes, hostLifetime, startOwned })
}

export function provideOwnedStandard091(ctx, admitted) {
  if (ctx.get('pairKbStandardOwned', false) !== undefined) throw invalid()
  const token = Object.freeze(Object.create(null))
  bindings.set(token, checkedBinding(admitted))
  return ctx.provide('pairKbStandardOwned', token)
}

/**
 * The admitted PAIR launcher, never an overlay or a request, calls this in the
 * same module instance that Cordis loads. DSH 0.3 runProfile provides the
 * original snapshot object before any row mounts; no environment value is read.
 */
export function stageOwnedStandard091Profile(environment, admitted) {
  if (!environment || typeof environment !== 'object' || usedProfiles.has(environment)) throw invalid()
  const binding = checkedBinding(admitted)
  const slot = { binding, active: false, drain: undefined }
  let draining
  const withdraw = () => {
    if (pendingProfiles.get(environment) === slot) pendingProfiles.delete(environment)
    binding.hostLifetime.removeEventListener('abort', withdraw)
  }
  usedProfiles.add(environment)
  pendingProfiles.set(environment, slot)
  binding.hostLifetime.addEventListener('abort', withdraw, { once: true })
  return Object.freeze({
    active: () => slot.active && !binding.hostLifetime.aborted,
    withdraw,
    drain: () => {
      withdraw()
      return draining ??= Promise.resolve().then(() => slot.drain?.())
    },
  })
}

function reply(res, code, errorOrJSON, headers = {}) {
  if (!res.destroyed && !res.writableEnded && !res.headersSent) {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff', ...headers })
    res.end(JSON.stringify(typeof errorOrJSON === 'string' ? { error: errorOrJSON } : errorOrJSON))
  }
}

function locate(req, origin) {
  const raw = req.url ?? ''
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('#')) return
  try {
    const u = new URL(raw, origin)
    if (u.origin === origin && u.pathname === raw.split('?')[0]) return u
  } catch { /* malformed request never reaches an owner */ }
}

function sameOrigin(req, origin) {
  return req.headers['sec-fetch-site'] !== 'cross-site' &&
    (req.headers.origin === undefined || req.headers.origin === origin)
}

async function asset(app, path, sha, signal) {
  signal.throwIfAborted()
  const file = join(app, 'Contents/Resources/PAIRNEW/dist/workbench', path.slice(1))
  if (await realpath(file) !== file) throw invalid()
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const before = await fd.stat()
    if (!before.isFile() || before.nlink !== 1 || (before.mode & 0o7222) ||
        before.size < 1 || before.size > maxAsset) throw invalid()
    const body = await fd.readFile({ signal })
    if (body.length !== before.size || !sameFile(before, await fd.stat()) ||
        !sameFile(before, await lstat(file)) || createHash('sha256').update(body).digest('hex') !== sha)
      throw invalid()
    signal.throwIfAborted()
    return body
  } finally { await fd.close() }
}

export async function apply(ctx) {
  // The direct issuer always provisions at the root before rows mount.
  const direct = bindings.get(ctx.get('pairKbStandardOwned', false))
  const environment = ctx.get('launchEnvironment', false)
  const slot = pendingProfiles.get(environment)
  if (slot) {
    const row = ctx.fiber?.entry?.options
    if (direct || row?.id !== 'pair-kb-standard' || row.name !== '@pair/kb-standard') throw invalid()
    // Consume synchronously before startup. A second same-name row, a reload,
    // a cloned snapshot or another copy of this module cannot acquire it.
    pendingProfiles.delete(environment)
  }
  const binding = slot?.binding ?? direct
  if (!binding) return   // No owner: do not mount routes or start a backend.
  const retired = new AbortController()
  ctx.effect(() => () => retired.abort(), 'pair-kb-standard: retire on plugin unload')
  let closeCurrent
  const mounted = ctx.effect(async () => {
    const startup = AbortSignal.any([binding.hostLifetime, retired.signal])
    startup.throwIfAborted()
    const run = await binding.startOwned(startup)
    if (typeof run?.close !== 'function') throw invalid()
    let disposal
    const unregister = []
    let signal = startup
    const stop = () => {
      if (slot) slot.active = false
      if (!disposal) {
        disposal = Promise.resolve().then(async () => {
          let failure
          for (const remove of unregister.reverse()) {
            try { remove() } catch (error) { failure ??= error }
          }
          unregister.length = 0
          try { await run.close() } catch (error) { failure ??= error }
          if (failure) throw failure
        })
        signal.removeEventListener('abort', onRetire)
        retired.abort()
      }
      return disposal
    }
    closeCurrent = stop
    const onRetire = () => { void stop().catch(() => ctx.logger.warn('PAIRKB_STANDARD_SHUTDOWN_FAILED')) }
    try {
      if (run.kind !== 'standard-091-owned' || !(run.lifetime instanceof AbortSignal) ||
          typeof run.current !== 'function' ||
          !(run.documents === null || typeof run.documents?.handle === 'function') ||
          (run.verifyEmptyCatalog !== undefined && (run.documents !== null || typeof run.verifyEmptyCatalog !== 'function')))
        throw invalid()
      const docs = run.documents
      signal = AbortSignal.any([startup, run.lifetime])
      signal.addEventListener('abort', onRetire, { once: true })
      const current = async () => !signal.aborted && await run.current() === true && !signal.aborted
      if (!await current()) throw invalid()
      const admit = async (req, res, peer) => {
        if (!ownerPeer(peer) || peer.signal.aborted) return reply(res, peer ? 403 : 401, 'PAIRKB_STANDARD_OWNER_REQUIRED')
        const origin = ctx.webServer.getOrigin()
        if (req.headers.host !== new URL(origin).host || !sameOrigin(req, origin)) return reply(res, 403, 'ORIGIN_DENIED')
        const url = locate(req, origin)
        if (!url) return reply(res, 404, 'NOT_FOUND')
        if (!await current().catch(() => false)) return reply(res, 503, 'PAIRKB_PLUGIN_INACTIVE')
        if (peer.signal.aborted) return reply(res, 401, 'PAIRKB_STANDARD_OWNER_REQUIRED')
        return { origin, url }
      }
      unregister.push(ctx.webServer.register({
        kind: 'prefix', path: project, auth: 'required',
        handler: async (req, res, peer) => {
          const request = await admit(req, res, peer)
          if (!request) return
          const { origin, url } = request, method = actionNames.get(url.pathname)
          if (!method) return reply(res, 404, 'NOT_FOUND')
          if (req.method !== method || url.search) return reply(res, 405, 'METHOD_DENIED', { allow: method })
          if (method === 'POST' && (req.headers.origin !== origin || req.headers['x-pair-knowledge'] !== '1'))
            return reply(res, 403, 'ORIGIN_DENIED')
          const requestLifetime = AbortSignal.any([signal, peer.signal])
          if (requestLifetime.aborted) return reply(res, 503, 'PAIRKB_PLUGIN_INACTIVE')
          if (docs === null) {
            if (url.pathname !== project + '/catalog') return reply(res, 503, 'PAIRKB_STANDARD_LIBRARY_NOT_ENROLLED')
            if (run.verifyEmptyCatalog) {
              const empty = await Promise.resolve().then(() => run.verifyEmptyCatalog(requestLifetime)).catch(() => false)
              if (!empty || requestLifetime.aborted) return reply(res, 503, 'PAIRKB_STANDARD_READER_UNAVAILABLE')
            }
            return reply(res, 200, { mode: 'unconfigured', projects: [] })
          }
          const abortRead = () => { if (!res.writableEnded) res.destroy() }
          requestLifetime.addEventListener('abort', abortRead, { once: true })
          try {
            if (await docs.handle(req, res, origin) !== true) reply(res, 404, 'NOT_FOUND')
          } catch {
            reply(res, 503, 'PAIRKB_STANDARD_READER_UNAVAILABLE')
          } finally { requestLifetime.removeEventListener('abort', abortRead) }
        },
      }))
      for (const prefix of assetRoots) unregister.push(ctx.webServer.register({
        kind: 'prefix', path: prefix, auth: 'required',
        handler: async (req, res, peer) => {
          const request = await admit(req, res, peer)
          if (!request) return
          const { origin, url } = request, file = url.pathname
          if (req.method !== 'GET' && req.method !== 'HEAD')
            return reply(res, 405, 'METHOD_DENIED', { allow: 'GET, HEAD' })
          if (file === frame && (req.method !== 'GET' || req.url !== frame ||
              req.headers['sec-fetch-dest'] !== 'iframe' || req.headers['sec-fetch-site'] !== 'same-origin'))
            return reply(res, 403, 'KNOWLEDGE_VIEW_DENIED')
          const sha = binding.bytes.get(file)
          if (!sha) return reply(res, 404, 'NOT_FOUND')
          try {
            const requestLifetime = AbortSignal.any([signal, peer.signal])
            const body = await asset(binding.app, file, sha, requestLifetime)
            if (!await current() || requestLifetime.aborted) return reply(res, 503, 'PAIRKB_PLUGIN_INACTIVE')
            if (res.destroyed || res.writableEnded || res.headersSent) return
            const headers = {
              'content-type': mime.get(file.split('.').at(-1)) ?? 'application/octet-stream',
              'content-length': body.length, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
              'x-content-type-options': 'nosniff',
            }
            if (file === frame) {
              headers['content-security-policy'] = framePolicy
              headers['x-frame-options'] = 'SAMEORIGIN'
            } else if (pdfWorkerPath.test(file)) {
              // This rule applies only after authenticating the owner and checking
              // the exact worker bytes. The document iframe still has connect-src 'none'.
              const decoders = new URL(pdfDecoderPath, origin).href
              headers['content-security-policy'] =
                "default-src 'none'; script-src 'wasm-unsafe-eval' " + decoders + '; connect-src ' + decoders
            }
            res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : body)
          } catch {
            reply(res, signal.aborted ? 503 : 404, signal.aborted ? 'PAIRKB_PLUGIN_INACTIVE' : 'NOT_FOUND')
          }
        },
      }))
      signal.throwIfAborted()
      if (slot) slot.active = true
      return stop
    } catch (error) {
      await stop()
      throw error
    }
  }, 'pair-kb-standard: owned workbench mount')
  if (slot) slot.drain = async () => {
    retired.abort()
    // Cordis's own effect disposer joins an in-flight setup. When the captured
    // run exists, close its single idempotent teardown without waiting on any
    // unrelated profile effect or looking up a new engine.
    if (closeCurrent) await closeCurrent()
    else await mounted()
  }
  await mounted
}
