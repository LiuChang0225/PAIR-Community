/** Authenticated JSON operations through DSH 0.3's owner-only exact Fetch routes. @module */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type { PairSkillCenter } from './index.ts'
import type { Config } from './types.ts'
import { SkillCenterError } from './files.ts'
import { parseAction } from './schema.ts'

async function body(req: Request, maximum: number): Promise<unknown> {
  const validHeaders = req.headers.get('content-type')?.startsWith('application/json') && req.headers.get('x-pair-skills') === '1'
  if (req.body === null) throw new SkillCenterError('operation-failed')
  const reader = req.body.getReader()
  const chunks: Buffer[] = []
  let length = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      if ((length += chunk.value.byteLength) > maximum) {
        throw new SkillCenterError('operation-failed')
      }
      if (validHeaders) chunks.push(Buffer.from(chunk.value))
    }
  } finally {
    reader.releaseLock()
  }
  if (!validHeaders) throw new SkillCenterError('operation-failed')
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function json(status: number, value: unknown, maximum: number): Response {
  const body = JSON.stringify(value)
  if (Buffer.byteLength(body) > maximum) throw new SkillCenterError('operation-failed')
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}

/** Register management endpoints only through Connection's native trust boundary. */
export function registerHttp(
  ctx: Context, service: PairSkillCenter, limits: Required<Pick<Config, 'maxRequestBytes' | 'maxResultBytes'>>,
): Array<() => Promise<void>> {
  const register = (
    path: string, method: 'GET' | 'POST', run: (req: Request) => Promise<unknown>,
  ) => ctx.connection.fetch.register({
    path: '/api/pair-skills/' + path,
    methods: [method],
    requestBody: method === 'POST' ? 'streaming' : 'buffered',
    fetch: async req => {
      try {
        return json(200, await run(req), limits.maxResultBytes)
      } catch (error) {
        const problem = error instanceof SkillCenterError ? error.problem : 'operation-failed'
        ctx.logger.warn('Content operation failed: ' + problem, error instanceof Error ? { name: error.name } : undefined)
        return json(400, { problem }, limits.maxResultBytes)
      }
    },
  })
  return [
    register('state', 'GET', () => service.snapshot()),
    register('applications', 'GET', async () => service.applications()),
    register('action', 'POST', req => service.httpAction(async () => parseAction(await body(req, limits.maxRequestBytes)))),
  ]
}

