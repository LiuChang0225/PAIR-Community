/** Managed MCP fibers use the existing bridge and keep credentials out of installation records. @module */
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { isAbsolute } from 'node:path'
import { realpath, stat } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { ConfigInput as McpConfig } from '@deepseek-ai/dsh-mcp-client'
import { SkillCenterError } from './files.ts'
import type { ConnectorConfig, ContentItemId, SkillCenterProblem } from './types.ts'


/** Stable namespace for one approved content identity.
 * @param id - Publisher identity.
 * @returns Namespace accepted by the existing MCP bridge.
 */
export function serverName(id: ContentItemId): string {
  return `pair_${createHash('sha256').update(id).digest('hex').slice(0,20)}`
}

/** Private credential reference for one configured remote connector.
 * @param id - Publisher identity.
 * @param generation - Unique saved configuration generation.
 * @returns Credential-service address, never its value.
 */
export function credentialRef(id: ContentItemId, generation: string): CredentialRef {
  return `PAIR_MCP_${createHash('sha256').update(id).digest('hex').slice(0,24).toUpperCase()}_${createHash('sha256').update(generation).digest('hex').slice(0,24).toUpperCase()}` as CredentialRef
}

/** Compare the HTTP configuration identity authorized to retain a saved credential.
 * @param previous - Committed connector configuration.
 * @param next - Reviewed replacement configuration.
 * @returns Whether transport, complete URL and case-insensitive header name remain identical.
 */
export function sameCredentialTarget(previous: ConnectorConfig | undefined, next: ConnectorConfig): boolean {
  return previous?.transport === 'streamable-http' && next.transport === 'streamable-http'
    && new URL(previous.url).href === new URL(next.url).href
    && previous.headerName.toLowerCase() === next.headerName.toLowerCase()
}


function directoryProblem(error: unknown): SkillCenterProblem | undefined {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  switch (code) {
    case 'ENOENT': return 'directory-missing'
    case 'ENOTDIR': return 'directory-not-directory'
    case 'EACCES': case 'EPERM': return 'directory-unreadable'
    default: return undefined
  }
}

async function resolveLocalDirectory(path: string): Promise<string> {
  if (!isAbsolute(path)) throw new SkillCenterError('directory-relative')
  try {
    const directory = await realpath(path)
    if (!(await stat(directory)).isDirectory()) throw new SkillCenterError('directory-not-directory')
    return directory
  } catch (error) {
    if (error instanceof SkillCenterError) throw error
    const problem = directoryProblem(error)
    if (problem === undefined) throw error
    throw new SkillCenterError(problem, error)
  }
}

/** Validate local directories and construct the exact existing MCP plugin configuration.
 * @param ctx - Host credential provider.
 * @param id - Installed content identity.
 * @param input - User-reviewed connector settings.
 * @param timeout - Timeout for each MCP tool invocation.
 * @param credential - Reference owned by this configuration generation.
 * @returns Resolved bridge configuration; secrets stay only in memory.
 */
export async function connectorSpec(
  ctx: Context,
  id: ContentItemId,
  input: ConnectorConfig,
  timeout: number,
  credential?: CredentialRef,
): Promise<McpConfig> {
  const common = { serverName: serverName(id), toolCallTimeoutMs: timeout, failOnStartupError: true }
  switch (input.transport) {
    case 'filesystem': {
      const directory = await resolveLocalDirectory(input.directory)
      const require = createRequire(import.meta.url)
      const entry = require.resolve('@modelcontextprotocol/server-filesystem/dist/index.js')
      return { ...common, transport: 'stdio', command: process.execPath, args: [entry, directory], env: {}, cwd: directory }
    }
    case 'stdio': {
      const cwd = await resolveLocalDirectory(input.cwd)
      return { ...common, transport: 'stdio', command: input.command === 'node' ? process.execPath : input.command, args: input.args, env: {}, cwd }
    }
    case 'streamable-http': {
      const resolved = credential === undefined ? undefined : await ctx.credentials.resolve(credential)
      return { ...common, transport: 'streamable-http', url: input.url, headers: resolved === undefined ? {} : { [input.headerName]: resolved.value } }
    }
    /* v8 ignore next -- transport is the closed, validated connector union. */
    default: return assertNever(input)
  }
}
