/** Local contribution drafts; formal intake, publication and installation stay with their owners. @module */
import { z } from 'zod'
import { notifySubscribers } from '@deepseek-ai/dsh-client-store'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { resolveIntegrationAuthor } from '../../attribution.ts'
import { legacyItemId, legacyText, legacyVersion } from '../../catalog-schema.ts'
import type { ContentItemView } from '../../types.ts'

/** Version-one local record field bound, shared with native form controls. */
export const contributionTextLimit = 4096
const text = z.string().max(contributionTextLimit)
const originSchema = z.object({
  name: legacyText, id: legacyItemId, version: legacyVersion, owner: legacyText,
}).strict().nullable()
const fieldsSchema = z.object({ name: text, summary: text, scope: text, inputs: text, outputs: text, kind: z.enum(['skill', 'mcp', 'plugin', 'web', 'script', 'agent']), version: text, materials: text, dependencies: text, brandOwner: text, authors: text, integrators: text, maintainers: text, upstream: text, license: text }).strict()
const draftSchema = fieldsSchema.extend({ origin: originSchema })
/** Editable declaration field; no publication or installation command is represented here. */
export type ContributionField = keyof z.infer<typeof fieldsSchema>
/** Declaration fields and an exact originating publication reference. */
export type ContributionDraft = z.infer<typeof draftSchema>
const recordSchema = z.object({
  schemaVersion: z.literal(1), draft: draftSchema,
  step: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  checks: z.tuple([z.boolean(), z.boolean(), z.boolean()]), revision: z.number().int().nonnegative(),
}).strict()
/** Observable local workflow, independent of Host installation and readiness. */
export interface ContributionState {
  draft: ContributionDraft | null
  step: 0 | 1 | 2 | 3
  checks: [boolean, boolean, boolean]
  revision: number
  view: 'closed' | 'form' | 'details' | 'submission-preview' | 'returned-preview'
  replacement: ContributionDraft | null
  storage: 'saved' | 'failed' | 'unreadable'
  issues: ContributionField[]
  selfCheckMissing: boolean
}
/** Only the local record operations used by this owner; no credentials or files are accessed. */
export type ContributionStorage = Pick<Storage, 'getItem' | 'setItem'>
/** Stable versioned browser key, separate from Session drafts and installation data. */
export const contributionStorageKey = 'pair.contribution-draft.v1'
/** The four native form steps; the final step owns self-checks instead of editable fields. */
export const contributionSteps = [['name', 'summary', 'scope', 'inputs', 'outputs'], ['kind', 'version', 'materials', 'dependencies'], ['brandOwner', 'authors', 'integrators', 'maintainers', 'upstream', 'license'], []] as const satisfies readonly (readonly ContributionField[])[]
const required: readonly ContributionField[] = [...contributionSteps[0], 'kind', 'version', 'materials']

function createDraft(item?: ContentItemView): ContributionDraft {
  return { name: item?.name ?? '', summary: item?.description ?? '', scope: '', inputs: '', outputs: '', kind: item?.type ?? 'skill', version: '', materials: '', dependencies: item?.requires?.join('\n') ?? '', brandOwner: '', authors: '', integrators: resolveIntegrationAuthor(item?.integrationAuthor), maintainers: '', upstream: '', license: '', origin: item ? { name: item.name, id: item.id, version: item.version, owner: item.owner } : null }
}

/** Plain callbacks passed to contribution components; observation stays with the slot framework. */
export type ContributionActions = Pick<ContributionController,
  'begin' | 'replace' | 'cancelReplacement' | 'resume' | 'close' | 'edit' | 'check' | 'visit'
  | 'next' | 'preview' | 'previewSubmission' | 'previewReturn' | 'revise' | 'retrySave'>

/** Framework injection face for one plugin-owned contribution workflow. */
export interface ContributionFace {
  hooks: { contribution: HostObservable<ContributionState> }
  contribution: ContributionActions
}

/** One plugin-owned observable preserves form content across native detail mounts.
 * Browser failures retain the in-memory draft; unreadable records are replaced only after an explicit action.
 */
export class ContributionController implements HostObservable<ContributionState> {
  private state: ContributionState = { draft: null, step: 0, checks: [false, false, false], revision: 0, view: 'closed', replacement: null, storage: 'saved', issues: [], selfCheckMissing: false }
  private readonly listeners = new Set<() => void>()

  /** Restore a validated local record without changing an unreadable stored value.
   * @param storage - Resolves the browser record owner; access may fail in restricted browsing contexts.
   */
  constructor(private readonly storage: () => ContributionStorage) {
    try {
      const raw = storage().getItem(contributionStorageKey)
      if (raw !== null) {
        const saved = recordSchema.parse(JSON.parse(raw))
        this.state = { ...this.state,
          draft: { ...saved.draft, integrators: resolveIntegrationAuthor(saved.draft.integrators) },
          step: saved.step, checks: saved.checks, revision: saved.revision }
      }
    } catch (_error) { // A blocked or invalid local record remains untouched until the contributor chooses a replacement.
      this.state.storage = 'unreadable'
    }
  }

  /** Provide observable state and plain actions to the native slot framework.
   * @returns One hook source and action callbacks, without exposing controller ownership to components.
   */
  face(): ContributionFace {
    return { hooks: { contribution: this }, contribution: {
      begin: this.begin, replace: this.replace, cancelReplacement: this.cancelReplacement, resume: this.resume,
      close: this.close, edit: this.edit, check: this.check, visit: this.visit, next: this.next,
      preview: this.preview, previewSubmission: this.previewSubmission, previewReturn: this.previewReturn,
      revise: this.revise, retrySave: this.retrySave,
    } }
  }

  /** Read the stable observable state.
   * @returns The local draft and its actual save outcome.
   */
  getSnapshot = (): ContributionState => this.state

  /** Observe local state changes.
   * @param listener - Native renderer invalidation callback.
   * @returns Disposer for this subscription.
   */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(patch: Partial<ContributionState>, save = false): void {
    this.state = { ...this.state, ...patch }
    if (save && this.state.draft !== null) {
      try {
        this.storage().setItem(contributionStorageKey, JSON.stringify({
          schemaVersion: 1, draft: this.state.draft, step: this.state.step, checks: this.state.checks, revision: this.state.revision,
        }))
        this.state.storage = 'saved'
      } catch (_error) { // Keep the current form in this controller and expose the failed durable write.
        this.state.storage = 'failed'
      }
    }
    notifySubscribers(this.listeners, '[pair-contribution]')
  }

  /** Request a new or update draft; an existing or unreadable record requires explicit replacement.
   * @param item - Actual selected publication for an update; omitted for a new contribution.
   */
  begin = (item?: ContentItemView): void => {
    const draft = createDraft(item)
    if (this.state.draft !== null || this.state.storage === 'unreadable') this.publish({ replacement: draft })
    else this.start(draft)
  }

  private start(draft: ContributionDraft): void {
    this.publish({ draft, step: 0, checks: [false, false, false], revision: 0, view: 'form', replacement: null, issues: [], selfCheckMissing: false }, true)
  }

  /** Accept only the replacement already displayed to the user. */
  replace = (): void => { if (this.state.replacement !== null) this.start(this.state.replacement) }
  /** Cancel replacement without modifying the current local draft. */
  cancelReplacement = (): void => { this.publish({ replacement: null }) }
  /** Reopen the retained draft; an unreadable record is never interpreted as a valid contribution. */
  resume = (): void => { if (this.state.draft !== null) this.publish({ view: 'form', replacement: null }) }
  /** Close this content surface without submitting or discarding its draft. */
  close = (): void => { this.publish({ view: 'closed', replacement: null }) }

  /** Update one declaration and invalidate earlier self-checks.
   * @param field - Field owned by the current form.
   * @param value - Contributor text; the control applies the same schema text bound.
   */
  edit = (field: ContributionField, value: string): void => {
    if (this.state.draft === null) return
    const result = draftSchema.safeParse({ ...this.state.draft, [field]: value })
    if (!result.success) { this.publish({ issues: [field] }); return }
    this.publish({
      draft: result.data, revision: this.state.revision + 1, checks: [false, false, false], issues: [], selfCheckMissing: false,
    }, true)
  }

  /** Set one of the three declared self-checks.
   * @param index - Fixed self-check position.
   * @param checked - Current user confirmation.
   */
  check = (index: 0 | 1 | 2, checked: boolean): void => {
    const checks: ContributionState['checks'] = [...this.state.checks]
    checks[index] = checked
    this.publish({ checks, selfCheckMissing: false }, true)
  }

  /** Visit a form step without replacing its values.
   * @param step - The requested step in the four-step flow.
   */
  visit = (step: 0 | 1 | 2 | 3): void => { this.publish({ step, view: 'form', issues: [], selfCheckMissing: false }, true) }

  /** Advance only when the current step's required fields are present. */
  next = (): void => {
    const draft = this.state.draft
    const step = this.state.step
    if (draft === null || step === 3) return
    const issues = contributionSteps[step].filter(field => required.includes(field) && !draft[field].trim())
    if (issues.length) this.publish({ issues })
    else this.visit(step === 0 ? 1 : step === 1 ? 2 : 3)
  }

  /** Preview the declared details without creating a submission. */
  preview = (): void => { if (this.state.draft !== null) this.publish({ view: 'details' }) }

  /** Preview a potential intake receipt only after complete content and self-check; no request is sent. */
  previewSubmission = (): void => {
    const draft = this.state.draft
    if (draft === null) return
    const issues = required.filter(field => !draft[field].trim())
    if (issues.length || !this.state.checks.every(Boolean)) this.publish({ issues, selfCheckMissing: !this.state.checks.every(Boolean) })
    else this.publish({ view: 'submission-preview' })
  }

  /** Inspect the explicitly labeled returned-draft design state without changing a real review record. */
  previewReturn = (): void => { if (this.state.draft !== null) this.publish({ view: 'returned-preview' }) }
  /** Return the same draft to revision with all self-checks cleared. */
  revise = (): void => {
    if (this.state.draft !== null) this.publish({ view: 'form', step: 0, checks: [false, false, false] }, true)
  }
  /** Retry the local save; it never invokes the formal intake or installation services. */
  retrySave = (): void => { this.publish({}, true) }
}
