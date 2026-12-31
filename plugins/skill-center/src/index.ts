/** Engineering catalog, atomic installation selections and scoped Skill/MCP activation. @module @pair/skill-center */
import { access, mkdir, realpath, rm } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { Context, FiberState, Service, symbols } from '@deepseek-ai/cordis'
import { setTimeout as delay } from 'node:timers/promises'
import z from '@deepseek-ai/schemastery'
import { execa } from 'execa'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { scrubbedParentEnv } from '@deepseek-ai/dsh-subprocess'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { SkillCandidate, SkillProviderControl } from '@deepseek-ai/dsh-skill'
import { FileSystemSkillProvider } from '@deepseek-ai/dsh-skill-filesystem'
import { McpClientHost, type McpConnectionStatus, type McpServerInstance } from '@deepseek-ai/dsh-mcp-client'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { credentialRef, connectorSpec, sameCredentialTarget, serverName } from './connectors.ts'
import { collectRetiredSkills, contentDirectory, localSkillDirectory, localSkillMarkdown, prepareSkill, publishStagedSkill, readCatalogSource, readPublishedSkillName, readState, saveState, skillDirectory, stageSkillContent, stageSkillDirectory, SkillCenterError } from './files.ts'
import { registerHttp } from './http.ts'
import { initializeEmptyCatalog } from './initialization.ts'
import { markCatalogRootUsed, wasCatalogRootUsed } from './publication-usage.ts'
import { documentRuntimeAvailable, documentSkillDependency, resolveDocumentRuntime, withDocumentRuntime, type DocumentRuntimePaths } from './document-runtime.ts'
import type { AddSkillSource, Config, ContentCatalog, ContentItem, ContentItemId, ContentItemView, DiscoveryProjection, Installation, InstallationState, PairApplicationId, PairApplicationList, PairApplicationMetadata, PairApplicationStatus, PairApplicationView, SkillCenterAction, SkillCenterProblem, SkillCenterSnapshot } from './types.ts'

export type { Config, ContentCatalog, ContentItem, ContentItemId, ContentItemView, ConnectorConfig, Installation, PairApplicationId, PairApplicationList, PairApplicationMetadata, PairApplicationOpenResult, PairApplicationPanelId, PairApplicationStatus, PairApplicationView, SkillCenterSnapshot } from './types.ts'

const APPLICATION_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const APPLICATION_VERSION = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/

function applicationText(value: string, field: string): string {
  if (value.trim() === '' || value.length > 4096) {
    throw new Error(`pair-skill-center: application ${field} must be a non-empty string of at most 4096 characters`)
  }
  return value.trim()
}

function applicationIdentity<T extends string>(value: T, field: string): T {
  const id = applicationText(value, field)
  if (id.length > 96 || !APPLICATION_ID.test(id)) {
    throw new Error(`pair-skill-center: application ${field} must be a lowercase hyphenated key of at most 96 characters`)
  }
  return id as T
}

function applicationMetadata(metadata: PairApplicationMetadata): PairApplicationMetadata {
  const name = metadata.name
  const description = metadata.description
  if ((metadata.authors?.length ?? 0) > 64) throw new Error('pair-skill-center: application authors must contain at most 64 names')
  const authors = metadata.authors?.map((author, index) => applicationText(author, `authors[${index}]`))
  const version = applicationText(metadata.version, 'version')
  if (!APPLICATION_VERSION.test(version)) throw new Error('pair-skill-center: application version must be a semantic version')
  return {
    id: applicationIdentity(metadata.id, 'id'),
    name: { en: applicationText(name.en, 'name.en'), zh: applicationText(name.zh, 'name.zh') },
    description: { en: applicationText(description.en, 'description.en'), zh: applicationText(description.zh, 'description.zh') },
    domain: metadata.domain,
    stage: metadata.stage,
    version,
    owner: applicationText(metadata.owner, 'owner'),
    integrationAuthor: applicationText(metadata.integrationAuthor, 'integrationAuthor'),
    ...(authors === undefined ? {} : { authors }),
    panelId: applicationIdentity(metadata.panelId, 'panelId'),
  }
}

interface RegisteredApplication {
  id: PairApplicationId
  metadata: PairApplicationMetadata
  readStatus: () => PairApplicationStatus
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Approved content selection and real installation readiness for one PAIR Host. */
    pairSkillCenter: PairSkillCenter
  }
}

type ResolvedConfig = Required<Omit<Config, 'initializeEmptyCatalogAt'>> & { initializeEmptyCatalog: boolean }

function resolveConfig(config: Config): ResolvedConfig {
  return {
    ...config,
    initializeEmptyCatalog: config.initializeEmptyCatalogAt !== undefined
      && resolve(config.contentRoot) === resolve(config.initializeEmptyCatalogAt),
    pythonCommand: config.pythonCommand ?? (process.platform === 'win32' ? 'python' : 'python3'),
    runtimeProbeTimeoutMs: config.runtimeProbeTimeoutMs ?? 5000,
    maxCatalogBytes: config.maxCatalogBytes ?? 1_048_576,
    maxRequestBytes: config.maxRequestBytes ?? 65_536,
    maxResultBytes: config.maxResultBytes ?? 16_777_216,
    maxSkillBytes: config.maxSkillBytes ?? 16_777_216,
    maxSkillFiles: config.maxSkillFiles ?? 2048,
    refreshIntervalMs: config.refreshIntervalMs ?? 2000,
    mcpToolCallTimeoutMs: config.mcpToolCallTimeoutMs ?? 60_000,
    adoptExistingSkills: config.adoptExistingSkills ?? false,
  }
}

function addSkillRequestKey(action: { id: ContentItemId; author: string; source: AddSkillSource }): string {
  const source = action.source
  const sourceIntent = source.kind === 'directory' ? { kind: source.kind, directory: source.directory }
    : source.kind === 'file' ? { kind: source.kind, content: source.content }
      : { kind: source.kind, name: source.name, skillName: source.skillName,
        description: source.description, instructions: source.instructions }
  return createHash('sha256').update(JSON.stringify({ id: action.id, author: action.author, source: sourceIntent })).digest('hex')
}

/** Local content lifecycle shared by the native browser and normal Agent capability services. */
export class PairSkillCenter extends Service {
  static inject = ['webServer', 'connection', 'skills', 'credentials', 'tools']
  static Config: z<Config> = z.object({
    contentRoot: z.string().required(), dataDir: z.string().required(), pythonCommand: z.string(),
    runtimeProbeTimeoutMs: z.natural(), maxCatalogBytes: z.natural(), maxRequestBytes: z.natural(),
    maxResultBytes: z.natural(), maxSkillBytes: z.natural(), maxSkillFiles: z.natural(), refreshIntervalMs: z.natural(),
    mcpToolCallTimeoutMs: z.natural(),
    adoptExistingSkills: z.boolean(),
    initializeEmptyCatalogAt: z.string(),
  })

  private readonly config: ResolvedConfig
  private readonly statePath: string
  private catalog: ContentCatalog | undefined
  private discovery: DiscoveryProjection | undefined
  private catalogProblem: SkillCenterProblem | undefined
  private state: InstallationState = { schemaVersion: 1, installations: [] }
  private stateProblem: SkillCenterProblem | undefined
  private readonly failures = new Map<ContentItemId, SkillCenterProblem>()
  private readonly connectorHost: McpClientHost
  private readonly connectorGenerations = new Map<ContentItemId, symbol>()
  private readonly connections = new Map<ContentItemId, McpServerInstance>()
  private readonly connectionStates = new Map<ContentItemId, McpConnectionStatus>()
  private readonly applicationRegistrations = new Map<PairApplicationId, RegisteredApplication>()
  private readonly runtimes = new Set<'node' | 'python'>(['node'])
  private documentRuntime: DocumentRuntimePaths | undefined
  private documentRuntimeEpoch = 0
  private provider: FileSystemSkillProvider | undefined
  private control: SkillProviderControl | undefined
  private queue: Promise<void> = Promise.resolve()
  private stopping = false
  private readonly lifetime = new AbortController()
  private readonly updateOwnerContext = this.ctx
  private readonly updateOwnerFiber = this.updateOwnerContext.fiber
  private updateEpoch: string | undefined
  private activeRoots = 0
  private unregisterProvider: (() => void) | undefined
  private httpDisposers: Array<() => Promise<void>> = []
  private disposed = false
  private disposedPreparedEpoch: string | undefined
  private updatePreparedDocumentEpoch: number | undefined
  private closureUnknown = false

  private checkUpdateAdmission(): void {
    if (this.stopping || this.updateEpoch !== undefined) throw new SkillCenterError('stopping')
  }

  /** Count the existing owner operation from before its first getter/await to its actual settlement. */
  private async runRoot<T>(run: () => Promise<T>): Promise<T> {
    this.checkUpdateAdmission()
    this.activeRoots++
    try { return await run() }
    finally { this.activeRoots-- }
  }

  /** The update coordinator only prepares this mounted owner; it never cancels MCP,
   * drains via disposal, or authorizes a retained/unknown native connection. */
  fenceForUpdate() {
    this.checkUpdateAdmission()
    const epoch = randomUUID(), fiber = this.updateOwnerFiber, uid = fiber.uid
    const documentEpoch = this.documentRuntimeEpoch
    this.updateEpoch = epoch
    this.updatePreparedDocumentEpoch = undefined
    const valid = () => this.updateEpoch === epoch && !this.stopping
      && uid !== null && fiber.uid === uid && fiber.state === FiberState.ACTIVE && (() => {
        const mounted = this.updateOwnerContext.get('pairSkillCenter')
        return mounted !== undefined && (Reflect.get(mounted, symbols.original) ?? mounted) === (Reflect.get(this, symbols.original) ?? this)
      })()
    const quiet = () => valid() && this.activeRoots === 0 && this.connections.size === 0
      && !this.closureUnknown && this.stateProblem !== 'shutdown-unconfirmed' && documentEpoch === this.documentRuntimeEpoch
    const digest = (phase: 'drained' | 'disposed') => createHash('sha256').update(JSON.stringify({
      owner: 'pairSkillCenter', epoch, uid, phase, activeRoots: this.activeRoots,
      connectionCount: this.connections.size, documentEpoch: this.documentRuntimeEpoch,
      providerWithdrawn: this.control?.signal.aborted ?? false, httpDisposed: this.httpDisposers.length === 0,
      applicationCount: this.applicationRegistrations.size,
    })).digest('hex')
    return {
      epoch, valid, quiet,
      drain: async (signal: AbortSignal) => {
        while (!quiet()) {
          signal.throwIfAborted()
          if (!valid() || documentEpoch !== this.documentRuntimeEpoch || this.closureUnknown
            || this.stateProblem === 'shutdown-unconfirmed') throw Error('PAIR_SKILL_UPDATE_UNCONFIRMED')
          await delay(10, undefined, { signal })
        }
        signal.throwIfAborted()
        this.updatePreparedDocumentEpoch = documentEpoch
        return digest('drained')
      },
      reopen: () => {
        if (!valid()) throw Error('PAIR_SKILL_UPDATE_INVALIDATED')
        this.updateEpoch = undefined
        this.updatePreparedDocumentEpoch = undefined
      },
      confirmDisposed: async (signal: AbortSignal) => {
        signal.throwIfAborted()
        // Cordis may contain disposer exceptions. Actual successful cleanup is
        // independently recorded by the normal owner effect; inactive alone is not proof.
        if (this.updateEpoch !== epoch || !this.stopping || !this.disposed || this.disposedPreparedEpoch !== epoch || fiber.uid !== null || fiber.state === FiberState.ACTIVE
          || this.activeRoots !== 0 || this.connections.size !== 0 || this.closureUnknown
          || this.stateProblem === 'shutdown-unconfirmed' || !this.control?.signal.aborted
          || this.httpDisposers.length !== 0 || this.applicationRegistrations.size !== 0) {
          throw Error('PAIR_SKILL_UPDATE_DISPOSAL_UNCONFIRMED')
        }
        return digest('disposed')
      },
    }
  }

  /** @param ctx - Host capability services. @param config - Publication, private storage and resource limits. */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'pairSkillCenter')
    this.connectorHost = new McpClientHost(ctx.isolate('mcpClientHost'))
    this.config = resolveConfig(config)
    if (!isAbsolute(config.contentRoot) || !isAbsolute(config.dataDir)) throw new Error('pair-skill-center: contentRoot and dataDir must be absolute paths')
    if (config.initializeEmptyCatalogAt !== undefined && !isAbsolute(config.initializeEmptyCatalogAt)) {
      throw new Error('pair-skill-center: initializeEmptyCatalogAt must be an absolute path')
    }
    this.statePath = join(config.dataDir, 'state.json')
    for (const [key, value] of Object.entries(this.config)) {
      if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 1)) throw new Error(`pair-skill-center: ${key} must be a positive integer`)
    }
  }

  async [Service.init](): Promise<void> {
    // Pending initialization must also release negotiating MCP subprocesses.
    // oxlint-disable-next-line typescript/no-misused-promises -- Cordis owns observer rejection; the effect below also awaits quiescence.
    this.ctx.on('internal/plugin', (fiber) => {
      if (fiber === this.updateOwnerFiber && fiber.uid === null) {
        // The terminal event precedes effect teardown. Capture a previously
        // drained owner only if its actual reversible conditions still hold.
        if (this.updateEpoch !== undefined && this.updatePreparedDocumentEpoch === this.documentRuntimeEpoch
          && this.activeRoots === 0 && this.connections.size === 0 && !this.closureUnknown
          && this.stateProblem !== 'shutdown-unconfirmed') this.disposedPreparedEpoch = this.updateEpoch
        return this.stopConnections()
      }
    }, { global: true })
    this.ctx.effect(() => async () => {
      await this.stopConnections()
      await this.queue
      // Explicitly await the original registered route teardown and the actual
      // provider. These same Cordis effects are idempotent on normal disposal.
      for (const remove of this.httpDisposers) await remove()
      this.httpDisposers = []
      this.unregisterProvider?.()
      await this.provider?.dispose()
      this.applicationRegistrations.clear()
      this.disposed = true
    }, 'pair-skill-center: operations and capabilities')
    await mkdir(join(this.config.dataDir, 'skills'), { recursive: true, mode: 0o700 })
    this.config.dataDir = await realpath(this.config.dataDir)
    await this.loadPublication(this.config.initializeEmptyCatalog)
    try { this.state = await readState(this.statePath, this.config.maxResultBytes) }
    catch (error) { this.stateProblem = error instanceof SkillCenterError ? error.problem : 'state-invalid' }
    if (this.config.adoptExistingSkills && this.stateProblem === undefined) await this.adoptExistingSkills()
    if (this.stateProblem === undefined) {
      try { await collectRetiredSkills(this.config.dataDir, this.state.installations) }
      catch (error) {
        this.ctx.logger('pair-skill-center').warn('Retired Skill resources could not be removed; installed selections are preserved')
        void error
      }
    }
    await this.probeRuntimes()
    if (this.stopping) return
    this.unregisterProvider = this.ctx.skills.registerProvider((control) => {
      this.control = control
      const provider = this.provider = new FileSystemSkillProvider(this.ctx, control, {
        providerName: 'pair-content', includeDefaultRoots: false,
        customSkillDirs: [join(this.config.dataDir, 'skills')], watch: false,
      })
      return {
        name: provider.name,
        list: (options) => this.runRoot(async () => {
          await this.refreshDocumentRuntime(options.signal)
          const result = await provider.list(options)
          const candidates = Array.isArray(result) ? result : result.candidates
          const selected = candidates.filter(candidate => this.selectedCandidate(candidate))
          return Array.isArray(result) ? selected : { candidates: selected, complete: result.complete }
        }),
        get: (candidate, options) => this.runRoot(async () => {
          // Resolve the common runtime again on demand: no stale availability
          // or global interpreter substitution after unloading the component.
          await this.refreshDocumentRuntime(options.signal)
          const installation = this.selectedInstallation(candidate)
          if (installation === undefined) return undefined
          const skill = await provider.get(candidate, options)
          return skill === undefined ? undefined : withDocumentRuntime(skill, installation.item, this.documentRuntime)
        }),
      }
    })
    // Common shared runtime is an optional product service. Its arrival or
    // retirement invalidates the cached native Skill catalog; ordinary
    // Skill Center operation remains available when the component is absent.
    this.ctx.inject(['pairDocumentRuntime'], (scope) => {
      this.documentRuntimeEpoch++
      this.control?.invalidate()
      scope.effect(() => () => {
        this.documentRuntimeEpoch++
        this.documentRuntime = undefined
        this.control?.invalidate()
      }, 'pair-skill-center: shared document runtime availability')
    })
    this.httpDisposers = registerHttp(this.ctx, this, this.config)
    for (const installation of this.state.installations) await this.activateConnector(installation)
  }

  private selectedInstallation(candidate: SkillCandidate): Installation | undefined {
    const path = candidate.path
    if (this.stopping || this.stateProblem !== undefined || path === undefined) return undefined
    return this.state.installations.find(installation => installation.enabled && installation.resourceKey !== undefined
      && installation.skillName === candidate.name && this.dependenciesReady(installation.item)
      && path.startsWith(`${skillDirectory(this.config.dataDir, installation)}${sep}`))
  }

  private selectedCandidate(candidate: SkillCandidate): boolean {
    return this.selectedInstallation(candidate) !== undefined
  }

  private dependenciesReady(item: ContentItem | undefined): boolean {
    const dependency = documentSkillDependency(item)
    return item !== undefined && (item.requires ?? []).every(runtime => runtime === 'python' && dependency !== undefined
      ? documentRuntimeAvailable(this.documentRuntime, dependency) : this.runtimes.has(runtime))
  }

  private async refreshDocumentRuntime(signal?: AbortSignal): Promise<void> {
    const epoch = this.documentRuntimeEpoch
    const next = await resolveDocumentRuntime(this.ctx, signal)
    if (this.stopping || epoch !== this.documentRuntimeEpoch) return
    const old = this.documentRuntime
    this.documentRuntime = next
    // Invalidate actual native registry readiness only when the shared
    // component availability/path/version metadata changed.
    if (JSON.stringify(old) !== JSON.stringify(next)) this.control?.invalidate()
  }

  private async adoptExistingSkills(): Promise<void> {
    const catalog = this.catalog
    if (catalog === undefined) return
    await withFileLock(this.statePath, async () => {
      try { await access(this.statePath); return }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      const installations: Installation[] = []
      for (const item of catalog.items) {
        if (this.stopping) return
        if (item.type !== 'skill') continue
        let resources: Pick<Installation, 'skillName' | 'resourceKey' | 'invocation'> = {}
        try { resources = await prepareSkill(this.ctx, item, this.config.contentRoot, this.config.dataDir, this.config) }
        catch (error) { this.failures.set(item.id, error instanceof SkillCenterError ? error.problem : 'resource-invalid') }
        installations.push({ id: item.id, item, version: item.version, enabled: true, installedAt: new Date().toISOString(), ...resources })
      }
      const state: InstallationState = { schemaVersion: 1, installations }
      await saveState(this.statePath, state, this.config.maxResultBytes)
      this.state = state
    })
  }

  private async loadPublication(initialize: boolean): Promise<void> {
    try {
      const used = await wasCatalogRootUsed(this.config.dataDir, this.config.contentRoot)
      if (initialize && !used) await initializeEmptyCatalog(this.config.contentRoot)
      const source = await readCatalogSource(this.config.contentRoot, this.config.maxCatalogBytes)
      await markCatalogRootUsed(this.config.dataDir, this.config.contentRoot)
      this.catalog = source.catalog
      this.discovery = source.discovery
      this.catalogProblem = undefined
    } catch (error) {
      this.catalogProblem = error instanceof SkillCenterError ? error.problem : 'catalog-invalid'
    }
  }

  private async probeRuntimes(): Promise<void> {
    await this.refreshDocumentRuntime(this.lifetime.signal)
    this.runtimes.delete('python')
    // The four official Office/PDF Skills never probe PATH. Preserve the
    // existing explicitly configured environment probe for unrelated users'
    // Python-dependent non-document entries only.
    const items = [...(this.catalog?.items ?? []), ...this.state.installations.map(entry => entry.item)]
    if (!items.some(item => item?.requires?.includes('python') && documentSkillDependency(item) === undefined)) return
    try {
      const result = await execa(this.config.pythonCommand, ['--version'], { timeout: this.config.runtimeProbeTimeoutMs, cancelSignal: this.lifetime.signal, env: scrubbedParentEnv(), extendEnv: false, reject: false })
      if (result.exitCode === 0) this.runtimes.add('python')
    } catch (error) {
      // An unavailable runtime is a visible dependency state, not a failed catalog read.
      void error
    }
  }

  private async stopConnections(): Promise<void> {
    this.stopping = true
    this.lifetime.abort()
    await Promise.allSettled([...this.connections.keys()].map(id => this.stopConnector(id)))
  }

  private isStopping(): boolean {
    return this.stopping
  }

  private async activateConnector(installation: Installation, replace = false): Promise<void> {
    if (this.stopping || this.stateProblem !== undefined || !installation.enabled || installation.item?.type !== 'mcp' || installation.connector === undefined) return
    if (!replace && this.connections.has(installation.id)) return
    const generation = Symbol()
    this.connectorGenerations.set(installation.id, generation)
    const ownsGeneration = (): boolean => this.connectorGenerations.get(installation.id) === generation
    const previous = this.connections.get(installation.id)
    if (previous !== undefined) await this.stopConnector(installation.id, generation)
    if (!ownsGeneration() || this.isStopping()) return
    this.failures.delete(installation.id)
    this.connectionStates.delete(installation.id)
    let instance: McpServerInstance | undefined
    try {
      const input = await connectorSpec(
        this.ctx, installation.id, installation.connector, this.config.mcpToolCallTimeoutMs, installation.credentialRef,
      )
      if (this.isStopping() || !ownsGeneration()) return
      const config = this.connectorHost.validate(input, ['pairSkillCenter', installation.id, 'connector'])
      instance = this.connectorHost.mount(config)
      this.connections.set(installation.id, instance) // available before negotiation, so a pending start can be cancelled
      this.connectionStates.set(installation.id, { state: 'connecting', attempt: 0 })
      const status = await instance.ready
      if (this.isStopping() || !ownsGeneration() || this.connections.get(installation.id) !== instance) return
      const update = (next: McpConnectionStatus): void => {
        if (!ownsGeneration() || this.connections.get(installation.id) !== instance) return // an old generation cannot replace its successor
        this.connectionStates.set(installation.id, next)
        if ((next.state === 'failed' && next.reason === 'unclosed-generation')
          || (next.state === 'closed' && (!next.result.closeConfirmed || next.result.cleanupError !== undefined))) {
          this.failures.set(installation.id, 'shutdown-unconfirmed')
          this.stateProblem = 'shutdown-unconfirmed'
        }
      }
      // The native DSH 0.4 status cell is owned by this instance. It detaches
      // observers on final disposal; current() includes the initial tool list.
      status.onChange(update)
      update(status.current())
    } catch (error) {
      if (!ownsGeneration()) return // failed preparation / negotiation from a superseded configuration
      if (instance !== undefined) {
        if (this.connections.get(installation.id) !== instance) return
        try { await this.stopConnector(installation.id, generation) } catch { return } // retain the unconfirmed-closure condition
      }
      if (!this.isStopping() && ownsGeneration()) {
        this.failures.set(installation.id, error instanceof SkillCenterError ? error.problem : 'connection-failed')
        this.ctx.logger('pair-skill-center').warn(`Connector ${installation.id} could not activate`)
      }
    }
  }

  private async stopConnector(id: ContentItemId, expected?: symbol): Promise<void> {
    if (expected !== undefined && this.connectorGenerations.get(id) !== expected) return
    const generation = expected ?? Symbol()
    this.connectorGenerations.set(id, generation)
    const instance = this.connections.get(id)
    if (instance !== undefined) {
      try {
        const closure = await instance.dispose()
        if (closure === undefined) this.closureUnknown = true
        if (closure !== undefined && (!closure.closeConfirmed || closure.cleanupError !== undefined)) throw Error('Instance cleanup incomplete')
      } catch {
        this.failures.set(id, 'shutdown-unconfirmed')
        this.stateProblem = 'shutdown-unconfirmed'
        throw new SkillCenterError('shutdown-unconfirmed')
      }
    }
    if (this.connectorGenerations.get(id) === generation && this.connections.get(id) === instance) {
      if (expected === undefined) this.connectorGenerations.delete(id)
      this.connections.delete(id)
      this.connectionStates.delete(id)
      this.failures.delete(id)
    }
  }

  /** Register one enabled application's discovery metadata and live workbench availability.
   * @param metadata - Display metadata; the service brands the id and rejects another registration with the same id.
   * @param readStatus - Synchronous workbench availability reader; a thrown reader reports unavailable.
   * @returns A disposer that removes exactly this registration and never a later replacement.
   */
  registerApplication(metadata: PairApplicationMetadata, readStatus: () => PairApplicationStatus): () => void {
    this.checkUpdateAdmission()
    this.activeRoots++
    try {
      const normalized = applicationMetadata(metadata)
      const id = normalized.id as PairApplicationId
      if (this.applicationRegistrations.has(id)) throw new Error(`pair-skill-center: application "${id}" is already registered`)
      const registration: RegisteredApplication = { id, metadata: normalized, readStatus }
      this.applicationRegistrations.set(id, registration)
      let disposed = false
      return () => {
        if (disposed) return
        disposed = true
        if (this.applicationRegistrations.get(id) === registration) this.applicationRegistrations.delete(id)
      }
    } finally { this.activeRoots-- }
  }

  /** Read registered application metadata with current workbench availability.
   * @returns Secret-free bounded discovery state; status-reader errors never become ready.
   */
  applications(): PairApplicationList {
    this.checkUpdateAdmission()
    this.activeRoots++
    try { return { applications: [...this.applicationRegistrations.values()].map(application => this.applicationView(application)) } }
    finally { this.activeRoots-- }
  }

  private applicationView(application: RegisteredApplication): PairApplicationView {
    let status: PairApplicationStatus
    try {
      status = application.readStatus()
    } catch (error) {
      this.ctx.logger('pair-skill-center').warn(`Application ${application.id} status reader failed; reporting unavailable`, error instanceof Error ? { name: error.name } : { name: 'unknown' })
      status = 'unavailable'
    }
    const { id: _id, ...metadata } = application.metadata
    return {
      ...structuredClone(metadata),
      id: application.id,
      status,
    }
  }

  /** Return publisher content joined with committed selections and actual capability readiness.
   * @returns Secret-free state; unreadable content or state remains a visible problem.
   */
  snapshot(): Promise<SkillCenterSnapshot> { return this.runRoot(() => this.snapshotAccepted()) }

  private async snapshotAccepted(): Promise<SkillCenterSnapshot> {
    await this.refreshDocumentRuntime(this.lifetime.signal)
    const observation = await this.provider?.list({})
    if (observation && !Array.isArray(observation) && !observation.complete) {
      const fs = this.ctx.get('fs')
      if (fs !== undefined) {
        try { await fs.listDir(await fs.resolve(join(this.config.dataDir, 'skills'))) }
        catch (error) { throw new SkillCenterError('operation-failed', error) }
      }
    }
    const candidates = observation === undefined ? [] : Array.isArray(observation) ? observation : observation.candidates
    const items = new Map(this.catalog?.items.map(item => [item.id, item]))
    for (const installation of this.state.installations) {
      if (!items.has(installation.id) && installation.item !== undefined) items.set(installation.id, installation.item)
    }
    const views: ContentItemView[] = []
    for (const item of items.values()) {
      const installation = this.state.installations.find(entry => entry.id === item.id)
      const base = {
        ...item,
        ...(item.type === 'mcp' ? { serverName: serverName(item.id) } : {}),
        ...(installation === undefined ? {} : { installation: structuredClone(installation) }),
        toolCount: 0,
        updateAvailable: installation !== undefined && installation.version !== item.version,
      }
      const failure = this.failures.get(item.id)
      let view: ContentItemView
      if (item.type !== 'skill' && item.type !== 'mcp') view = { ...base, readiness: 'unsupported', problem: 'unsupported' }
      else if (installation === undefined) view = { ...base, readiness: 'uninstalled' }
      else if (!installation.enabled) view = { ...base, readiness: 'disabled' }
      else if (!this.dependenciesReady(installation.item)) view = { ...base, readiness: 'error', problem: 'runtime-missing' }
      else if (failure !== undefined) view = { ...base, readiness: 'error', problem: failure }
      else if (item.type === 'skill') {
        try {
          if (installation.resourceKey === undefined || installation.skillName === undefined) throw new SkillCenterError('resource-invalid')
          await access(join(skillDirectory(this.config.dataDir, installation), 'SKILL.md'))
          if (!candidates.some(candidate => this.selectedCandidate(candidate) && candidate.name === installation.skillName)) {
            throw new SkillCenterError('resource-invalid')
          }
          view = { ...base, readiness: 'ready' }
        } catch (error) { view = { ...base, readiness: 'error', problem: error instanceof SkillCenterError ? error.problem : 'resource-missing' } }
      } else if (installation.connector === undefined) view = { ...base, readiness: 'setup-required', problem: 'setup-required' }
      else {
        const state = this.connectionStates.get(item.id)
        if (state?.state === 'connected') view = { ...base, readiness: 'ready', toolCount: state.toolCount }
        else if (state?.state === 'connecting' || state?.state === 'reconnecting') view = { ...base, readiness: 'connecting' }
        else if (state?.state === 'waiting-credentials' || state?.state === 'waiting-authorization') view = { ...base, readiness: 'setup-required', problem: 'setup-required' }
        else view = { ...base, readiness: 'error', problem: 'connection-lost' }
      }
      if (view.installation?.connector?.transport === 'streamable-http') {
        view.installation.connector.credentialConfigured = installation?.credentialRef !== undefined
          && (await this.ctx.credentials.describe(installation.credentialRef)).configured
      }
      views.push(view)
    }
    const problem = this.stateProblem ?? this.catalogProblem
    return {
      catalogVersion: this.catalog?.version ?? null,
      items: views,
      ...(this.discovery === undefined ? {} : { discovery: structuredClone(this.discovery) }),
      ...(problem === undefined ? {} : { problem }),
      refreshIntervalMs: this.config.refreshIntervalMs,
    }
  }

  private async publishedSkillNames(): Promise<Set<string>> {
    if (this.catalogProblem !== undefined) throw new SkillCenterError(this.catalogProblem)
    if (this.catalog === undefined) throw new SkillCenterError('catalog-unavailable')
    const names = new Set<string>()
    for (const item of this.catalog.items) {
      names.add(item.name.toLocaleLowerCase())
      if (item.type !== 'skill' || item.install.kind !== 'file') continue
      const directory = await contentDirectory(this.config.contentRoot, item.install.path)
      names.add((await readPublishedSkillName(this.ctx, directory)).toLocaleLowerCase())
    }
    for (const item of this.discovery?.items ?? []) names.add(item.name.toLocaleLowerCase())
    for (const useCase of this.discovery?.useCases ?? []) {
      for (const entry of useCase.entries) {
        if (entry.form === 'skill' && entry.targetName !== undefined) names.add(entry.targetName.toLocaleLowerCase())
      }
    }
    return names
  }

  /** Serialize an accepted browser operation and return its committed installation result.
   * @param action - Validated action from the authenticated operator.
   * @returns New snapshot; configured connectors may remain visibly unavailable after a failed handshake.
   * @throws SkillCenterError before success when an installation or selection cannot commit.
   */
  action(action: SkillCenterAction): Promise<SkillCenterSnapshot> {
    return this.runRoot(() => this.actionAccepted(action))
  }

  /** The registered HTTP root acquires admission before reading its streaming request body.
   * Parsing and the queued action are one accepted operation, not separate new roots. */
  httpAction(read: () => Promise<SkillCenterAction>): Promise<SkillCenterSnapshot> {
    return this.runRoot(async () => this.actionAccepted(await read()))
  }

  private actionAccepted(action: SkillCenterAction): Promise<SkillCenterSnapshot> {
    const result = this.queue.then(async () => {
      if (this.stopping) throw new SkillCenterError('stopping')
      if (this.stateProblem !== undefined) throw new SkillCenterError(this.stateProblem)
      if (action.action === 'refresh') {
        await this.loadPublication(this.config.initializeEmptyCatalog)
        await this.probeRuntimes()
        for (const installation of this.state.installations) if (this.connectionStates.get(installation.id)?.state !== 'connected') await this.activateConnector(installation, true)
        this.control?.invalidate()
        return this.snapshotAccepted()
      }
      await withFileLock(this.statePath, async () => {
        const previous = await readState(this.statePath, this.config.maxResultBytes)
        const next = structuredClone(previous)
        const index = next.installations.findIndex(entry => entry.id === action.id)
        const current = next.installations[index]
        if (action.action === 'add-skill' && current !== undefined) {
          const requestKey = addSkillRequestKey(action)
          if (current.item?.local === true && current.localRequestKey === requestKey) {
            this.state = previous
            return
          }
          throw new SkillCenterError('skill-conflict')
        }
        if (action.action === 'configure') {
          if (current?.item?.type !== 'mcp') throw new SkillCenterError('not-found')
          // Reject an invalid replacement without interrupting a working
          // connection. This validates shape and paths only, never connects
          // or reads a secret, and does not grant a new directory.
          const input = await connectorSpec(this.ctx, action.id, action.connector, this.config.mcpToolCallTimeoutMs)
          this.connectorHost.validate(input, ['pairSkillCenter', action.id, 'connector'])
        }
        if (action.action === 'uninstall' || action.action === 'configure' || (action.action === 'enable' && !action.enabled)) {
          await this.stopConnector(action.id)
        }
        let createdCredential: CredentialRef | undefined
        let rollbackAdd: (() => Promise<void>) | undefined
        let committed = false
        try {
          switch (action.action) {
            case 'create-connector': {
              const item: ContentItem = { id: action.id, name: action.name, description: action.description,
                owner: action.owner, integrationAuthor: action.author, type: 'mcp', domain: 'GEN', stage: 'general',
                version: '0.0.0-local', install: { kind: 'file', path: 'local-connector' } }
              if (this.catalog?.items.some(entry => entry.id === action.id)
                || current !== undefined && (current.item?.type !== 'mcp' || current.version !== item.version
                  || current.item.name !== item.name || current.item.description !== item.description
                  || current.item.owner !== item.owner || current.item.integrationAuthor !== action.author)) {
                throw new SkillCenterError('operation-failed')
              }
              if (current === undefined) next.installations.push({ id: action.id, item, version: item.version,
                enabled: true, installedAt: new Date().toISOString() })
              break
            }
            case 'add-skill': {
              if (this.catalogProblem !== undefined) throw new SkillCenterError(this.catalogProblem)
              if (this.catalog === undefined) throw new SkillCenterError('catalog-unavailable')
              if (this.catalog.items.some(entry => entry.id === action.id)
                || this.discovery?.items.some(entry => entry.id === action.id)) {
                throw new SkillCenterError('skill-conflict')
              }
              const source = action.source
              const staged = source.kind === 'directory'
                ? await stageSkillDirectory(this.ctx, await localSkillDirectory(source.directory, this.config.dataDir),
                  action.id, this.config.dataDir, this.config)
                : await stageSkillContent(
                  this.ctx,
                  source.kind === 'file' ? source.content
                    : localSkillMarkdown(source.skillName, source.description, source.instructions),
                  action.id,
                  this.config.dataDir,
                  this.config,
                )
              try {
                if (source.kind === 'create' && staged.skillName !== source.skillName) {
                  throw new SkillCenterError('resource-invalid')
                }
                const displayName = source.kind === 'create' ? source.name : staged.skillName
                const publishedNames = await this.publishedSkillNames()
                if (publishedNames.has(displayName.toLocaleLowerCase())
                  || publishedNames.has(staged.skillName.toLocaleLowerCase())
                  || next.installations.some(entry => entry.skillName === staged.skillName
                    || entry.item?.name.toLocaleLowerCase() === displayName.toLocaleLowerCase())) {
                  throw new SkillCenterError('skill-conflict')
                }
                const item: ContentItem = {
                  id: action.id, name: displayName, type: 'skill', domain: 'GEN', stage: 'general',
                  version: '0.0.0-local', owner: action.author, integrationAuthor: action.author,
                  description: staged.description, install: { kind: 'file', path: 'local-skill' }, local: true,
                }
                const published = await publishStagedSkill(staged, action.id, this.config.dataDir, this.config)
                rollbackAdd = async () => {
                  if (!published.created) return
                  await rm(published.target, { recursive: true, force: true })
                }
                next.installations.push({
                  id: action.id, item, version: item.version, enabled: true, installedAt: new Date().toISOString(),
                  skillName: staged.skillName, resourceKey: staged.resourceKey, invocation: staged.invocation,
                  localRequestKey: addSkillRequestKey(action),
                })
                await rm(staged.staging, { recursive: true, force: true })
              } catch (error) {
                try { await rm(staged.staging, { recursive: true, force: true }) }
                catch (cleanup) {
                  this.ctx.logger('pair-skill-center').warn('A failed local Skill staging directory could not be removed')
                  void cleanup
                }
                throw error
              }
              break
            }
            case 'install': {
              if (this.catalogProblem !== undefined) throw new SkillCenterError(this.catalogProblem)
              const item = this.catalog?.items.find(entry => entry.id === action.id)
              if (item === undefined) throw new SkillCenterError('not-found')
              if (item.type !== 'skill' && item.type !== 'mcp') throw new SkillCenterError('unsupported')
              const skill: Pick<Installation, 'skillName' | 'resourceKey' | 'invocation'> = item.type === 'skill' ? await prepareSkill(this.ctx, item, this.config.contentRoot, this.config.dataDir, this.config) : {}
              const installation: Installation = {
                id: item.id,
                item: structuredClone(item),
                version: item.version,
                installedAt: new Date().toISOString(),
                enabled: current?.enabled ?? true,
                ...skill,
                ...(current?.connector !== undefined ? { connector: current.connector } : item.type === 'mcp' && item.install.kind === 'http' ? { connector: { transport: 'streamable-http', url: item.install.path, headerName: 'Authorization' } } : {}),
                ...(current?.credentialRef === undefined ? {} : { credentialRef: current.credentialRef }),
              }
              if (skill.skillName !== undefined
                && next.installations.some(entry => entry.id !== item.id && entry.skillName === skill.skillName)) {
                throw new SkillCenterError('skill-conflict')
              }
              if (index === -1) next.installations.push(installation)
              else next.installations[index] = installation
              break
            }
            case 'uninstall':
              if (index !== -1) next.installations.splice(index, 1)
              break
            case 'enable':
              if (current === undefined) throw new SkillCenterError('not-found')
              current.enabled = action.enabled
              break
            case 'configure': {
              if (current?.item?.type !== 'mcp') throw new SkillCenterError('not-found')
              if (!sameCredentialTarget(current.connector, action.connector)) delete current.credentialRef
              if (action.connector.transport === 'streamable-http' && action.secret !== undefined && action.secret !== '') {
                createdCredential = credentialRef(action.id, randomUUID())
                await this.ctx.credentials.set(createdCredential, action.secret)
                current.credentialRef = createdCredential
              }
              current.connector = structuredClone(action.connector)
              break
            }
            /* v8 ignore next -- validated actions are the closed operation union. */
            default: assertNever(action)
          }
          await saveState(this.statePath, next, this.config.maxResultBytes)
          committed = true
          this.state = next
          this.control?.invalidate()
        } catch (error) {
          if (rollbackAdd !== undefined && !committed) {
            try { await rollbackAdd() }
            catch (cleanupError) {
              this.ctx.logger('pair-skill-center').warn('A failed local Skill generation could not be removed')
              void cleanupError
            }
          }
          if (createdCredential !== undefined && !committed) {
            try { await this.ctx.credentials.unset(createdCredential) }
            catch (cleanupError) {
              this.ctx.logger('pair-skill-center').warn('An unused connector credential could not be removed')
              void cleanupError
            }
          }
          throw error
        }
      })
      const installed = this.state.installations.find(entry => entry.id === action.id)
      if (installed === undefined || !installed.enabled) await this.stopConnector(action.id)
      else await this.activateConnector(installed, action.action === 'configure' || action.action === 'enable')
      if (this.isStopping()) throw new SkillCenterError('stopping')
      return this.snapshotAccepted()
    })
    this.queue = result.then(() => {}, (error: unknown) => { void error })
    return result
  }
}

export default PairSkillCenter

export { prepareRelease, fingerprintEntry, parsePublication, PublicationError } from './catalog.ts'
