/**
 * The read-only slice of the accepted 600c5263 Standard project workbench.
 * Construct only from operations already guarded by the admitted Standard
 * process, verified socket and one-library lease. WebServer still authenticates
 * the owner peer before dispatch; this module neither authenticates a user
 * nor starts/selects a backend or library authority.
 */
const prefix = '/api/pair-knowledge/project-workbench/'
const verbs = new Map([
  ['catalog', 'GET'], ['select', 'POST'], ['documents', 'POST'],
  ['inspect', 'POST'], ['original', 'POST'], ['versions', 'POST'],
])
// Exact limit of the existing 600c read selector JSON, not a PDF/model limit.
const selectorBytes = 4096
const projectErrors = Object.freeze(Object.assign(Object.create(null), {
  KNOWLEDGE_RETRIEVE_INPUT_INVALID: 400,
  IMPORT_INVALID_INPUT: 400,
  IMPORT_BUSY: 429,
  KNOWLEDGE_RETRIEVE_CORPUS_UNVERIFIED: 422,
  KNOWLEDGE_RETRIEVE_SCOPE_DENIED: 403,
  PAIRKB_DOCUMENT_SELECTION_EXPIRED: 410,
  KNOWLEDGE_RETRIEVE_STALE: 409,
  KNOWLEDGE_DOCUMENT_WRITE_PENDING: 409,
  KNOWLEDGE_DOCUMENT_VERSION_PROTECTED: 409,
  KNOWLEDGE_RETRIEVE_MISSING: 409,
  KNOWLEDGE_RETRIEVE_LIMIT: 502,
  KNOWLEDGE_RETRIEVE_CONTRACT: 502,
  KNOWLEDGE_MODEL_NOT_CONFIGURED: 422,
  KNOWLEDGE_PDF_UPLOAD_BUSY: 429,
  KNOWLEDGE_PDF_OCR_UNAVAILABLE: 422,
  KNOWLEDGE_AZURE_LAYOUT_UNAVAILABLE: 422,
  KNOWLEDGE_AZURE_LAYOUT_FAILED: 422,
}))
const fail = code => { throw Error(code) }
function json(res, status, body) {
  if (!res.destroyed && !res.writableEnded && !res.headersSent) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }
}
async function selector(req, signal) {
  if (Number(req.headers['content-length'] ?? 0) > selectorBytes) fail('REQUEST_TOO_LARGE')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    if (signal.aborted) fail('IMPORT_CANCELLED')
    const bytes = Buffer.from(chunk)
    if ((size += bytes.length) > selectorBytes) fail('REQUEST_TOO_LARGE')
    chunks.push(bytes)
  }
  let value
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { fail('INVALID_JSON') }
  if (!value || Array.isArray(value) || typeof value !== 'object') fail('INVALID_JSON')
  return value
}

/** Trusted host adapter for the existing Cordis documents.handle port. */
export function createOwnedStandardDocumentsHttp(operations, ownerLifetime) {
  if (!operations || typeof operations !== 'object' || !(ownerLifetime instanceof AbortSignal) ||
      Reflect.ownKeys(operations).length !== verbs.size)
    fail('KNOWLEDGE_RETRIEVE_SCOPE_DENIED')
  const read = new Map()
  for (const name of verbs.keys()) {
    const descriptor = Object.getOwnPropertyDescriptor(operations, name)
    if (typeof descriptor?.value !== 'function') fail('KNOWLEDGE_RETRIEVE_SCOPE_DENIED')
    read.set(name, descriptor.value)
  }
  return Object.freeze({
    async handle(req, res, origin) {
      if (typeof req.url !== 'string' || !req.url.startsWith(prefix)) return false
      let url
      try { url = new URL(req.url, origin) } catch { return false }
      if (url.origin !== origin || url.pathname !== req.url.split('?')[0] || url.hash) return false
      const action = url.pathname.slice(prefix.length)
      const verb = verbs.get(action)
      if (req.headers['sec-fetch-site'] === 'cross-site' ||
          (req.headers.origin !== undefined && req.headers.origin !== origin)) {
        json(res,403,{error:'ORIGIN_DENIED'})
        return true
      }
      // Deny unsupported actions before touching request bodies or operations.
      if (!verb || url.search || req.method !== verb) {
        json(res,405,{error:'METHOD_DENIED'})
        return true
      }
      if (verb === 'POST') {
        if (req.headers.origin !== origin || req.headers['x-pair-knowledge'] !== '1') {
          json(res,403,{error:'ORIGIN_DENIED'})
          return true
        }
        if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
          json(res,415,{error:'JSON_REQUIRED'})
          return true
        }
      }
      if (ownerLifetime.aborted) {
        json(res,503,{error:'PAIRKB_PLUGIN_INACTIVE'})
        return true
      }
      const connection = new AbortController(), stop = () => connection.abort()
      res.once('close',stop)
      const signal = AbortSignal.any([ownerLifetime, connection.signal])
      try {
        signal.throwIfAborted()
        const fn = read.get(action)
        const result = action === 'catalog'
          ? await fn()
          : await fn(await selector(req,signal),signal)
        signal.throwIfAborted()
        if (result === undefined) fail('KNOWLEDGE_RETRIEVE_SCOPE_DENIED')
        json(res,200,result)
      } catch (error) {
        if (!signal.aborted) {
          const code = error instanceof Error ? error.message : ''
          if (action === 'catalog') json(res,403,{error:'KNOWLEDGE_RETRIEVE_SCOPE_DENIED'})
          else if (Object.hasOwn(projectErrors,code)) json(res,projectErrors[code],{error:code})
          else if (code === 'REQUEST_TOO_LARGE') json(res,413,{error:code})
          else if (code === 'INVALID_JSON') json(res,400,{error:code})
          else json(res,503,{error:'KNOWLEDGE_RETRIEVE_UPSTREAM'})
        }
      } finally {
        res.removeListener('close',stop)
      }
      return true
    },
  })
}
