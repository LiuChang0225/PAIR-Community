/**
 * The Host reads and writes the Models cards perform, as callbacks built in the
 * plugin body. Cards receive these instead of a context: the outcomes name what
 * a card renders — a stored view, a stale revision, a refusal message — so the
 * failure codes and Remote namespaces stay in the apply world.
 */

import {accountRemote} from './provider-account-wire.mjs'
import type {AzureSetupOperations} from './AzureSetupControl.tsx'
import type {ProviderAccountOperations} from './ProviderAccountControl.tsx'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {
  LlmDiscoveredModel, LlmModelDiscoveryRequest,
  SettingsNamespaceView, SettingsPathOpView,
} from '@deepseek-ai/dsh-api-remotes/client'

/** What one namespace write answered. */
export type SettingsWriteOutcome =
  /** Committed; the view carries the stored user subtree and the new revision. */
  | { readonly kind: 'written'; readonly view: SettingsNamespaceView }
  /**
   * The stored revision moved after the card read it, so the draft is stale.
   * The message stays for callers that report the Host diagnostic as it is.
   */
  | { readonly kind: 'conflict'; readonly message: string }
  /** The gateway did not confirm whether the Host committed the change. */
  | { readonly kind: 'unconfirmed'; readonly message: string }
  /** The Host refused the mutation. */
  | { readonly kind: 'refused'; readonly message: string }

/** What one endpoint interrogation answered. */
export type ModelDiscoveryOutcome =
  /** The candidates the provider disclosed, in its own order. */
  | { readonly kind: 'found'; readonly models: readonly LlmDiscoveredModel[] }
  /** The interrogation was refused, with the Host's own diagnostic. */
  | { readonly kind: 'refused'; readonly message: string }

/** The Host operations the Models page and its cards invoke. */
export interface ModelsOperations {
  accounts?:ProviderAccountOperations
  azureSetup?:AzureSetupOperations
  /**
   * Store one credential literal under its reference.
   * @param ref - credential reference name.
   * @param value - the literal to store.
   * @returns the refusal message, or undefined once stored.
   */
  storeCredential(ref: string, value: string): Promise<string | undefined>
  /**
   * Remove one credential reference (idempotent).
   * @param ref - credential reference name.
   * @returns the refusal message, or undefined once removed.
   */
  removeCredential(ref: string): Promise<string | undefined>
  /**
   * Apply path operations to one settings namespace.
   * @param ns - settings namespace identity.
   * @param ops - ordered path operations against the stored section, as the
   * wire takes them (the Remote signature owns the array).
   * @param expectedRevision - revision the draft was opened at, or undefined to write unfenced.
   * @returns the write outcome the card renders from.
   */
  writeSettings(
    ns: string,
    ops: SettingsPathOpView[],
    expectedRevision: number | undefined,
  ): Promise<SettingsWriteOutcome>
  /**
   * Ask a provider endpoint what models it serves.
   * @param settingsNs - namespace whose adapter family answers.
   * @param request - endpoint facts as the form currently shows them.
   * @returns the candidates, or the refusal.
   */
  discoverModels(settingsNs: string, request: LlmModelDiscoveryRequest): Promise<ModelDiscoveryOutcome>
}

/**
 * Bind the page's Host operations to the plugin's own Remote namespaces.
 * @param ctx - the page plugin's context, which declares `remote:credentials`,
 * `remote:llm`, and `remote:settings` in its own `inject`.
 * @returns the callbacks the section and its cards are injected with.
 */
export function createModelsOperations(ctx: ClientContext): ModelsOperations {
  let mounted:Promise<ClientContext['remote']>|undefined
  async function connect(){
    mounted ??= (async()=>{
      const dispose = await ctx.remote.$mount(accountRemote)
      let remote:ClientContext['remote']|undefined
      const scope=ctx.inject(['remote.pairProviderAccounts'], scoped=>{remote=scoped.remote})
      try {
        await scope
        if(remote===undefined)throw Error('PAIR_ACCOUNT_REMOTE_UNAVAILABLE')
        return remote
      } catch(error) {
        await scope.dispose()
        await dispose()
        throw error
      }
    })().catch(error=>{mounted=undefined;throw error})
    return await mounted
  }
  const methods=accountRemote.methods
  function setupValue<T>(reply:{ok:true;value:T}|{ok:false;error:unknown}):T {
    if(reply.ok)return reply.value
    const raw=reply.error&&typeof reply.error==='object'&&'message' in reply.error?reply.error.message:undefined
    throw Error(typeof raw==='string'&&/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]{1,64}$/.test(raw)?raw:'PAIR_AZURE_SETUP_UNAVAILABLE')
  }
  return {
    azureSetup:{
      async azureSetupProbe(input,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupProbe'].invoke(remote,{setupInput:input},signal))},
      async azureSetupLogin(input,signal){const remote=await connect();signal.throwIfAborted();return methods['pairProviderAccounts/azureSetupLogin'].invoke(remote,{setupInput:input},signal)},
      async azureSetupConfirm(session,account,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupConfirm'].invoke(remote,{setupSession:session,setupAccount:account},signal))},
      async azureSetupResources(binding,subscriptionId,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupResources'].invoke(remote,{setupBinding:binding,setupSubscription:subscriptionId},signal))},
      async azureSetupDeployments(binding,subscriptionId,endpoint,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupDeployments'].invoke(remote,{setupBinding:binding,setupSubscription:subscriptionId,setupEndpoint:endpoint},signal))},
      async azureSetupStage(binding,subscriptionId,endpoint,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupStage'].invoke(remote,{setupBinding:binding,...subscriptionId===undefined?{}:{setupSubscription:subscriptionId},setupEndpoint:endpoint},signal))},
      async azureSetupCommit(ticket,expectedRevision,models,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupCommit'].invoke(remote,{setupTicket:ticket,setupRevision:expectedRevision,setupModels:models},signal))},
      async azureSetupCancel(handle,signal){const remote=await connect();signal.throwIfAborted();return setupValue(await methods['pairProviderAccounts/azureSetupCancel'].invoke(remote,{setupHandle:handle},signal))},
    },
    accounts:{
      async status(provider,signal){
        const remote=await connect()
        signal.throwIfAborted()
        const result=await methods['pairProviderAccounts/status'].invoke(remote,{provider},signal)
        if(!result.ok)throw Error('PAIR_ACCOUNT_STATUS_UNAVAILABLE')
        return result.value
      },
      async checkConnection(provider,model,signal){
        const remote=await connect()
        signal.throwIfAborted()
        const result=await methods['pairProviderAccounts/checkConnection'].invoke(remote,{provider,model},signal)
        if(!result.ok)throw Error('PAIR_CONNECTION_TEST_UNAVAILABLE')
        return result.value
      },
      async azureCliStatus(provider,signal){
        const remote=await connect()
        signal.throwIfAborted()
        const result=await methods['pairProviderAccounts/azureCliStatus'].invoke(remote,{provider},signal)
        if(!result.ok)throw Error('PAIR_AZURE_CLI_STATUS_UNAVAILABLE')
        return result.value
      },
      async login(provider,signal){
        const remote=await connect()
        signal.throwIfAborted()
        return methods['pairProviderAccounts/login'].invoke(remote,{provider},signal)
      },
    },
    storeCredential: async (ref, value) => {
      const response = await ctx.remote.credentials.set(ref, value)
      return response.ok ? undefined : response.error.message
    },
    removeCredential: async (ref) => {
      const response = await ctx.remote.credentials.unset(ref)
      return response.ok ? undefined : response.error.message
    },
    writeSettings: async (ns, ops, expectedRevision) => {
      const response = await ctx.remote.settings.mutate(ns, ops, expectedRevision)
      if (response.ok) return { kind: 'written', view: response.value }
      const { code, message } = response.error
      if (code === 'settings/conflict') return { kind: 'conflict', message }
      if (code === 'settings/rejected') return { kind: 'refused', message }
      return { kind: 'unconfirmed', message }
    },
    discoverModels: async (settingsNs, request) => {
      const response = await ctx.remote.llm.discoverModels(settingsNs, request)
      return response.ok
        ? { kind: 'found', models: response.value }
        : { kind: 'refused', message: response.error.message }
    },
  }
}
