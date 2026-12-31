/**
 * Edits one provider through field-level settings mutations so unshown configuration survives. Keep keys
 * write-only and leave a new pi-ai profile without a key reference when the user supplies no key. Reveal
 * and focus the first invalid field before any write.
 * @see [Editing a provider](../../README.md#editing-a-provider)
 */

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import type { CredentialInfo, LlmNativeAuth, SettingsNamespaceView, SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  DeepSeekModelsEditor, modelDrafts, validateDeepSeekModels,
} from './DeepSeekModelsEditor.tsx'
import type { DeepSeekModelsValidationFailure } from './DeepSeekModelsEditor.tsx'
import { apiKeyFailure } from './apiKey.ts'
import { EditorFooter } from './EditorFooter.tsx'
import { FoldSection } from './FoldSection.tsx'
import { ModelListEditor } from './ModelListEditor.tsx'
import { validateReasoningEfforts } from './ModelReasoningEfforts.tsx'
import type { ReasoningEffortsFailure } from './ModelReasoningEfforts.tsx'
import { deriveKeyRef, protocolChoices, reasoningLevelChoices } from './store.ts'
import { useInvalidFocus } from './useInvalidFocus.ts'
import { protocolLabel } from './protocol-label.ts'
import { protocolNeedsKey, protocolReasoningLevels } from './protocol-rules.ts'
import type { ModelsOperations } from './operations.ts'
import type { SettingsSchemaOperations } from './schema-operations.ts'
import type { en } from './locales.ts'
import { ApiKeyInput } from './ApiKeyInput.tsx'
import {ProviderAccountControl,AzureCliAccountControl,ProviderConnectionControl,CopilotAccountPanel} from './ProviderAccountControl.tsx'
import type { PrimarySummaryKey } from './ProviderAccountControl.tsx'
import { pairAccountStatusLabel } from './PairProviderStatus.tsx'
import {AzureSetupControl} from './AzureSetupControl.tsx'
import type {SetupTicket} from './AzureSetupControl.tsx'
import { ModelsGuideLink } from './ModelsGuideLink.tsx'
import { RetryPolicyEditor, retryPolicyDefaults, retryPolicyFailure } from './RetryPolicyEditor.tsx'
import { ProviderBrandMark } from './ProviderBrandMark.tsx'
import { CopilotEnterpriseFields } from './CopilotEnterpriseFields.tsx'
import styles from './ModelsSection.module.css'

/** Per-adapter-family curated field sets (unknown namespaces get the hint alone). */
type EditorLayout = 'deepseek' | 'pi-ai' | 'unknown'

/** Why a save stopped. */
interface SaveFailure {
  /** Text shown in the card's notes. */
  message: string
  /** Whether the settings write refused the profile, which the models guide explains how to correct. */
  refused?: true
}



/** Props of {@link ProviderEditor}. */
export interface ProviderEditorProps {
  /** Provider route id. */
  provider: string
  /** Display name for the card title. */
  displayName: string
  /** Hide the title row: the add card renders its own provider select, and a provider row its own name. */
  hideTitle?: boolean
  /** One native canonical provider in the parent Settings dialog, not onboarding/add cards. */
  compactPrimary?: boolean
  /**
   * Whether the adapter reports this route as hand-declared — absent from its
   * installed catalog. Such a route carries its own wire protocol, chosen when
   * it was created and editable here for the same reason; a catalog route's
   * models each carry theirs, so a route-level protocol there could only
   * override every one of them and the card does not offer it.
   */
  declared?: boolean
  /** The owning namespace view (schema, layers, secrets). */
  namespace: SettingsNamespaceView
  /**
   * Namespace of the adapter that serves the route, when it is not `namespace`: a pi-ai provider row holds its
   * profile in a namespace of its own, beside its adapter's.
   */
  adapterNs?: string
  /** Settings-owned synchronous schema and immutable path operations. */
  schema: SettingsSchemaOperations
  /** Path from the section root to this provider's profile. */
  settingsPath: readonly string[]
  /** The Host operations this card writes and interrogates through. */
  operations: ModelsOperations
  /** Endpoint the route uses when its profile sets no `baseURL`; absent when the adapter reports none. */
  defaultBaseURL?: string
  /** Environment variables used by the provider to construct its endpoint. */
  baseURLEnv?: readonly string[]
  /** Authentication the route performs when its profile names no credential reference; absent when the adapter reports none. */
  nativeAuth?: LlmNativeAuth
  /** Redacted state of the profile's named credential reference, from the page snapshot. */
  credential?: CredentialInfo
  /** Redacted checks for the profile's named reference or the provider's native variables. */
  credentialChecks?: Readonly<Record<string, CredentialInfo>>
  /** Section copy. */
  t: (key: keyof typeof en) => string
  /** Disable writes (read-only settings provider). */
  readOnly: boolean
  /** Render only the credential field and actions, without provider settings. */
  credentialOnly?: boolean
  /** Require a newly entered credential before this editor can submit. */
  credentialRequired?: boolean
  /** Give the credential field initial focus when this editor mounts. */
  autoFocusCredential?: boolean
  /** Override the dismiss action copy. */
  cancelLabelKey?: keyof typeof en
  /** Override the idle commit action copy. */
  submitLabelKey?: keyof typeof en
  /** Override the in-flight commit action copy. */
  submitBusyLabelKey?: keyof typeof en
  /** Close the editor; `changed` reports whether an Apply committed. */
  onClose: (changed: boolean) => void
  /** Called on a credential form submission before the save starts. */
  onSubmitCredential?: () => void
  /**
   * Called once per change with whether the apply or the model list's
   * endpoint interrogation is in flight, so the owner can hold its surface
   * still.
   */
  onBusyChange?: (busy: boolean) => void
}

/** A user-section subtree as a plain draft object (absent → empty). */
function draftAt(
  schema: SettingsSchemaOperations,
  namespace: SettingsNamespaceView,
  path: readonly string[],
): Record<string, unknown> {
  const subtree = schema.getPath(namespace.user, path)
  if (typeof subtree !== 'object' || subtree === null || Array.isArray(subtree)) return {}
  return structuredClone(subtree) as Record<string, unknown>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The minimal path ops carrying `after` over `before`, both as the card sees
 * them. Only keys the card observed are named; fields absent from both sides
 * produce no op, which is why edits are path-addressed rather than a rebuilt
 * section. Objects are diffed field by field, so an omitted field keeps the
 * value an unset restores from the inherited layer instead of a whole-object
 * set discarding it.
 * @param base - path of the edited subtree inside the user section.
 * @param before - the subtree as loaded, or undefined when it is new.
 * @param after - the subtree as edited.
 * @returns ordered set/unset ops; empty when nothing changed.
 */
export function pathOps(
  base: readonly string[],
  before: unknown,
  after: Record<string, unknown>,
): SettingsPathOpView[] {
  const previous = isRecord(before) ? before : {}
  const ops: SettingsPathOpView[] = []
  for (const [key, value] of Object.entries(after)) {
    const prior = previous[key]
    if (JSON.stringify(prior) === JSON.stringify(value)) continue
    if (isRecord(value) && (prior === undefined || isRecord(prior))) ops.push(...pathOps([...base, key], prior, value))
    else ops.push({ op: 'set', path: [...base, key], value: value as JsonValue })
  }
  for (const key of Object.keys(previous)) {
    if (!(key in after)) ops.push({ op: 'unset', path: [...base, key] })
  }
  return ops
}

/** The editor layout the serving adapter's namespace selects. */
function layoutOf(ns: string): EditorLayout {
  if (ns === 'llm-deepseek') return 'deepseek'
  if (ns === 'llm-pi-ai') return 'pi-ai'
  return 'unknown'
}

/** The credential reference this profile resolves keys through. */
function refFor(
  schema: SettingsSchemaOperations,
  namespace: SettingsNamespaceView,
  path: readonly string[],
  provider: string,
): string {
  const profile = schema.getPath(namespace.value, path)
  const named = typeof profile === 'object' && profile !== null
    ? (profile as { apiKeyEnv?: unknown }).apiKeyEnv
    : undefined
  return typeof named === 'string' && named.length > 0 ? named : deriveKeyRef(provider)
}

/**
 * Render one provider's editing card.
 * @param props - the addressed profile plus wire faces and copy.
 * @returns the editor card.
 */
export function ProviderEditor(props: ProviderEditorProps): ReactNode {
  const { namespace, schema, settingsPath, operations, t } = props
  const [draft, setDraft] = useState<Record<string, unknown>>(() => {
    const loaded = draftAt(schema, namespace, settingsPath)
    const policy = loaded['retryPolicy']
    // A stored retry policy without a mode edits under the mode it inherits;
    // the draft names it so a saved policy always carries one.
    if (!isRecord(policy) || policy['mode'] !== undefined) return loaded
    const path = [...settingsPath, 'retryPolicy']
    const node = schema.nodeAtPath(schema.rehydrate(namespace.schema), path)
    /* v8 ignore next -- a stored retryPolicy implies the schema declares one */
    if (node === undefined) return loaded
    const { mode } = retryPolicyDefaults(schema, node, schema.getPath(namespace.base, path))
    return { ...loaded, retryPolicy: { ...policy, mode } }
  })
  // Undefined is untouched; strings hold new input and a reference stages removal.
  const [keyDraft, setKeyDraft] = useState<string | { readonly ref: string; readonly removed?: true }>()
  const keyText = typeof keyDraft === 'string' ? keyDraft : ''
  const keyRemoval = typeof keyDraft === 'object' ? keyDraft : undefined
  const [busy, setBusy] = useState(false)
  const [listBusy, setListBusy] = useState(false)
  const { onBusyChange, onClose } = props
  const [setupBusy,setSetupBusy]=useState(false)
  const [setupActive,setSetupActive]=useState(false)
  const [azureAuthorityEpoch,setAzureAuthorityEpoch]=useState(0)
  const [azureTestBusy,setAzureTestBusy]=useState(false)
  const [setupTicket,setSetupTicket]=useState<SetupTicket>()
  const [setupPartialHold,setSetupPartialHold]=useState(false)
  const setupRollback=useRef<{endpoint?:{had:boolean;before:unknown;after:string};models?:{had:boolean;before:unknown;added:Map<string,Record<string,unknown>>}}>({})
  const setupCommit=useRef<AbortController|undefined>(undefined)
  useEffect(()=>()=>setupCommit.current?.abort(),[])
  useEffect(() => { onBusyChange?.(busy || listBusy || setupBusy) }, [busy, listBusy, setupBusy, onBusyChange])
  const [failure, setFailure] = useState<SaveFailure | undefined>(undefined)
  const [customizedOpen, setCustomizedOpen] = useState(false)
  const compact = props.compactPrimary === true && props.credentialOnly !== true
  const pages = ['general', 'models', 'advanced'] as const
  type Page = (typeof pages)[number]
  const tabId = useId()
  const tabButtons = useRef(new Map<Page, HTMLButtonElement>())
  const [compactPage, setCompactPage] = useState<Page>('general')
  const [accountSummary, setAccountSummary] = useState<PrimarySummaryKey>('connectionUnconfirmed')
  const [responseSummary, setResponseSummary] = useState<PrimarySummaryKey>('connectionNotTested')
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  useLayoutEffect(() => { if (compact) tabButtons.current.get('general')?.focus() }, [compact])
  const pane = (page: Page, children: ReactNode): ReactNode => compact
    ? <div role="tabpanel" id={tabId + '-' + page + '-panel'} aria-labelledby={tabId + '-' + page}
        className={styles['primaryPane'] + (page === 'general' ? ' ' + styles['pairPrimaryGeneral'] : '')} hidden={page !== compactPage}>{children}</div>
    : children
  /** Refused saves so far, and whether the last one found the required key missing. */
  const [refused, setRefused] = useState({ attempt: 0, keyMissing: false })
  const card = useInvalidFocus(refused.attempt, compact)
  // A settings success advances both retry baselines immediately. Keeping the
  // derived fields in the draft prevents a pushed namespace refresh from
  // turning them into deletions when the following credential write is retried.
  const [committedOriginal, setCommittedOriginal] = useState<unknown>(
    () => schema.getPath(namespace.user, settingsPath),
  )
  const [expectedRevision, setExpectedRevision] = useState(() => namespace.revision)
  const root = useMemo(() => schema.rehydrate(namespace.schema), [namespace.schema, schema])
  const node = useMemo(() => schema.nodeAtPath(root, settingsPath), [root, schema, settingsPath])
  const fallback = schema.getPath(namespace.value, settingsPath)
  const disabled = props.readOnly || busy
  const adapterNs = props.adapterNs ?? namespace.ns
  const layout = layoutOf(adapterNs)
  const keyRef = refFor(schema, namespace, settingsPath, props.provider)
  // The same schema read the create card makes, so the choices offered here
  // and there cannot drift apart: both come from the adapter's own `Config`.
  // Only the pi-ai layout has a per-route protocol for the read to find, and
  // it rehydrates the whole section schema, so the other layouts skip it.
  const protocols = useMemo(
    () => layout === 'pi-ai' ? protocolChoices(namespace, settingsPath, schema) : [],
    [layout, namespace, settingsPath, schema],
  )

  const stringAt = (source: unknown, key: string): string | undefined => {
    const value = schema.getPath(source, [key])
    return typeof value === 'string' && value.trim().length > 0 ? value : undefined
  }
  const setField = (key: string, next: string | undefined): void => {
    // A value of nothing but whitespace is cleared, not stored: `stringAt`
    // already reports it as absent, so the field would otherwise render empty
    // while the draft still carried the spaces into `cordis.patch.yml`, where
    // both adapters would accept that non-empty string as a real value.
    const value = next === undefined || next.trim().length === 0 ? undefined : next
    setDraft(current => value === undefined
      ? schema.deletePath(current, [key])
      : schema.setPath(current, [key], value))
  }
  const clearsDerivedRef = keyRemoval !== undefined && layout === 'pi-ai'
    && props.nativeAuth !== undefined && stringAt(draft, 'apiKeyEnv') === deriveKeyRef(props.provider)

  // The model list is validated by the same per-row checker for both families,
  // so a bad row is named by its position rather than by a blanket message.
  // Every pi-ai route's rows edit reasoning levels, catalog and hand-declared
  // alike: the adapter resolves a row's `reasoningEfforts` the same way on
  // both, so the levels are read and the declarations checked for both.
  const schemaReasoningLevels = useMemo(
    () => layout === 'pi-ai' ? reasoningLevelChoices(namespace, settingsPath, schema) : [],
    [layout, namespace, settingsPath, schema],
  )
  // What the form currently shows, which is what an interrogation must ask and
  // what decides the protocol's own constraints: an edited-but-unsaved protocol.
  const probeApi = stringAt(draft, 'api') ?? stringAt(fallback, 'api')
  const reasoning = protocolReasoningLevels(probeApi, schemaReasoningLevels)
  const editsReasoning = reasoning.levels.length > 0
  const validateModels = (value: unknown): DeepSeekModelsValidationFailure | ReasoningEffortsFailure | undefined =>
    validateDeepSeekModels(value)
    ?? (editsReasoning ? validateReasoningEfforts(value, reasoning.levelsOnly ? reasoning.levels : undefined) : undefined)
  // Inherited models are checked too where the protocol narrows their levels:
  // switching an inherited route's protocol must not write a route its own models break.
  const modelFailure = validateModels(schema.getPath(draft, ['models'])
    ?? (reasoning.levelsOnly ? schema.getPath(fallback, ['models']) : undefined))
  const retryNode = useMemo(
    () => layout === 'unknown' ? undefined : schema.nodeAtPath(root, [...settingsPath, 'retryPolicy']),
    [layout, root, schema, settingsPath],
  )
  const retryDefaults = retryNode === undefined
    ? undefined
    : retryPolicyDefaults(schema, retryNode, schema.getPath(namespace.base, [...settingsPath, 'retryPolicy']))
  const retryFailure = retryNode === undefined || retryDefaults === undefined || props.credentialOnly === true
    ? undefined
    : retryPolicyFailure(schema, retryNode, schema.getPath(draft, ['retryPolicy']), retryDefaults, t)
  const keyFailure = apiKeyFailure(keyText)
  // What a probe or a write must carry: the typed key with paste whitespace
  // removed. A blank field yields an empty string, which both call sites read
  // as "no key supplied" rather than as a key — that is how a card whose
  // provider already has a stored key is edited without re-entering it.
  const keyValue = keyText.trim()
  // A route whose protocol cannot authenticate without a key needs a key reference or a typed key.
  const pairAzure = layout === 'pi-ai' && props.provider === 'azure'
  const pairAzureShared=pairAzure && compact && props.operations.azureSetup!==undefined
    && namespace.ns==='llm-pi-ai' && settingsPath.length===2 && settingsPath[0]==='providers' && settingsPath[1]==='azure'
  const setupCopy=(zh:string,en:string)=>t('title')==='模型'?zh:en
  const azureIdentityDirty=pairAzureShared&&pathOps(settingsPath,committedOriginal,draft).some(op=>op.path[settingsPath.length]==='azureSso')
  const setupOtherDirty=pairAzureShared&&pathOps(settingsPath,committedOriginal,draft)
    .some(op=>!['azureSso','baseURL','models'].includes(op.path[settingsPath.length]??''))
  const setupNeedsTicket=pairAzureShared&&setupTicket===undefined&&(setupActive||azureIdentityDirty)
  const setupCanStage=pairAzureShared&&!setupOtherDirty&&typeof expectedRevision==='number'&&!setupPartialHold
  const [savedAzureSummary,setSavedAzureSummary]=useState<PrimarySummaryKey>('connectionUnconfirmed')
  useEffect(()=>{
    if(!pairAzureShared||!props.operations.accounts)return
    const controller=new AbortController()
    void props.operations.accounts.status('azure',controller.signal).then(result=>{
      if(!controller.signal.aborted)setSavedAzureSummary(pairAccountStatusLabel('azure',result))
    },()=>{if(!controller.signal.aborted)setSavedAzureSummary('connectionUnconfirmed')})
    return ()=>controller.abort()
  },[pairAzureShared,props.operations.accounts,namespace.revision])
  const pairAzureCli = pairAzure && (schema.getPath(draft, ['azureSso','authMode']) ?? schema.getPath(fallback, ['azureSso','authMode'])) === 'azure-cli'
  const pairAzureRouteDirty = pairAzure && (setupTicket!==undefined || pathOps(settingsPath, committedOriginal, draft).some(op => ['azureSso','baseURL','models','api','apiKeyEnv','headers'].includes(op.path[settingsPath.length] ?? '')))
  const pairCopilot = layout === 'pi-ai' && props.provider === 'github-copilot'
  const pairCopilotOps = pairCopilot ? pathOps(settingsPath, committedOriginal, draft) : []
  const pairCopilotRouteDirty = pairCopilotOps.some(op => ['githubCopilot','baseURL','api','apiKeyEnv','headers'].includes(op.path[settingsPath.length] ?? ''))
  const pairModelIds = (value: unknown) => modelDrafts(value).map(row => row.id).sort()
  const pairCopilotModelsDirty = pairCopilotOps.some(op => op.path[settingsPath.length] === 'models') && JSON.stringify(pairModelIds(schema.getPath(draft,['models']) ?? schema.getPath(namespace.base,[...settingsPath,'models']))) !== JSON.stringify(pairModelIds(schema.getPath(fallback,['models'])))
  // These owner-side calls inspect the saved route. Never test an old secret or
  // discover a directory while the visible canonical route has an unapplied change.
  const compactProbeDirty = compact && (setupTicket!==undefined || keyText.length > 0 || keyRemoval !== undefined
    || pathOps(settingsPath, committedOriginal, draft).some(op =>
      ['api','baseURL','apiKeyEnv','headers','azureSso','githubCopilot','models'].includes(op.path[settingsPath.length] ?? '')))
  const connectionDirty = pairAzureRouteDirty || compactProbeDirty
  const draftDirty = compact && (setupTicket!==undefined || keyText.length > 0 || keyRemoval !== undefined
    || pathOps(settingsPath, committedOriginal, draft).length > 0)
  const configSummary:PrimarySummaryKey = draftDirty ? 'pairPrimaryDirty' :
    committedOriginal !== undefined ? 'pairPrimarySaved' :
      fallback !== undefined ? 'pairPrimaryInherited' : 'pairPrimaryMissing'
  const protocolNeedsKeyHere = !pairAzure && layout === 'pi-ai' && protocolNeedsKey(probeApi)
    && stringAt(draft, 'apiKeyEnv') === undefined && stringAt(fallback, 'apiKeyEnv') === undefined
  const protocolKeyMissing = protocolNeedsKeyHere && keyValue.length === 0
  const credentialRequiredFailure = (props.credentialRequired === true
    && keyText.length > 0 && keyValue.length === 0) || protocolKeyMissing
    ? 'keyRequired' as const
    : undefined
  const shownKeyFailure = credentialRequiredFailure ?? keyFailure
  const keyRequirementQuiet = protocolKeyMissing && !refused.keyMissing
  // An edited-but-unsaved endpoint, and a key typed but not yet stored.
  const probeBaseURL = stringAt(draft, 'baseURL') ?? stringAt(fallback, 'baseURL')
  const effectiveSetupEndpoint=schema.hasPath(draft,['baseURL'])?stringAt(draft,'baseURL')??'':
    stringAt(schema.getPath(namespace.base,settingsPath),'baseURL')??props.defaultBaseURL??''
  const probe = {
    settingsNs: adapterNs,
    // Naming the route lets an adapter that already describes it answer from
    // its own registry — better metadata, no network call, no endpoint needed.
    provider: props.provider,
    ...probeBaseURL === undefined ? {} : { baseURL: probeBaseURL },
    ...probeApi === undefined ? {} : { api: probeApi },
    ...keyValue.length === 0 ? {} : { apiKey: keyValue },
  }
  /**
   * The write for this card, or a failure message. Every edit travels as
   * path ops against the STORED section: the draft comes from the redacted
   * descriptor, so a wholesale replace rebuilt from it could delete fields
   * outside the card. Ops name only the fields this card can see.
   */
  const applyOnce = async (): Promise<SaveFailure | undefined> => {
    if(pairAzureShared){
      if(setupPartialHold)return {message:setupCopy('上次提交状态需重新核对，请退出并重新打开设置。','Review the previous commit by reopening settings.')}
      if(setupNeedsTicket||setupBusy)return {message:setupCopy('请先完成账号及地址确认，再保存。','Complete account and endpoint confirmation before saving.')}
      if(setupTicket!==undefined){
        if(!setupCanStage||expectedRevision===undefined||!props.operations.azureSetup)
          return {message:setupCopy('配置有其它更改，请先保存或撤销后重新绑定账号。','Save or revert other changes before rebinding this account.')}
        const rows=modelDrafts(schema.getPath(draft,['models'])??schema.getPath(fallback,['models']))
        const modelError=validateModels(rows)
        if(modelError!==undefined)return {message:`${t('model')} ${String(modelError.index+1)}: ${t(modelError.key)}`}
        if(rows.length===0)return {message:setupCopy('请在「模型」添加至少一个实际部署名。','Add at least one actual deployment under Models.')}
        const controller=new AbortController();setupCommit.current=controller
        try{
          // No generic settings mutation precedes this commit. The Host validates
          // the original canonical route, revision, ticket and complete model list.
          const result=await props.operations.azureSetup.azureSetupCommit(setupTicket.ticket,expectedRevision,rows,controller.signal)
          if(result.kind==='written'){setupRollback.current={};return undefined}
          if(result.kind==='partial'){setSetupPartialHold(true);return {message:setupCopy('设置可能已写入，但登录凭据未完整提交。请重新打开模型设置核对并重新登录。','Settings may have been saved, but credential commit did not complete. Reopen model settings and sign in again.')}}
          if(result.kind==='conflict'){setSetupPartialHold(true);return {message:t('conflict')}}
          if(result.reason==='PAIR_AZURE_SETUP_MODEL_OVERRIDES_CONFLICT')return {message:setupCopy('现有模型覆盖配置与本次绑定不兼容，未保存。请先核对模型覆盖设置。','Existing model overrides conflict with this binding; no changes were saved. Review the model overrides first.')}
          return {message:setupCopy('没有完成账号设置，请重新确认账号或检查配置后再保存。','Account setup did not complete. Confirm the account or review its configuration before saving.')}
        }catch{
          // An interrupted response may have committed on Host. Do not retry
          // a possibly consumed ticket or continue with generic writes.
          setSetupPartialHold(true)
          return {message:setupCopy('无法确认保存结果，请重新打开设置核对。','The save result could not be confirmed. Reopen settings to review.')}
        }finally{if(setupCommit.current===controller)setupCommit.current=undefined}
      }
    }
    const ns = namespace.ns
    // Removing a catalog route's conventional reference restores native auth.
    // Other aliases and custom routes keep their named environment fallback.
    const profileDraft = clearsDerivedRef ? schema.deletePath(draft, ['apiKeyEnv']) : draft
    // A pi-ai profile names the conventional reference only when this page is
    // about to store a key. Otherwise the provider keeps its native auth path.
    const next = layout === 'pi-ai' && stringAt(profileDraft, 'apiKeyEnv') === undefined
      && stringAt(schema.getPath(namespace.base, settingsPath), 'apiKeyEnv') === undefined && keyValue.length > 0
      ? schema.setPath(profileDraft, ['apiKeyEnv'], keyRef)
      : profileDraft
    if (props.credentialOnly !== true) {
      // The same checker refuses the save in the submit handler, so a card cannot reach this
      // with a bad row; it stays because the schema check below would refuse
      // the write with a message naming a path instead of the row, and because
      // nothing but this function decides what is written.
      const failure = validateModels(schema.getPath(next, ['models']))
      /* v8 ignore next 3 -- unreachable from the card: the same failure refuses the save before it reaches this */
      if (failure !== undefined) {
        return { message: `${t('model')} ${String(failure.index + 1)}: ${t(failure.key)}` }
      }
    }
    /* v8 ignore next -- apply is only reachable from the rendered card, which required a resolved node */
    if (props.credentialOnly !== true && node !== undefined && settingsPath.length === 0) {
      const sectionError = schema.validate(node, next)
      if (sectionError !== undefined) return { message: sectionError }
    }
    const materializesNativeProfile = layout === 'pi-ai'
      && fallback === undefined
      && committedOriginal === undefined
      && Object.keys(next).length === 0
    const ops: SettingsPathOpView[] = props.credentialOnly === true
      ? []
      : materializesNativeProfile
        ? [{ op: 'set', path: [...settingsPath], value: {} }]
        : pathOps(settingsPath, committedOriginal, next)
    if (keyRemoval !== undefined && keyRemoval.removed !== true) {
      const removed = await operations.removeCredential(keyRemoval.ref)
      if (removed !== undefined) return { message: removed }
      // A later settings failure cannot restore a secret that was deleted.
      setKeyDraft({ ...keyRemoval, removed: true })
    }
    if (ops.length > 0) {
      const written = await operations.writeSettings(ns, ops, expectedRevision)
      if (written.kind === 'conflict') return { message: t('conflict') }
      if (written.kind !== 'written') return { message: written.message, refused: true }
      setCommittedOriginal(schema.getPath(written.view.user, settingsPath))
      setExpectedRevision(written.view.revision)
      setDraft(next)
    }
    if (keyValue.length > 0) {
      const stored = await operations.storeCredential(keyRef, keyValue)
      if (stored !== undefined) return { message: stored }
    }
    setKeyDraft('')
    return undefined
  }

  const apply = async (): Promise<void> => {
    setBusy(true)
    setFailure(undefined)
    try {
      const failure = await applyOnce()
      if (failure !== undefined) {
        setFailure(failure)
        return
      }
      onClose(true)
    } finally {
      setBusy(false)
    }
  }

  const onCancel = useCallback((): void => { onClose(false) }, [onClose])

  const endpointEnv = props.baseURLEnv ?? []
  // A named reference is the only credential the adapter reads for this
  // route. Without one, a catalog route authenticates the way the directory
  // reports, and a declared route sends no key at all.
  const namedRef = clearsDerivedRef
    ? stringAt(schema.getPath(namespace.base, settingsPath), 'apiKeyEnv')
    : stringAt(fallback, 'apiKeyEnv')
  const nativeAuth = namedRef === undefined ? props.nativeAuth : undefined
  // Display method-neutral references without changing the adapter's lookup.
  const authRefs = namedRef === undefined
    ? (nativeAuth?.env ?? []).filter(ref => !endpointEnv.includes(ref)) : [namedRef]
  const visibleRefs = authRefs.filter(ref => !ref.toLowerCase().includes('oauth'))
  const keyHint = visibleRefs[0]
  const checkedRefs = authRefs.map(ref => [
    ref, props.credentialChecks?.[ref] ?? (ref === namedRef ? props.credential : undefined),
  ] as const)
  const detected = checkedRefs.find(([, info]) => info?.configured === true)
  const detectedRef = detected?.[0]
  const detectedVisibleRef = detectedRef === undefined || !visibleRefs.includes(detectedRef) ? undefined : detectedRef
  const missingRefs = checkedRefs.length > 0 && checkedRefs.every(([, info]) => info?.configured === false)
  const savedCredential = detected?.[1]?.source === 'file' && detectedVisibleRef !== undefined
  // No hint accompanies a saved key, a typed draft, or a staged removal: `credentials.describe` reports
  // only the source in effect, so the environment status behind the saved key is unknown until Apply.
  // The hint reports the environment fallback, or a removal that completed before its settings write failed.
  const credentialHint = props.credentialRequired === true || keyText.length > 0
    ? undefined
    : keyRemoval !== undefined ? keyRemoval.removed === true ? t('keyRemoveApplied') : undefined
      : keyHint === undefined || savedCredential ? undefined
        : t(detectedRef === undefined ? missingRefs ? 'keyFallbackMissing' : 'keyFallbackUnchecked'
          : detectedVisibleRef === undefined ? 'keyFallbackDetectedHidden' : 'keyFallbackDetected')
          .replace('{hint}', () => detectedVisibleRef ?? keyHint)
  const effectiveAccountSummary:PrimarySummaryKey = pairAzureShared
    ? setupActive||setupTicket!==undefined ? accountSummary : pairAzureRouteDirty?'connectionUnconfirmed':savedAzureSummary
    : pairAzure || pairCopilot
    ? (pairAzureRouteDirty || pairCopilotRouteDirty ? 'connectionUnconfirmed' : accountSummary)
    : keyText.length > 0 || keyRemoval !== undefined ? 'pairPrimaryDirty'
      : detectedRef !== undefined ? 'credentialConfigured'
        : missingRefs ? 'connectionMissing' : 'connectionUnconfirmed'
  const keyHelp = visibleRefs.length === 0
    ? undefined
    : t('keyHelp').replace('{env}', () => visibleRefs.join(' / '))
  const authHelp = keyHelp === undefined ? null : (
    <Tooltip label={keyHelp} side="right" delayMs={0} focusDelayMs={0} portal openOnClick>
      <button type="button" className={styles['helpButton']} aria-label={t('authHelp')}>?</button>
    </Tooltip>
  )
  // A provider with no native key authentication has no key for this field to store.
  const keylessNativeAuth = nativeAuth?.env.length === 0 && nativeAuth.oauth
  const keyPlaceholder = keyHint === undefined || props.credentialRequired === true
    ? t('keyPlaceholder')
    : t('keyPlaceholderFallback').replace('{hint}', () => keyHint)

  const setSetupEndpoint=(endpoint:string):void=>{
    if(!setupRollback.current.endpoint)setupRollback.current.endpoint={had:schema.hasPath(draft,['baseURL']),before:schema.getPath(draft,['baseURL']),after:endpoint}
    else setupRollback.current.endpoint.after=endpoint
    setField('baseURL',endpoint)
  }
  const setTicket=(ticket:SetupTicket|undefined):void=>{
    if(ticket===undefined){
      setSetupTicket(undefined)
      const rollback=setupRollback.current;setupRollback.current={}
      if(!rollback.endpoint&&!rollback.models)return
      setDraft(current=>{
        let next=current
        const endpoint=rollback.endpoint
        if(endpoint&&schema.getPath(next,['baseURL'])===endpoint.after)
          next=endpoint.had?schema.setPath(next,['baseURL'],endpoint.before):schema.deletePath(next,['baseURL'])
        const change=rollback.models
        if(change){
          const rows=modelDrafts(schema.getPath(next,['models']))
          const remaining=rows.filter(row=>{
            const added=typeof row.id==='string'?change.added.get(row.id):undefined
            return added===undefined||JSON.stringify(added)!==JSON.stringify(row)
          })
          if(JSON.stringify(remaining)===JSON.stringify(change.before)&&!change.had)next=schema.deletePath(next,['models'])
          else if(remaining.length!==rows.length)next=schema.setPath(next,['models'],remaining)
        }
        return next
      })
      return
    }
    const previous=modelDrafts(schema.getPath(draft,['models'])??schema.getPath(fallback,['models']))
    const ids=new Set(previous.map(row=>row.id))
    const added=new Map<string,Record<string,unknown>>()
    for(const model of ticket.models)if(!ids.has(model.id)){
      ids.add(model.id);added.set(model.id,{id:model.id,...model.name&&model.name!==model.id?{name:model.name}:{}})
    }
    if(added.size){
      setupRollback.current.models={had:schema.hasPath(draft,['models']),before:previous,added}
      setDraft(current=>schema.setPath(current,['models'],[
        ...modelDrafts(schema.getPath(current,['models'])??schema.getPath(fallback,['models'])),...added.values()
      ]))
    }
    setSetupTicket(ticket)
  }
  const changeKey = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    // An emptied replacement keeps the saved key; only the clear action stages its removal.
    setKeyDraft(event.target.value === '' && savedCredential ? undefined : event.target.value)
    setFailure(undefined)
  }, [savedCredential])

  const changeRetry = useCallback((next: Record<string, unknown> | undefined): void => {
    setDraft(current => next === undefined
      ? schema.deletePath(current, ['retryPolicy'])
      : schema.setPath(current, ['retryPolicy'], next))
  }, [schema])

  const submit = useCallback((): void => {
    if ((props.credentialOnly !== true && modelFailure !== undefined)
      || retryFailure !== undefined || shownKeyFailure !== undefined) {
      // The retry fields sit in a fold that may be closed; the model list unfolds its own rows.
      if (compact) setCompactPage(shownKeyFailure !== undefined ? 'general' : modelFailure !== undefined ? 'models' : 'advanced')
      if (retryFailure !== undefined) setCustomizedOpen(true)
      setRefused({ attempt: refused.attempt + 1, keyMissing: protocolKeyMissing })
      return
    }
    props.onSubmitCredential?.()
    void apply()
  }, [
    apply, compact, modelFailure, protocolKeyMissing, props.credentialOnly, props.onSubmitCredential, refused.attempt,
    retryFailure, shownKeyFailure,
  ])

  if (node === undefined) {
    // A directory entry addressing a position its schema cannot resolve is a
    // host-side inconsistency; showing it beats a blank card.
    return <div><p className={styles['error']}>{props.provider}: {props.t('settingsPathUnresolvable')}</p>
      {compact && <button type="button" className={styles['secondaryButton']} onClick={onCancel}>{t('close')}</button>}
    </div>
  }

  /**
   * The catalog beneath the user layer: what the composition entry pinned, or
   * else the schema default that `resolve` would supply. The effective value
   * cannot answer this — it still carries the stored override until the unset
   * is applied, so reading it would echo that override straight back the
   * moment reset drops it, leaving the rows unchanged until a reload.
   */
  const inheritedModels = (): unknown => {
    const pinned = schema.getPath(namespace.base, [...settingsPath, 'models'])
    return pinned ?? schema.nodeAtPath(root, [...settingsPath, 'models'])?.meta.default
  }

  /**
   * The curated fields of one known adapter family. The family arrives
   * narrowed so the per-family branches below are total: an unknown namespace
   * renders the hint instead and never reaches this body.
   */
  const group = (label: keyof typeof en, children: ReactNode): ReactNode => compact
    ? <section className={styles['pairPrimaryGroup']}><h3>{t(label)}</h3>{children}</section>
    : children
  const statusItem = (label: keyof typeof en, detail: PrimarySummaryKey, kind: 'config' | 'account' | 'response'): ReactNode => {
    const good = kind === 'response' ? detail === 'connectionVerified' : kind === 'config' && detail === 'pairPrimarySaved'
    return <div className={styles['pairPrimaryStatusItem']} data-pair-primary-status={kind} data-tone={good ? 'verified' : detail === 'connectionFailed' ? 'failed' : 'neutral'}>
      <span aria-hidden="true" className={styles['pairPrimaryStatusMark']}>{good ? '✓' : detail === 'connectionFailed' ? '!' : '–'}</span>
      <span><strong>{t(label)}</strong><small>{t(detail)}</small></span>
    </div>
  }
  const curatedFields = (family: 'deepseek' | 'pi-ai'): ReactNode => {
    // What a hand-declared route names for itself and nothing else can supply.
    // A whole-section `llm-deepseek` profile is a composition fact with no
    // per-route identity for its schema to carry, hence the family test.
    const ownsIdentity = !pairAzure && family === 'pi-ai' && props.declared === true
    const customModels = schema.getPath(draft, ['models'])
    const modelsOverridden = schema.hasPath(draft, ['models'])
    const models = modelDrafts(modelsOverridden ? customModels : inheritedModels())
    const defaultContextWindow = schema.getPath(fallback, ['defaultContextWindow'])
    const defaultMaxTokens = schema.getPath(fallback, ['maxTokens'])
    const defaultInput = schema.getPath(fallback, ['defaultInput'])
    const baseURL = stringAt(fallback, 'baseURL') ?? props.defaultBaseURL
    const endpointHint = family === 'deepseek' ? t('deepSeekEndpointHint')
      : baseURL === undefined && endpointEnv.length > 0 ? t('baseUrlEnvironment').replace('{env}', () => endpointEnv.join(', ')) : undefined
    /** What both family editors take: the rows, whose layer owns them, and the two writes. */
    const catalogProps = {
      models,
      overridden: modelsOverridden,
      t,
      disabled,
      attempt: refused.attempt,
      onChange: (next: Record<string, unknown>[]) => {
        setDraft(current => schema.setPath(current, ['models'], next))
      },
      onReset: () => { setDraft(current => schema.deletePath(current, ['models'])) },
    }
    const endpointControl = (
      <div className={styles['field']}>
                  <span className={styles['fieldLabel']}>{t('baseUrl')}</span>
                  <input
                    className={styles['input']}
                    type="text"
                    value={stringAt(draft, 'baseURL') ?? ''}
                    placeholder={family === 'deepseek'
                      ? t('deepSeekBaseUrl')
                      : baseURL === undefined ? t(endpointEnv.length > 0 ? 'baseUrlConfigured' : 'baseUrlDefault')
                        : t('baseUrlPlaceholder').replace('{url}', () => baseURL)}
                    aria-describedby={endpointHint === undefined ? undefined : `${props.provider}-endpoint-hint`}
                    aria-label={t('baseUrl')}
                    disabled={disabled||pairAzureShared&&setupBusy}
                    onChange={(event) => {
                      setField('baseURL', event.target.value === '' ? undefined : event.target.value)
                    }}
                  />
                  {endpointHint === undefined ? null : <span id={`${props.provider}-endpoint-hint`} className={styles['advancedHint']}>{endpointHint}</span>}
                </div>
    )
    const standaloneConnection = (): ReactNode => props.provider !== 'github-copilot' && props.credentialOnly !== true && props.operations.accounts && <ProviderConnectionControl
          key={(connectionDirty?'route-pending':'saved')+(pairAzureShared?'-'+azureAuthorityEpoch:'')} provider={props.provider} operations={props.operations.accounts} disabled={disabled||connectionDirty}
          {...pairAzureShared ? {temporarilyBlocked:setupActive,onCheckBusy:setAzureTestBusy} : {}}
          blockedReason={compactProbeDirty && !pairAzureRouteDirty ? t('pairPrimarySaveRouteFirst') : undefined}
          {...compact ? { onSummary:setResponseSummary } : {}}
          models={schema.getPath(fallback,['models'])} revision={props.namespace.revision} t={props.t} />
    return (
      <>
        {pane('general', <>
        {compact && <div className={styles['pairPrimaryStatus']} aria-live="polite">
          {statusItem('pairPrimaryConfiguration', configSummary, 'config')}
          {statusItem('pairPrimaryAccount', effectiveAccountSummary, 'account')}
          {statusItem('pairPrimaryResponse', compactProbeDirty ? 'connectionNotTested' : responseSummary, 'response')}
        </div>}
        {group('pairPrimaryAccount', <>
        {pairAzure && props.credentialOnly !== true && <label className={styles['field']}>
          <span className={styles['fieldLabel']}>认证方式</span>
          <select className={styles['input']} value={pairAzureCli?'azure-cli':'entra'} disabled={disabled||pairAzureShared&&setupBusy}
            onChange={e=>setDraft(current=>schema.setPath(current,['azureSso','authMode'],e.target.value))}>
            <option value="entra">Microsoft Entra 公司账号</option>
            <option value="azure-cli">Azure CLI（本机已登录账号）</option>
          </select>
        </label>}
        {compact && pairAzure ? endpointControl : null}
        {pairAzureCli && !pairAzureShared && props.credentialOnly !== true && props.operations.accounts && <AzureCliAccountControl
          operations={props.operations.accounts} disabled={disabled}
          {...compact ? { onSummary:setAccountSummary } : {}}
          tenant={schema.getPath(draft,['azureSso','tenantId']) ?? schema.getPath(fallback,['azureSso','tenantId'])}
          selected={schema.getPath(draft,['azureSso','cliAccount']) ?? schema.getPath(fallback,['azureSso','cliAccount'])}
          saved={schema.getPath(fallback,['azureSso','authMode'])==='azure-cli'?schema.getPath(fallback,['azureSso','cliAccount']):undefined}
          savedTenant={schema.getPath(fallback,['azureSso','tenantId'])} revision={props.namespace.revision} t={t}
          onConfirm={account=>setDraft(current=>schema.setPath(schema.setPath(current,['azureSso','tenantId'],account.tenantId),['azureSso','cliAccount'],account))} />}
        {pairAzure && !pairAzureCli && props.credentialOnly !== true && ([
          ['tenantId', 'Microsoft Entra 租户 ID'],
          ['clientId', '应用（客户端）ID'],
        ] as const).map(([key, label]) => {
          const path = ['azureSso', key]
          const value = schema.getPath(draft, path) ?? schema.getPath(fallback, path)
          return <label key={key} className={styles['field']}>
            <span className={styles['fieldLabel']}>{label}</span>
            <input className={styles['input']} type="text" spellCheck={false} autoComplete="off"
              value={typeof value === 'string' ? value : ''} disabled={disabled||pairAzureShared&&setupBusy}
              onChange={event => {
                const next = event.target.value
                setDraft(current => schema.setPath(current, path, next))
              }} />
          </label>
        })}
        {pairAzureShared&&props.operations.azureSetup&&<AzureSetupControl
          operations={props.operations.azureSetup} classes={styles} authMode={pairAzureCli?'azure-cli':'entra'}
          tenantId={String(schema.getPath(draft,['azureSso','tenantId'])??schema.getPath(fallback,['azureSso','tenantId'])??'')}
          clientId={String(schema.getPath(draft,['azureSso','clientId'])??schema.getPath(fallback,['azureSso','clientId'])??'')}
          endpoint={effectiveSetupEndpoint} revision={namespace.revision} disabled={disabled||setupPartialHold||azureTestBusy}
          canStage={setupCanStage} zh={t('title')==='模型'}
          onSwitchToEntra={()=>setDraft(current=>schema.setPath(current,['azureSso','authMode'],'entra'))}
          onEndpoint={setSetupEndpoint} onStage={setTicket} onBusy={setSetupBusy} onActive={setSetupActive}
          onAuthorityChange={()=>{setAzureAuthorityEpoch(current=>current+1);setSavedAzureSummary('connectionUnconfirmed');setResponseSummary('connectionNotTested')}}
          onSummary={state=>setAccountSummary(state==='pending'?'pairPrimaryPendingAccount':state==='checking'?'pairChecking':'connectionUnconfirmed')} />}
        {props.provider === 'qwen-bailian' && props.credentialOnly !== true && <label className={styles['field']}>
          <span className={styles['fieldLabel']}>{t('pairSpeechRecognitionModel')}</span>
          <select className={styles['input']} value={String(schema.getPath(draft,['speechRecognitionModel']) ?? schema.getPath(fallback,['speechRecognitionModel']) ?? 'qwen3-asr-flash')}
            disabled={disabled} onChange={event=>setDraft(current=>schema.setPath(current,['speechRecognitionModel'],event.target.value))}>
            <option value="qwen3-asr-flash">qwen3-asr-flash</option>
          </select>
          <small>{t('pairSpeechRecognitionModelHelp')}</small>
        </label>}
        {props.provider === 'github-copilot' && !props.credentialOnly && props.operations.accounts &&
          <CopilotEnterpriseFields disabled={disabled}
            read={key => schema.getPath(draft, ['githubCopilot',key]) ?? schema.getPath(fallback, ['githubCopilot',key])}
            update={(key,value) => setDraft(current => schema.setPath(current, ['githubCopilot',key], value))} />}
        {(pairAzure&&!pairAzureShared || props.provider === 'github-copilot') && props.operations.accounts &&
          !pairAzureCli && (pairAzure
            ? <ProviderAccountControl provider="azure" operations={props.operations.accounts}
                {...compact ? { setupHint: t('pairPrimaryAzureHint'), onSummary:setAccountSummary } : {}}
                disabled={disabled||pairAzureRouteDirty} revision={props.namespace.revision} t={props.t} />
            : <CopilotAccountPanel key={pairCopilotRouteDirty?'copilot-route-pending':'copilot-route-saved'}
                operations={props.operations.accounts} disabled={disabled}
                models={schema.getPath(fallback,['models'])} revision={props.namespace.revision} t={props.t}
                routeBlockedReason={pairCopilotRouteDirty?t('copilotSaveRouteFirst'):undefined}
                modelBlockedReason={pairCopilotModelsDirty&&!pairCopilotRouteDirty?t('copilotSaveModelsFirst'):
                  compactProbeDirty&&!pairCopilotRouteDirty?t('pairPrimarySaveRouteFirst'):undefined}
                {...compact ? { onAccountSummary:setAccountSummary, onResponseSummary:setResponseSummary } : {}}
                credentialOnly={props.credentialOnly} />)}
        {pairAzureRouteDirty && !pairAzureShared && <small role="status">Azure 配置有未保存的更改。请点击底部「{t('apply')}」后再登录或测试连接。</small>}
        {pairAzureShared&&setupNeedsTicket&&<small role="status">{setupCopy('完成账号及 API 地址确认后即可保存。','Complete account and API endpoint confirmation to save.')}</small>}
        {!compact && standaloneConnection()}
        {!pairAzure && !keylessNativeAuth
          && <div className={styles['field']}>
            <span className={styles['fieldLabel']}>
              {t('keyInput')}
              {authHelp}
            </span>
            <ApiKeyInput
              t={t}
              value={keyText}
              {...keyRemoval === undefined && savedCredential ? {
                saved: {
                  masked: detected[1].masked,
                  ...detected[1].writable
                    ? { clear: () => { setKeyDraft({ ref: detected[0] }); setFailure(undefined) } } : {},
                },
              } : {}}
              placeholder={keyPlaceholder}
              aria-label={t('keyInput')}
              invalid={shownKeyFailure !== undefined && !keyRequirementQuiet}
              aria-describedby={credentialHint === undefined ? undefined : `${props.provider}-credential-hint`}
              required={props.credentialRequired === true || protocolNeedsKeyHere}
              autoFocus={props.autoFocusCredential === true}
              disabled={disabled || keyRemoval?.removed === true}
              onChange={changeKey}
            />
            {credentialHint !== undefined && <p id={`${props.provider}-credential-hint`} className={styles[keyRemoval !== undefined || missingRefs ? 'notice' : detectedRef === undefined ? 'advancedHint' : 'savedNotice']}>{credentialHint}</p>}
            {/* A key the protocol requires is a requirement still to meet, and a fault once a save was refused for it. */}
            {shownKeyFailure !== undefined
              && <p className={styles[keyRequirementQuiet ? 'advancedHint' : 'error']}>{t(shownKeyFailure)}</p>}
          </div>}
        </>)}
        {compact && props.provider !== 'github-copilot' && group('pairPrimaryConnection', standaloneConnection())}
        </>)}
        {props.credentialOnly !== true
          && (
            <>
              {pane('models', <>
              {compactProbeDirty && <small role="status">{t('pairPrimarySaveRouteFirst')}</small>}
              {/* Both families edit the same rows through the same contract; only
                  the extras differ — DeepSeek's inherited capacities, pi-ai's
                  endpoint interrogation. */}
              {family === 'deepseek'
                ? (
                  <DeepSeekModelsEditor
                    {...catalogProps}
                    defaultContextWindow={typeof defaultContextWindow === 'number'
                      ? defaultContextWindow
                      : undefined}
                    defaultMaxTokens={typeof defaultMaxTokens === 'number' ? defaultMaxTokens : undefined}
                  />
                )
                : (
                  <ModelListEditor
                    {...(compact ? { collapsible: false, compactPrimary: true } : {})}
                    {...catalogProps}
                    catalogProvider={props.declared === true ? undefined : props.provider}
                    reasoningLevels={reasoning.levels}
                    reasoningLevelsOnly={reasoning.levelsOnly}
                    defaultInput={Array.isArray(defaultInput) ? defaultInput : undefined}
                    probe={probe}
                    probeBlocked={keyRemoval !== undefined ? 'keyRemovePending' : compactProbeDirty||pairAzureShared&&setupActive ? 'pairPrimarySaveRouteFirst' : shownKeyFailure}
                    operations={operations}
                    onBusyChange={setListBusy}
                  />
                )}
              </>)}
              {pane('advanced', <FoldSection title={t('customized')} open={customizedOpen} onToggle={setCustomizedOpen} {...(compact ? {collapsible: false} : {})}>
                {/* The name and the protocol are the create card's two remaining
                    profile fields; a route the adapter ships defaults both from
                    its catalog entry and neither belongs on its card. */}
                {ownsIdentity
                  ? (
                    <div className={styles['field']}>
                      <span className={styles['fieldLabel']}>{t('customDisplayName')}</span>
                      <input
                        className={styles['input']}
                        type="text"
                        value={stringAt(draft, 'displayName') ?? ''}
                        // What this route is called the moment the field is
                        // cleared, which is the layer beneath the one this field
                        // edits: a `cordis.yml` may pin a name for a route the
                        // catalog does not ship, and only when nothing does is
                        // the answer the route id. Reading the effective value
                        // instead would echo the stored override back as the
                        // thing clearing restores.
                        placeholder={stringAt(schema.getPath(namespace.base, settingsPath), 'displayName')
                          ?? props.provider}
                        aria-label={t('customDisplayName')}
                        disabled={disabled}
                        onChange={(event) => { setField('displayName', event.target.value) }}
                      />
                    </div>
                  )
                  : null}
                {compact && pairAzure ? null : endpointControl}
                {/* The protocol sits beside the endpoint it describes, as it does
                    on the create card. */}
                {ownsIdentity
                  ? (
                    <div className={styles['field']}>
                      <span className={styles['fieldLabel']}>{t('customApi')}</span>
                      <select
                        className={`${styles['input']} ${styles['selectInput']}`}
                        value={probeApi ?? ''}
                        aria-label={t('customApi')}
                        disabled={disabled}
                        onChange={(event) => { setField('api', event.target.value) }}
                      >
                        {/* A profile naming no protocol — hand-written into
                            cordis.patch.yml with no model to need one — selects
                            nothing rather than reading as if it had picked the
                            first choice. The option is named because a screen
                            reader announces it either way, and an empty one is
                            announced as a choice with no identity. */}
                        {probeApi === undefined ? <option value="">{t('customApiUnset')}</option> : null}
                        {protocols.map(choice => <option key={choice} value={choice}>{protocolLabel(t, choice)}</option>)}
                      </select>
                    </div>
                  )
                  : null}
                {retryDefaults === undefined
                  ? null
                  : (
                    <RetryPolicyEditor
                      policy={schema.getPath(draft, ['retryPolicy'])}
                      defaults={retryDefaults}
                      failure={retryFailure}
                      failureId={`${props.provider}-retry-failure`}
                      t={t}
                      disabled={disabled||setupTicket!==undefined||setupBusy}
                      onChange={changeRetry}
                    />
                  )}
              </FoldSection>)}
            </>
          )}
      </>
    )
  }

  const modelsCount = modelDrafts(schema.hasPath(draft, ['models'])
    ? schema.getPath(draft,['models']) : inheritedModels()).length
  const descriptionKey: keyof typeof en = pairAzure ? 'pairPrimaryAzureDescription'
    : pairCopilot ? 'pairPrimaryCopilotDescription' : 'pairPrimaryKeyDescription'
  return (
    <div
      ref={card}
      className={props.credentialOnly === true ? styles['addBlock'] : styles['editor'] + (compact ? ' ' + styles['pairPrimaryEditor'] : '')}
      data-footer-note={failure !== undefined || undefined}
    >
      {compact && <header className={styles['pairPrimaryHeader']}>
        <div className={styles['pairPrimaryCrumb']}>
          <button type="button" aria-label={t('pairPrimaryBack')} title={t('pairPrimaryBack')}
            disabled={busy||listBusy} onClick={() => { if (draftDirty||setupActive) setConfirmDiscard(true); else onCancel() }}>
            <span aria-hidden="true">‹</span> {t('title')}
          </button>
          <span aria-hidden="true">/</span><span>{props.displayName}</span>
        </div>
        {confirmDiscard && <div role="status" className={styles['pairPrimaryDiscard']}>
          <span>{t('pairPrimaryDirty')}</span>
          <button type="button" className={styles['secondaryButton']} onClick={() => setConfirmDiscard(false)}>{t('pairPrimaryContinue')}</button>
          <button type="button" className={styles['secondaryButton']} disabled={busy||listBusy} onClick={onCancel}>{t('pairPrimaryDiscard')}</button>
        </div>}
        <div className={styles['pairPrimaryIdentity']}>
          <span className={styles['pairPrimaryBrand']}><ProviderBrandMark provider={props.provider} /></span>
          <div><h2>{props.displayName}</h2><p>{t(descriptionKey)}</p></div>
        </div>
      </header>}
      {props.hideTitle === true
        ? null
        : (
          <div className={styles['editorHeader']}>
            <ProviderBrandMark provider={props.provider} />
            <span className={styles['editorTitle']}>{props.displayName}</span>
            {props.provider !== props.displayName
              ? <span className={styles['editorRoute']}>{props.provider}</span>
              : null}
          </div>
        )}
      {compact && layout !== 'unknown' && <div role="tablist" className={styles['primaryTabs'] + ' ' + styles['pairPrimaryTabs']} aria-label={props.displayName}>
        {pages.map((page, index) => <button key={page} type="button" role="tab"
          id={tabId + '-' + page} aria-controls={tabId + '-' + page + '-panel'}
          aria-selected={page === compactPage} tabIndex={page === compactPage ? 0 : -1}
          ref={el => { if (el === null) tabButtons.current.delete(page); else tabButtons.current.set(page, el) }}
          onClick={() => { setCompactPage(page) }}
          onKeyDown={event => {
            const i = event.key === 'ArrowRight' ? (index + 1) % pages.length
              : event.key === 'ArrowLeft' ? (index + pages.length - 1) % pages.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? pages.length - 1 : -1
            if (i < 0) return
            const next = pages[i]
            if (next === undefined) return
            event.preventDefault(); setCompactPage(next); tabButtons.current.get(next)?.focus()
          }}>{t(page === 'general' ? 'pairPrimaryGeneral' : page === 'models' ? 'models' : 'pairPrimaryAdvanced')}{page === 'models' &&
            <span className={styles['pairPrimaryCount']}>{modelsCount}</span>}</button>)}
      </div>}
      {layout === 'unknown'
        ? <p className={styles['advancedHint']}>{`${t('advancedHint')} (${namespace.ns})`}</p>
        : curatedFields(layout)}
      <EditorFooter
        t={t}
        busy={busy}
        sticky={props.credentialOnly !== true}
        submitDisabled={disabled || setupBusy || setupNeedsTicket || setupPartialHold || layout === 'unknown'
          || (props.credentialRequired === true && keyValue.length === 0)}
        submitLabelKey={props.submitLabelKey ?? 'apply'}
        submitBusyLabelKey={props.submitBusyLabelKey ?? 'applying'}
        cancelLabelKey={keyRemoval?.removed === true ? 'close' : props.cancelLabelKey ?? 'cancel'}
        onCancel={onCancel}
        onSubmit={submit}
      >
        {pairAzureShared&&setupTicket!==undefined&&modelDrafts(schema.getPath(draft,['models'])??schema.getPath(fallback,['models'])).length===0&&
          <small>{setupCopy('请在「模型」添加至少一个实际部署名。','Add at least one actual deployment under Models.')}</small>}
        {compact && <span className={styles['pairPrimaryFooterState']} data-tone={configSummary==='pairPrimarySaved'?'saved':'neutral'}>
          <i aria-hidden="true"/>{t(configSummary)}
        </span>}
        {failure === undefined ? null : <p className={styles['error']}>{failure.message}</p>}
        {failure?.refused === true ? <ModelsGuideLink t={t} /> : null}
      </EditorFooter>
    </div>
  )
}
