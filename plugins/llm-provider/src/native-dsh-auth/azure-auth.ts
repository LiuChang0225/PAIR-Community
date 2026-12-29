// Ported from LiuChang0225/PAIR @ feb365e6, blob 8ac3a0e7d2e7b9138c8e2374646493091fe0b18d.
/** Azure credential acquisition scoped to one plugin; only public login notices reach Clients. */

import { createHash } from 'node:crypto'
import type { AuthenticationRecord, TokenCredential } from '@azure/identity'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import type { CredentialKey, CredentialProvider, CredentialRecord } from '@deepseek-ai/dsh-credentials'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import type { AzureLoginOptions, AzureLoginUpdate, AzureSsoStatus, AzureSsoOptions } from './types.ts'

/** Resolved Cognitive Services scope shared by stored-token and login requests. */
export const DEFAULT_AZURE_RESOURCE = 'https://cognitiveservices.azure.com'

/** Default early-refresh interval for an Azure access token. */
export const DEFAULT_AZURE_REFRESH_BUFFER_MS = 300_000

/**
 * A credential that reports the serialized authentication record its sign-in produced.
 * Persisting that record is what lets a later process ask the same account for a token instead of
 * starting a new sign-in; a credential reporting none is still usable, it just cannot renew
 * silently until the next process signs in again.
 */
export interface AzureSignInRecord {
  /** Serialized record reported by this credential's sign-in, or undefined when it reports none. */
  authenticationRecord(): string | undefined
}

/**
 * A credential factory accepts the operation's public progress callback and any stored record.
 * @param options - route authentication policy.
 * @param notify - public sign-in progress for explicit login calls.
 * @param authenticationRecord - serialized record from an earlier sign-in, when one is stored.
 * @returns the credential to acquire a token from.
 */
export type AzureCredentialFactory = (
  options: AzureSsoOptions,
  notify?: (update: AzureLoginUpdate) => void,
  authenticationRecord?: string,
) => Promise<TokenCredential>

/**
 * Read the serialized record a credential reported for its own sign-in.
 * @param credential - the credential an acquisition used.
 * @returns the record, or undefined for a credential that keeps no sign-in record.
 */
function signInRecord(credential: TokenCredential): string | undefined {
  const report = (credential as Partial<AzureSignInRecord>).authenticationRecord
  return typeof report === 'function' ? report.call(credential) : undefined
}

/** Interactive credential: the SDK's two sign-in credentials, typed by the members this module calls. */
interface AzureInteractiveSignIn extends TokenCredential {
  authenticate(scopes: string | string[], options?: object): Promise<AuthenticationRecord | undefined>
}

/**
 * Convert an Azure resource URL to its token scope.
 * @param resource - resource URL, optionally already ending in `/.default`.
 * @returns the canonical OAuth scope.
 */
export function azureScope(resource = DEFAULT_AZURE_RESOURCE): string {
  const value = resource.trim().replace(/\/+$/, '')
  if (!URL.canParse(value) || !value.startsWith('https://')) throw new LlmError('Azure resource must be an HTTPS URL', 'INVALID_REQUEST')
  return value.endsWith('/.default') ? value : `${value}/.default`
}

/**
 * Reject invalid identity and expiry settings before accessing credentials or starting authentication.
 * @param options - public login parameters or route authentication settings.
 * @throws {LlmError} code `INVALID_REQUEST` for a blank identity, invalid resource, or unbounded refresh interval.
 */
export function validateAzureOptions(options: AzureSsoOptions): void {
  azureScope(options.resource)
  for (const field of ['tenantId', 'clientId'] as const) {
    if (options[field] !== undefined && options[field].trim().length === 0) {
      throw new LlmError(`Azure ${field} must not be blank; omit it to use the SDK default`, 'INVALID_REQUEST')
    }
  }
  if (options.refreshBufferMs !== undefined && (!Number.isFinite(options.refreshBufferMs)
    || options.refreshBufferMs < 0 || options.refreshBufferMs > MAX_TIMER_DELAY_MS)) {
    throw new LlmError('Azure refreshBufferMs must be a bounded non-negative interval', 'INVALID_REQUEST')
  }
}

/**
 * Create an Azure Identity credential without importing the SDK during ordinary plugin startup.
 * @param options - tenant, application, and interaction policy.
 * @param notify - callback for browser or device-code instructions.
 * @param authenticationRecord - serialized record from an earlier sign-in, when one is stored.
 * @returns the credential, which reports the record its own sign-in produced.
 */
export async function azureCredential(
  options: AzureSsoOptions,
  notify?: (update: AzureLoginUpdate) => void,
  authenticationRecord?: string,
): Promise<TokenCredential> {
  const {
    AuthenticationRequiredError, AzureCliCredential, DeviceCodeCredential, InteractiveBrowserCredential,
    deserializeAuthenticationRecord, serializeAuthenticationRecord,
  } = await import('@azure/identity')
  const identity = {
    ...options.tenantId === undefined ? {} : { tenantId: options.tenantId },
    ...options.clientId === undefined ? {} : { clientId: options.clientId },
  }
  if (options.autoLogin === false) return new AzureCliCredential(identity)
  if (options.loginMode === 'device-code' && notify === undefined) {
    throw new LlmError('Complete Azure device-code sign-in from Models settings before sending a request', 'MISSING_CREDENTIAL')
  }
  const deviceCode = options.loginMode === 'device-code'
  /**
   * Every credential here reports a cache miss instead of prompting on its own, so the one place
   * that decides a sign-in is needed is this function, after the notice it publishes.
   */
  const open = (record?: AuthenticationRecord): AzureInteractiveSignIn => deviceCode
    ? new DeviceCodeCredential({
      ...identity,
      disableAutomaticAuthentication: true,
      userPromptCallback: (info) => { notify?.({ kind: 'notice', url: info.verificationUri, code: info.userCode }) },
      ...record === undefined ? {} : { authenticationRecord: record },
    })
    : new InteractiveBrowserCredential({
      ...identity,
      disableAutomaticAuthentication: true,
      ...record === undefined ? {} : { authenticationRecord: record },
    })
  let serialized = authenticationRecord
  let bound: AuthenticationRecord | undefined
  if (serialized !== undefined) {
    try { bound = deserializeAuthenticationRecord(serialized) }
    catch (_unreadableRecord) {
      // A record this SDK version cannot read is treated as absent; the next sign-in writes a new one.
      serialized = undefined
    }
  }
  const silent = bound === undefined ? undefined : open(bound)
  /**
   * The credential this process signed in through. Its own cache holds the refresh token, so
   * reusing it is what turns a later access-token expiry into a silent renewal.
   */
  let interactive: AzureInteractiveSignIn | undefined
  const credential: TokenCredential & AzureSignInRecord = {
    authenticationRecord: (): string | undefined => serialized,
    async getToken(scope, tokenOptions) {
      for (const attempt of [silent, interactive]) {
        if (attempt === undefined) continue
        try { return await attempt.getToken(scope, tokenOptions) }
        catch (error) {
          if (!(error instanceof AuthenticationRequiredError)) throw error
        }
      }
      notify?.({ kind: 'notice' })
      interactive ??= open()
      const authenticated = await interactive.authenticate(scope, tokenOptions)
      if (authenticated !== undefined) serialized = serializeAuthenticationRecord(authenticated)
      return interactive.getToken(scope, tokenOptions)
    },
  }
  return credential
}

/**
 * Record address for one Azure identity: the scope a token is requested for, the record key it is
 * stored under, and the interval before expiry that already counts as due for renewal.
 * @param options - route authentication policy.
 * @returns the three facts every acquisition and status read derives from the same identity.
 */
function azureAddress(options: AzureSsoOptions): { scope: string; key: CredentialKey; buffer: number } {
  const scope = azureScope(options.resource)
  const account = options.entraAccount
  if (account !== undefined && (account.tenantId !== options.tenantId || account.clientId !== options.clientId || !/^[0-9a-f]{64}$/.test(account.accountFingerprint) || !account.user || scope !== 'https://ai.azure.com/.default')) throw new LlmError('Confirmed Azure identity mismatch', 'INVALID_REQUEST')
  const identity = JSON.stringify([options.tenantId ?? '', options.clientId ?? '', scope, ...(account === undefined ? [] : [account.accountFingerprint, account.user])])
  return {
    scope,
    key: credentialKey('llm-pi-ai-azure', `token-${createHash('sha256').update(identity).digest('hex')}`),
    buffer: options.refreshBufferMs ?? DEFAULT_AZURE_REFRESH_BUFFER_MS,
  }
}

function verifyConfirmedRecord(options:AzureSsoOptions,serialized:string|undefined):void {
  const expected=options.entraAccount
  if(expected===undefined)return
  let record:any
  try{record=JSON.parse(serialized??'')}catch {throw new LlmError('Confirmed Azure account record missing','AUTH')}
  const hash=createHash('sha256').update(JSON.stringify([expected.tenantId,expected.clientId,record.homeAccountId])).digest('hex')
  if(typeof record.homeAccountId!=='string'||typeof record.username!=='string'||record.username.toLowerCase()!==expected.user.toLowerCase()||
     record.tenantId?.toLowerCase()!==expected.tenantId||record.clientId?.toLowerCase()!==expected.clientId||hash!==expected.accountFingerprint)
    throw new LlmError('Confirmed Azure account changed','AUTH')
}
interface AzureAccessToken {
  type: 'azure-access-token'
  token: string
  expiresOnTimestamp: number
  /** Serialized record of the sign-in that produced this token, when the credential reported one. */
  authenticationRecord?: string
}

/** One open SDK credential, the listener that currently owns its sign-in progress, and its record. */
interface AzureCredentialLease {
  /** Serialized sign-in record this credential was bound to; a change needs a rebind. */
  record: string | undefined
  credential: TokenCredential
  /** Whoever is watching a sign-in operation right now; cleared when that operation ends. */
  listener: { current: ((update: AzureLoginUpdate) => void) | undefined }
}

/**
 * The identity one credential is opened for: its record address plus the policy that chose the
 * SDK credential. A CLI-only request and an interactive login for the same tenant and resource
 * must never share a credential — the first one answers every later token request with the CLI
 * probe that already failed.
 * @param key - record address of the identity.
 * @param options - route authentication policy.
 * @returns the lease identity.
 */
function leaseIdentity(key: CredentialKey, options: AzureSsoOptions): string {
  return [key, options.autoLogin === false ? 'cli' : 'interactive', options.loginMode ?? 'browser'].join('|')
}

/** Parse the owner-defined record before using a persisted credential. */
function storedToken(record: CredentialRecord | undefined): AzureAccessToken | undefined {
  if (record === undefined) return undefined
  const value = record.kind === 'grant' ? record.payload : undefined
  if (typeof value !== 'object' || value === null
    || !('type' in value) || value.type !== 'azure-access-token'
    || !('token' in value) || typeof value.token !== 'string' || value.token.length === 0
    || !('expiresOnTimestamp' in value) || typeof value.expiresOnTimestamp !== 'number'
    || !Number.isFinite(value.expiresOnTimestamp)
    || 'authenticationRecord' in value && typeof value.authenticationRecord !== 'string') {
    throw new LlmError('Stored Azure authorization is invalid; remove its credential record and sign in again', 'AUTH')
  }
  return value as AzureAccessToken
}

/**
 * Instance-owned Azure token cache; credential records survive Host restarts.
 * @param credentials - request-time access to the optional durable credential store.
 * @param factory - Azure SDK factory; tests supply an instance-local replacement.
 */
export class AzureTokenManager {
  private readonly lifetime = new AbortController()
  private readonly cache = new Map<CredentialKey, AzureAccessToken>()
  private readonly active = new Set<Promise<string>>()
  /**
   * One open SDK credential per identity. The credential owns the SDK's token cache, which is
   * where the refresh token lives; reusing it is what lets an expired access token be renewed in
   * place instead of starting another interactive sign-in.
   */
  private readonly leases = new Map<string, AzureCredentialLease>()

  constructor(
    private readonly credentials: () => CredentialProvider | undefined,
    private readonly factory: AzureCredentialFactory = azureCredential,
  ) {}

  /**
   * Open or reuse the credential for one identity, rebinding when the stored record changed.
   * @param identity - record address plus the auth policy that chose the credential.
   * @param options - route authentication policy.
   * @param notify - the sign-in operation currently allowed to receive progress, if any.
   * @param authenticationRecord - serialized record the caller has stored, if any.
   * @returns the credential to acquire from.
   */
  private async credential(
    identity: string, options: AzureSsoOptions, notify: ((update: AzureLoginUpdate) => void) | undefined,
    authenticationRecord: string | undefined,
  ): Promise<TokenCredential> {
    const open = this.leases.get(identity)
    if (open !== undefined && open.record === authenticationRecord) {
      // The same credential serves later operations; progress belongs to whichever one is running.
      open.listener.current = notify
      return open.credential
    }
    const listener: AzureCredentialLease['listener'] = { current: notify }
    const credential = await this.factory(options, (update) => { listener.current?.(update) }, authenticationRecord)
    this.leases.set(identity, { record: authenticationRecord, credential, listener })
    return credential
  }

  /**
   * Resolve a token under the store's cross-process record lock.
   * @param options - route authentication policy.
   * @param signal - request cancellation.
   * @param notify - public sign-in progress for explicit login calls.
   * @returns the credential, accessible only inside the Host.
   */
  async get(options: AzureSsoOptions = {}, signal?: AbortSignal, notify?: (update: AzureLoginUpdate) => void): Promise<string> {
    const requestSignal = AbortSignal.any([this.lifetime.signal, ...signal === undefined ? [] : [signal]])
    const task = this.acquire(options, requestSignal, notify)
    this.active.add(task)
    try {
      const token = await task
      requestSignal.throwIfAborted()
      return token
    } catch (error) {
      if (error instanceof LlmError) throw error
      signal?.throwIfAborted()
      this.lifetime.signal.throwIfAborted()
      throw new LlmError('Azure authentication failed; verify the tenant, application and access policy', 'AUTH', { cause: error })
    } finally {
      this.active.delete(task)
    }
  }

  /**
   * Report whether a stored token for this identity still sits outside its refresh buffer.
   * @param options - route authentication policy.
   * @returns presence and expiry of the stored token; never the token.
   */
  async status(options: AzureSsoOptions = {}): Promise<AzureSsoStatus> {
    validateAzureOptions(options)
    const { key, buffer } = azureAddress(options)
    const store = this.credentials()
    let token: AzureAccessToken | undefined
    if (store === undefined) {
      token = this.cache.get(key)
    } else {
      try { token = storedToken(await store.readRecord(key)) }
      catch (_unreadableRecord) {
        // A record this owner cannot parse reads as absent here; the request path still fails loud.
        return { authorized: false }
      }
    }
    if (token !== undefined) { try { verifyConfirmedRecord(options,token.authenticationRecord) } catch { return {authorized:false} } }
    return token === undefined
      ? { authorized: false }
      : { authorized: token.expiresOnTimestamp - buffer > Date.now(), expiresAt: token.expiresOnTimestamp }
  }

  /** Adopt only the internally verified, explicitly confirmed inference grant. The
   * caller owns the exact settings revision and must not call this for ARM. */
  validateConfirmed(options: AzureSsoOptions, record: {token:string;expiresOnTimestamp:number;authenticationRecord?:string}, signal?:AbortSignal): void {
    signal?.throwIfAborted()
    this.lifetime.signal.throwIfAborted()
    validateAzureOptions(options)
    const {scope,buffer}=azureAddress(options)
    if (!options.entraAccount || scope!=='https://ai.azure.com/.default' || !record.token || !Number.isFinite(record.expiresOnTimestamp) || record.expiresOnTimestamp <= Date.now()+buffer)
      throw new LlmError('Confirmed Azure inference credential unavailable','AUTH')
    verifyConfirmedRecord(options,record.authenticationRecord)
    if (this.credentials()===undefined) throw new LlmError('Azure credential store unavailable','AUTH')
  }
  async adoptConfirmed(options: AzureSsoOptions, record: {token:string;expiresOnTimestamp:number;authenticationRecord?:string}, signal?:AbortSignal): Promise<void> {
    this.validateConfirmed(options,record,signal)
    const {key}=azureAddress(options)
    const token: AzureAccessToken={type:'azure-access-token',token:record.token,expiresOnTimestamp:record.expiresOnTimestamp,...record.authenticationRecord === undefined ? {} : {authenticationRecord:record.authenticationRecord}}
    const store=this.credentials()
    if (store === undefined) throw new LlmError('Azure credential store unavailable','AUTH')
    await store.modifyRecord(key, () => ({kind:'grant',payload:token}))
  }

  /** Read only a current, explicitly acquired Entra credential. Never ask the user to sign in from a chat turn. */
  async getSaved(options: AzureSsoOptions, signal?: AbortSignal): Promise<string> {
    validateAzureOptions(options)
    signal?.throwIfAborted()
    const { key, buffer } = azureAddress(options)
    const store = this.credentials()
    const saved = store === undefined ? this.cache.get(key) : storedToken(await store.readRecord(key))
    signal?.throwIfAborted()
    if (!saved || saved.expiresOnTimestamp - buffer <= Date.now()) {
      throw new LlmError('Complete Azure sign-in from Models settings before sending a request', 'MISSING_CREDENTIAL')
    }
    verifyConfirmedRecord(options,saved.authenticationRecord)
    return saved.token
  }

  private async acquire(options: AzureSsoOptions, signal: AbortSignal, notify?: (update: AzureLoginUpdate) => void): Promise<string> {
    signal.throwIfAborted()
    validateAzureOptions(options)
    const { scope, key, buffer } = azureAddress(options)
    if (options.loginMode === 'device-code' && notify === undefined) {
      throw new LlmError('Complete Azure device-code sign-in from Models settings before sending a request', 'MISSING_CREDENTIAL')
    }
    const identity = leaseIdentity(key, options)
    const read = (token: AzureAccessToken | undefined): string | undefined => {
      if (token===undefined||token.expiresOnTimestamp-buffer<=Date.now()) return undefined
      verifyConfirmedRecord(options,token.authenticationRecord);return token.token
    }
    const acquire = async (stored: AzureAccessToken | undefined): Promise<AzureAccessToken> => {
      signal.throwIfAborted()
      const credential = await this.credential(identity, options, notify, stored?.authenticationRecord)
      signal.throwIfAborted()
      const token = await credential.getToken(scope, { abortSignal: signal })
      signal.throwIfAborted()
      if (token === null || token.token.length === 0) throw new LlmError('Azure authentication returned no access token', 'AUTH')
      const authenticationRecord = signInRecord(credential) ?? stored?.authenticationRecord
      verifyConfirmedRecord(options,authenticationRecord)
      // The credential now answers for that record, so the next acquisition must keep reusing it
      // rather than replacing a credential whose cache still holds the refresh token.
      const lease = this.leases.get(identity)
      if (lease !== undefined && authenticationRecord !== undefined) lease.record = authenticationRecord
      return {
        type: 'azure-access-token', token: token.token, expiresOnTimestamp: token.expiresOnTimestamp,
        ...authenticationRecord === undefined ? {} : { authenticationRecord },
      }
    }
    const store = this.credentials()
    if (store !== undefined) {
      const cached = read(storedToken(await store.readRecord(key)))
      signal.throwIfAborted()
      if (cached !== undefined) return cached
      const record = await store.modifyRecord(key, async (current) => {
        signal.throwIfAborted()
        const present = storedToken(current)
        if (read(present) !== undefined) return undefined
        return { kind: 'grant', payload: await acquire(present) }
      })
      const token = storedToken(record)
      if (token === undefined) throw new LlmError('Azure sign-in did not persist its credential', 'AUTH')
      return token.token
    }
    const cached = read(this.cache.get(key))
    if (cached !== undefined) return cached
    const token = await acquire(this.cache.get(key))
    this.cache.set(key, token)
    return token.token
  }

  /**
   * Stream device-code instructions and confirmation without returning a credential.
   * @param options - explicit interactive login parameters.
   * @param signal - initiating Client's cancellation.
   * @returns public login updates.
   */
  async *login(options: AzureLoginOptions, signal: AbortSignal): AsyncIterable<AzureLoginUpdate> {
    const controller = new AbortController()
    const requestSignal = AbortSignal.any([this.lifetime.signal, signal, controller.signal])
    const identity = this.identityOf(options)
    const updates: AzureLoginUpdate[] = []
    let wake: (() => void) | undefined
    const state: { done: boolean; failure?: Error } = { done: false }
    const running = this.get({ ...options, autoLogin: true }, requestSignal, (update) => {
      if (requestSignal.aborted) return
      updates.push(update)
      wake?.()
    }).then(() => { updates.push({ kind: 'authorized' }) }, (error: unknown) => {
      state.failure = error instanceof Error ? error : new LlmError('Azure sign-in failed', 'AUTH', { cause: error })
    }).finally(() => {
      state.done = true
      wake?.()
    })
    try {
      while (!state.done || updates.length > 0) {
        requestSignal.throwIfAborted()
        const next = updates.shift()
        if (next !== undefined) yield next
        else await new Promise<void>((resolve) => { wake = resolve })
      }
      requestSignal.throwIfAborted()
      if (state.failure !== undefined) throw state.failure
    } finally {
      controller.abort()
      await running
      // A device code raised after this operation ended has no reader left; drop the listener so
      // the credential cannot deliver progress into a finished stream.
      if (identity !== undefined) {
        const lease = this.leases.get(identity)
        if (lease !== undefined) lease.listener.current = undefined
      }
    }
  }

  /**
   * Lease identity of these options, for releasing a login's listener.
   * @param options - the login's own parameters.
   * @returns the identity, or undefined when the options cannot address a record at all.
   */
  private identityOf(options: AzureLoginOptions): string | undefined {
    try { return leaseIdentity(azureAddress(options).key, options) }
    catch (_unaddressableIdentity) {
      // Invalid options already fail loud in `get()`; this path only has to avoid a second throw.
      return undefined
    }
  }

  /** Abort outstanding SDK requests and await their settlement before releasing cached credentials. */
  async dispose(): Promise<void> {
    this.lifetime.abort()
    await Promise.allSettled(this.active)
    this.cache.clear()
    this.leases.clear()
  }
}
