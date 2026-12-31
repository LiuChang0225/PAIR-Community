/**
 * The MCP client host, `ctx.mcpClientHost`: the operations a plugin that manages MCP servers needs from this package.
 * The managing plugin creates it, so the host and the server instances it mounts run below that plugin's Fiber and end
 * with it.
 *
 * @module
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import { nativeProfileOwner,originalNativeOwner } from './native-profile-use.ts'
import * as McpClient from './index.ts'
import type { Config, StreamableHttpConfig } from './index.ts'
import { hasOAuthWithAuthorizationHeader, SERVER_NAME_PATTERN, StdioSchema, StreamableHttpSchema } from './config.ts'
import type { ConfigInput } from './config.ts'
import { resolveReconnectPolicy } from './connection.ts'
import { templatedFields } from './credentials.ts'
import { McpOAuthAuthorization } from './oauth.ts'
import type { McpOAuthConfig } from './oauth-options.ts'
import { probeServer } from './probe.ts'
import type { McpProbeOptions } from './probe.ts'
import { connectionStatusIn } from './status.ts'
import type { McpConnectionStatusHandle } from './status.ts'
import { assertTemplateSyntax } from './templates.ts'
import type { McpCloseResult, McpProbeResult } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Validates, mounts, probes, and authorizes MCP servers for the plugin that manages them. */
    mcpClientHost: McpClientHost
  }
}

/** One server instance the host mounted below its own Fiber. */
export interface McpServerInstance {
  /** Resolves with the instance's status handle once activation finishes; rejects with the activation failure. */
  readonly ready: Promise<McpConnectionStatusHandle>
  /**
   * Stop the instance and await its teardown.
   * @returns the cleanup result of its latest connection generation, or `undefined` when activation never registered one.
   */
  dispose(): Promise<McpCloseResult | undefined>
}

/** Validates, mounts, probes, and authorizes MCP servers for the plugin that manages them. */
const managedTokens=new WeakMap<object,symbol|undefined>()
export class McpClientHost extends Service {
  /**
   * The host's own context. A service method's `this.ctx` is the caller's context, so instances, probes, and
   * authorization owners use this one: they run below the host and end with it.
   */
  private readonly ownerContext: Context
  private readonly updateOwner=nativeProfileOwner(this.ctx,"mcpClientHost",this)
  private readonly updateInstances=new Set<McpServerInstance>()
  private readonly updateAuthorizations=new Set<McpOAuthAuthorization>()
  private updateEpoch=0
  private nativeEnter(admission?:symbol){return admission!==undefined&&admission===managedTokens.get(originalNativeOwner(this))?this.updateOwner.retain():this.updateOwner.enter()}
  protected fenceForUpdate(){const epoch=this.updateEpoch;return this.updateOwner.fence(()=>epoch===this.updateEpoch&&this.updateInstances.size===0&&this.updateAuthorizations.size===0)}

  /**
   * Provide `ctx.mcpClientHost` for the lifetime of the managing plugin.
   * @param ctx - the managing plugin's context; mounted instances, probes, and authorization owners use its services.
   */
  constructor(ctx: Context, managedAdmission?:symbol) {
    super(ctx, 'mcpClientHost')
    this.ownerContext = ctx;managedTokens.set(originalNativeOwner(this),managedAdmission)
  }

  /**
   * Resolve a server configuration and refuse what an instance would refuse when it starts.
   * @param input - server configuration before defaults.
   * @param path - configuration path naming the server; every failure message starts with it.
   * @returns the resolved configuration.
   * @throws when the server name, a field, a template token, the reconnect policy, or OAuth beside an Authorization
   *   header is invalid.
   */
  validate(input: ConfigInput, path: readonly string[]): Config {
    const where = path.join('.')
    if (!SERVER_NAME_PATTERN.test(input.serverName)) {
      throw new Error(`${where}: server name must match ${String(SERVER_NAME_PATTERN)}`)
    }
    const options = { path: [...path] }
    const config: Config = input.transport === 'stdio' ? StdioSchema(input, options) : StreamableHttpSchema(input, options)
    if (hasOAuthWithAuthorizationHeader(config)) {
      throw new Error(`${where}: OAuth and an Authorization header cannot be configured together`)
    }
    if (config.expandTemplates) {
      for (const [value, field] of templatedFields(config)) assertTemplateSyntax(value, `${where}.${field}`)
    }
    resolveReconnectPolicy(config.reconnect, `${where}.reconnect`)
    return config
  }

  /**
   * Mount one server instance below the host. The instance registers its tools and holds its `serverName` until disposed.
   * @param config - resolved server configuration, usually from {@link McpClientHost.validate}.
   * @returns the instance's activation and disposal.
   */
  mount(config: Config, admission?:symbol): McpServerInstance {
    const leave=this.nativeEnter(admission)
    try {
    // The host mounts this package's own entry, so every server instance is one plugin runtime: a reload of this
    // package replaces the host's instances together with the entries that load the same module.
    const fiber = this.ownerContext.plugin(McpClient, config)
    const releaseResource=this.updateOwner.retain()
    const instance: McpServerInstance = {
      ready: fiber.await().then(() => {
        const status = connectionStatusIn(fiber)
        /* v8 ignore next -- an instance registers its status cell before its activation completes */
        if (status === undefined) throw new Error(`mcp-client(${config.serverName}): activated without connection status`)
        return status
      }),
      dispose: async () => {
        const release=this.updateOwner.retain()
        try { await fiber.dispose()
          const result=connectionStatusIn(fiber)?.closure()
          if(result?.closeConfirmed===true&&result.cleanupError===undefined){if(this.updateInstances.delete(instance)){this.updateEpoch++;releaseResource()}}
          else this.updateOwner.unknown()
          return result
        } catch(error){this.updateOwner.unknown();throw error} finally{release()}
      },
    }
    this.updateInstances.add(instance);this.updateEpoch++
    this.updateOwner.track(instance.ready)
    return instance
    } finally { leave() }
  }

  /**
   * Probe a server without mounting it: resolve its templates, connect, list its tools, and close.
   * @param config - resolved server configuration; its startup budget does not bound the probe.
   * @param options - whole-probe budget, listing caps, and cancellation signal.
   * @returns the connect and list outcome with the cleanup result.
   * @throws for invalid options, malformed templates, or a missing required credentials provider.
   */
  async probe(config: Config, options?: McpProbeOptions, admission?:symbol): Promise<McpProbeResult> {
    const leave=this.nativeEnter(admission)
    try{const outcome=await probeServer(this.ownerContext, config, options);if(!outcome.closeConfirmed||outcome.cleanupError!==undefined)this.updateOwner.unknown();return outcome}
    finally{leave()}
  }

  /**
   * Create the explicit OAuth authorization owner of one server.
   * @param config - resolved Streamable HTTP configuration with OAuth.
   * @param changed - called after each change of the owner's attempt view.
   * @returns the owner; its caller retires and disposes it.
   */
  authorization(config: StreamableHttpConfig & { oauth: McpOAuthConfig }, changed: () => void, admission?:symbol): McpOAuthAuthorization {
    const leave=this.nativeEnter(admission)
    try{const owner=new McpOAuthAuthorization(this.ownerContext,config,changed,this.updateOwner,(confirmed)=>{if(confirmed){if(this.updateAuthorizations.delete(owner))this.updateEpoch++}else this.updateOwner.unknown()})
    this.updateAuthorizations.add(owner);this.updateEpoch++;return owner}finally{leave()}
  }
}
