/** Installation-owned composite to the original native shutdownForUpdate.
 * No registration service, new lock, generic plugin self-authorization, or
 * default production wiring. A whole-profile capability is still unavailable
 * in this cut: the real Loader and other native owners lack admission proofs.
 */
import {createHash,randomUUID} from 'node:crypto'
import {requireWindowsUpdateRevisionPublication} from './windows-update-publication.mjs'
const demand=v=>{if(!v)throw new Error('PAIR_UPDATE_NATIVE_ADMISSION_UNQUALIFIED')}
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x)
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
// Bounded qualification diagnostics only. The actual receipt and native
// gates remain untouched; never serialize a caught error or native roster.
const modelRetireOwners=['settings-controller','title-provider','auxiliary-slot','auxiliary-model','title','default-model','permission','checkpoint-policy','agent-loop','canonical-provider','llm-registry','dynamic-owner','mcp-account','cli-account','connector-registry','mcp-runtime','deepseek-account','deepseek-auth','authorization-registry','final-creation','final-plugin-recommendations','final-action-cards','final-plugin-manager','final-approval','final-user-questions','final-goal-driver','final-goals']
const finalAuthOwners=['remote-connection','authentication-token','credentials','autonomous-ui-deliverables','autonomous-workspace-changes','autonomous-spill','autonomous-otel','autonomous-client-hmr','autonomous-client-modules','transport-panel','transport-remotes','transport-gateway','transport-device-hub']
const terminalDrainPhases=new Set(['root-witness','root-witness-ready','root-close-witness-check','root-close-business-check','root-close-canonical-check','irreversible-entry','root-witness-owner-enter','root-witness-result','product-retire','product-retire-owner','product-retire-witness','product-retire-close','product-retire-close-result','product-retire-confirm','product-retire-confirmed','grouped-commit','joint-commit-query','joint-commit-schedule','joint-commit-schedule-closed','joint-commit-core-projection','joint-commit-core-projection-result','joint-commit-workspace','joint-commit-workspace-closed','joint-commit-result','presence-retire','lifecycle-retire','lifecycle-hmr','lifecycle-settings','lifecycle-web-command','lifecycle-session','lifecycle-preset','lifecycle-preset-refused','lifecycle-preset-generation-witness','lifecycle-preset-declaration-witness','lifecycle-preset-generation-result','lifecycle-preset-declaration-result',...modelRetireOwners.map(x=>'lifecycle-model-'+x),'lifecycle-credential-watcher','transport-retire','wire-web-retained-owner-carrier-before-mux','wire-web-final-read-await','wire-web-final-read-held','final-auth','final-auth-ready','final-auth-seal','final-auth-sealed','final-auth-natural','final-auth-peer-terminal','final-auth-owner-quiet',...finalAuthOwners.map(x=>'final-auth-close-'+x),'final-auth-native-listener','final-auth-compatibility','final-auth-failed','root-dispose','root-confirm','root-confirmed','reopen','reopened'])
const parentDrainPhases=new Set(['stop-result','stop-proof','stopped'])
const drainTerminalReasons=new Set([
 'native-owner-changed','invalid-native-owner','native-lifecycle-busy','invalid-root','invalid-scope','native-owner-roster','owner-roster','native-root-admission-unconfirmed','named-cleanup-unconfirmed','native-retirement-unconfirmed',
 ...modelRetireOwners.flatMap(x=>['owner','roster','witness','actual-close','after-owner'].map(check=>'native-model-retirement:'+x+'-'+check)),
 ...['title-provider-source','auxiliary-slot-source','auxiliary-empty','provider-preflight','profile-use-owner','provider-registration-terminal','account-flow-preflight','account-flow-terminal','final-creation-registration','final-recommendations-registration','final-goal-driver-terminal','final-credential-preflight','final-credential-watcher-terminal'].map(x=>'native-model-retirement:'+x),
 ...['owner-ready','source-roster','generation-roster','native-witness','actual-closure'].map(x=>'native-preset-retirement:'+x),
 ...['natural','peer-terminal','owner-quiet','native-http-listener','native-http-listener-preflight','native-http-listener-accept-stop','native-http-listener-callback','native-http-listener-raw-terminal','native-http-listener-native-count','native-http-listener-confirmed','native-http-listener-confirm','compatibility-peer','final',...finalAuthOwners.flatMap(x=>['pre','roster','named','closed','device-source','post'].map(stage=>x+'-'+stage))].map(x=>'native-final-auth:'+x)
])
const drainPhases=new Set([...terminalDrainPhases,...parentDrainPhases,'fence-entry','acquire','web','gateway','connection','product-cohort','product-roster','product-fence','product-quiet','product-owner-not-quiet','product-owner-invalid','action-cards','plugin-recommendations','plugin-manager','configuration','hmr','loader','settings','session-ui','workspace-feed','device-presence','remote-events','wire-census','wire-idle','wire-workspace','wire-presence','wire-events','wire-session','wire-retained','wire-web','wire-web-epoch','wire-web-input-active','wire-web-tls','wire-web-socket-count','wire-web-socket-membership','wire-web-unclassified','wire-web-retained-owner-carrier','wire-web-retained-owner-carrier-before-mux','web-prior-status-idle','web-prior-status-unqualified-input','web-prior-status-multiple-inputs','wire-owner','ui-held','product-drain-before','product-drain','product-drain-after','product-post-drain','session-retire','session-mark','observer-retire','sources-retired','grouped-autonomous','grouped-model','grouped-preset','grouped-session-controller','grouped-command-web','grouped-human','grouped-goal','grouped-connector','grouped-provider','grouped-authorization','grouped-account','grouped-jobs','grouped-terminal','grouped-terminal-provisions','grouped-terminal-backend','grouped-terminal-entry','grouped-terminal-dialect','grouped-terminal-dependencies','grouped-query','grouped-joint-core','joint-schedule-fence','joint-workspace-fence','joint-projection-fence','joint-core-fence','joint-core-roster','joint-schedule-physical','joint-workspace-physical','joint-projection-physical','joint-core-physical','joint-core-confirm','joint-prepared','grouped-owner','grouped-bind','grouped-bind-owner-refused','grouped-prepared','prepare-result','root-witness','root-witness-ready','irreversible-entry','product-retire','grouped-commit','presence-retire','lifecycle-retire','transport-retire','final-auth','root-dispose','root-confirm','root-confirmed','reopen','reopened','stop-result','stop-proof','stopped'])
const drainOwners=new Set(['pairSkillCenter','pairKbLiteOwner','meetingNotes','pairDocumentProcessing','pairDocumentRuntime','session/control','session/follow','sessionStatus/follow','remoteAccess/follow','pluginEvents/follow','account/watch','connectorAccounts/watch','terminal/watch','job/list','fileUploads','commands','web','sessionController','sessionSkillCatalog','auxiliaryModel','sessionTitle','settingsController','credentialsController','modelController','agentDefaultModel','permissionPresets','agentPresets','approval','userQuestions','goals','dynamicCordisRunner','cordisInspect','connectorAccounts','cliAccounts','mcpAccounts','mcpManager','mcpClientHost','piAiProviders','authorization','deepseekAuth','llm','deepseekAccount','credentials','terminalController','terminals','subprocess'])
const drainKinds=new Set(['blocked','unknown','disposed','unknown-ui-producers','held-native-ui-business-qualification','retired-native-session-ui-followers-qualification','unknown-grouped-native-business','blocked-grouped-business-after-planned-terminal','prepared-native-grouped-business-commit-qualification','retired-joined-native-selection-qualification','closed-joint-schedule-core-projection-workspace-qualification','owned-native-update-stopped-qualification','observed-native-named-closure','closed-native-named-fiber-qualification','unknown-joint-schedule-core-projection','unknown-core-projection-retirement','closed-core-projection-domain-qualification','closed-joint-schedule-core-projection-qualification','retired-core-projection-writes-qualification'])
const drainReasons=new Set(['deadline','native-owner-epoch-unconfirmed','native-input-reopen-unconfirmed','native-product-owner-roster-unqualified','native-product-owner-admission-unknown','native-product-owner-busy','native-product-owner-drain-unconfirmed','native-final-action-cards-busy','native-final-recommendations-busy','native-plugin-manager-busy','native-configuration-write-busy','native-hmr-busy','native-loader-busy','native-settings-publisher-busy','native-session-ui-source-busy','native-workspace-unconfirmed','native-device-unconfirmed','native-device-presence-busy','native-remotes-busy','native-ui-producer-busy','native-ui-producer-changed','native-ui-producer-or-wire-busy','native-session-ui-source-changed','native-session-ui-terminal-unconfirmed','session-ui-source-terminal','native-publisher-closure-unqualified','workspace-source-publication-unconfirmed','workspace-domain-unqualified','pending-native-workspace','uncertain-native-workspace','native-autonomous-owner-busy','native-residual-business-owner-busy','native-preset-owner-busy','native-session-controller-profile-use-busy','native-file-upload-retained-receipt','native-command-web-profile-use-busy','native-human-interaction-busy','native-goal-busy','native-connector-source-roster-unqualified','native-connector-profile-use-busy','native-canonical-provider-busy','retained-or-unresolved-native-jobs','native-grouped-business-changed','native-selected-core-fiber-roster-unqualified','native-grouped-business-preparation-reopened','native-grouped-business-scope-consumed','joint-physical-unconfirmed','native-joint-unconfirmed','joint-native-unqualified','pending-native-schedule','native-business-reopen-unconfirmed','native-ui-owner-unconfirmed','native-jobs-owner-unconfirmed','native-selected-presence-retirement-unconfirmed','native-selected-retirement','unsupported-participant','admission-drain-failed','interrupted','native-dispose-unconfirmed','already-stopping','stop-proof-unconfirmed',...['initial','autonomous','model','preset','session-controller','command-web','human','goal','connector','provider','authorization','account','jobs','terminal','query','joint-core'].map(x=>'native-grouped-business-unqualified:'+x)])
// Only fixed, source-defined bind check labels are qualification diagnostics.
const selectedBindPhases=[
 'initial','product-roster','product-root','product-dependencies','product-dependency-order',
 'agents','agents-owner','agents-fiber','schedule','schedule-child','schedule-fiber',
 'settings','settings-identity','settings-root','settings-roster','settings-sources','settings-fiber','settings-effects',
 'web-command','web-command-permits','web-command-provisions','web-command-instances','web-command-sources','web-command-tools','web-command-tool-capture','web-command-provider-names','web-command-provider-capture','web-command-leaf-roster','web-command-remainder-roster','web-command-leaf-capture','web-command-web-owner',
 'session','session-provisions','session-agent-witness-count','session-agent-witness','session-permits','session-dependents','session-modules','session-skill-owner','session-feedback-provision','session-upload-resolver','session-connection','session-routes',
 ...['session-controller','session-upload','session-feedback','session-export','session-commands'].flatMap(name=>[name,...['roster','effects','children','services'].map(check=>name+'-'+check)]),
 'preset','preset-sources','preset-owner','preset-declaration','preset-generation','preset-tree','preset-overlap','model',
 'autonomous','autonomous-provisions','autonomous-loader','autonomous-hmr-child','autonomous-hmr-child-provision','autonomous-hmr-child-effects','autonomous-module-child','autonomous-dependents','autonomous-otel','autonomous-ui-deliverables','autonomous-workspace-changes','autonomous-spill-local','autonomous-client-hmr','autonomous-modules',
 'final-transport-bind','final-transport-panel-provision','final-transport-gateway-provision','final-transport-device-provision','final-transport-panel-child','final-transport-gateway-children','final-transport-gateway-deps','autonomous-pair-enterprise-update-qualification','autonomous-api-remotes','autonomous-typert-gateway','autonomous-device-hub','connection-compatibility-peer','final'
]
const modelBindStages=['permits','provision','root-identity','title-source','auxiliary-sources','auxiliary-leaves','auxiliary-slot-roster','provider-source-roster','provider-flow-roster','earlier-model-consumers','llm-dependency-roster','default-permission-dependents','service-roster','canonical-provider-preview-absent','canonical-provider-exact-provisions','account-permits','account-prior-consumers','account-dependency-roster','connector-dependency-roster','account-flow-roster','connector-source-roster','final-publisher-permits','final-action-kind-roster','final-manager-origin','final-functional-owner-roster','final-manager-dependency-roster','final-human-dependency-roster','final-physical-owner-contract']
const drainBindReasons=new Set([...selectedBindPhases.map(x=>'native-selected-bind:'+x),...modelBindStages.map(x=>'native-model-bind:'+x)])
const drainNamedBindReasons=new Set(['invalid-scope','invalid-root','native-owner-roster','owner-roster','native-lifecycle-busy'])
const drainReasonPrefixes=new Set(['native-model-owner-busy','native-session-controller-owner-busy','native-command-web-owner-busy','native-command-web-registration-source-unqualified','native-connector-owner-busy','native-authorization-owner-busy','native-account-owner-busy','native-terminal-owner-busy'])
const missingProductOwners=new Set(['pairSkillCenter','pairKbLiteOwner','meetingNotes','pairDocumentProcessing','pairDocumentRuntime',...['pairSkillCenter','pairKbLiteOwner','meetingNotes','pairDocumentProcessing','pairDocumentRuntime'].map(x=>x+':configured-owner'),'unexpected-separate-kc-owner','document-runtime-owner-conflict','skill-mcp-host-owner','overlapping-product-owner'])
export function qualificationNativeDrainDiagnostic(value){
 if(!value||!drainPhases.has(value.phase)||!Number.isSafeInteger(value.elapsedMs)||value.elapsedMs<0||value.elapsedMs>20*60_000)return undefined
 const result={phase:value.phase,elapsedMs:value.elapsedMs}
 if(drainOwners.has(value.owner))result.owner=value.owner
 if(typeof value.kind==='string')result.kind=drainKinds.has(value.kind)?value.kind:'unclassified'
 if(typeof value.reason==='string'){
  const [prefix,owner,...rest]=value.reason.length<=128?value.reason.split(':'):[]
  result.reason=drainReasons.has(value.reason)||terminalDrainPhases.has(value.phase)&&drainTerminalReasons.has(value.reason)||['grouped-prepared','grouped-commit'].includes(value.phase)&&drainBindReasons.has(value.reason)||value.phase==='grouped-bind-owner-refused'&&drainNamedBindReasons.has(value.reason)||rest.length===0&&drainReasonPrefixes.has(prefix)&&drainOwners.has(owner)?value.reason:'unclassified'
 }
 if(typeof value.reopened==='boolean')result.reopened=value.reopened
 if(typeof value.irreversible==='boolean')result.irreversible=value.irreversible
 if(Array.isArray(value.missing)){const missing=value.missing.slice(0,32).filter(x=>missingProductOwners.has(x));if(missing.length)result.missing=[...new Set(missing)].slice(0,16)}
 return Object.freeze(result)
}
// Separate finite budgets keep early roster diagnostics from hiding the
// terminal native-owner result. Only the parent may originate its own stop
// observations. Same exact projection, de-duplication and caps at every hop.
export function createQualificationNativeDrainTrace({parentOutcomes=false}={}){
 const seen=[new Set(),new Set(),new Set()],limits=[128,128,4]
 return value=>{
  const diagnostic=qualificationNativeDrainDiagnostic(value)
  if(!diagnostic||Object.keys(diagnostic).join('|')!==Object.keys(value).join('|')||!Object.keys(diagnostic).every(key=>key==='missing'?Array.isArray(value.missing)&&value.missing.length===diagnostic.missing.length&&diagnostic.missing.every((name,i)=>name===value.missing[i]):diagnostic[key]===value[key]))return undefined
  const category=parentDrainPhases.has(diagnostic.phase)?2:terminalDrainPhases.has(diagnostic.phase)?1:0
  if(category===2&&!parentOutcomes)return undefined
  const bucket=seen[category],stable=JSON.stringify({...diagnostic,elapsedMs:0})
  if(bucket.size>=limits[category]||bucket.has(stable))return undefined
  bucket.add(stable);return diagnostic
 }
}
const observeDrain=(observe,phase,owner,receipt)=>{try{observe?.(phase,owner,receipt)}catch{/* observation only */}}
const joinedSelectionAuthority=Symbol('private-native-joined-selection')
// One transient claim on the exact existing native root, not a new
// registry of plugin lifetimes or a global platform permit. Only the verified
// child launcher binds its actual root and sealed writer before user arm.
let windowsUpdateRoot
const nativeOriginal=x=>x?.[Symbol.for('cordis.original')]??x
export function bindWindowsNativeUpdateRoot(ctx,scope,writer){
 const root=nativeOriginal(ctx?.fiber),profile=nativeOriginal(ctx?.get('profileContext')),loader=nativeOriginal(ctx?.get('loader'))
 demand(process.platform==='win32'&&process.arch==='x64'&&process.connected&&!windowsUpdateRoot&&root?.uid===0&&root.runtime===null&&profile&&loader&&
   scope?.kind==='pair-canonical-windows-root-qualification'&&scope.profileDir===profile.dir&&typeof scope.active==='function'&&typeof scope.verify==='function'&&scope.active(ctx)===true)
 requireWindowsUpdateRevisionPublication(writer,profile.home)
 windowsUpdateRoot=Object.freeze({ctx:nativeOriginal(ctx),root,profile,loader,scope,writer})
}
export function windowsNativeUpdateRootMatches(ctx,scope){
 try{
  const rootCtx=ctx?.[Symbol.for('cordis.root')]??ctx,admitted=windowsUpdateRoot
  if(process.platform!=='win32'||process.arch!=='x64'||!process.connected||!admitted||scope!==undefined&&scope!==admitted.scope)return false
  if(nativeOriginal(rootCtx)!==admitted.ctx||nativeOriginal(rootCtx.fiber)!==admitted.root||admitted.root.uid!==0||
      nativeOriginal(rootCtx.get('profileContext'))!==admitted.profile||nativeOriginal(rootCtx.get('loader'))!==admitted.loader||!admitted.scope.active(rootCtx))return false
  requireWindowsUpdateRevisionPublication(admitted.writer,admitted.profile.home);return true
 }catch{return false}
}
const nativeQualificationPlatform=ctx=>process.platform==='darwin'&&process.arch==='arm64'||windowsNativeUpdateRootMatches(ctx)
/** A trusted installation-scoped qualification participant; host supplies
 * exactly identified owner instances and checks the admitted inventory.
 * This is deliberately not exposed via HTTP/plugin registration. */
export function scopedNativeUpdateParticipant({expected,observe,owners,qualificationOnly,scope}){
 demand(qualificationOnly===true&&process.platform==='darwin'&&process.arch==='arm64'&&scope==='meeting-native-owner')
 const clean=rows=>rows.map(x=>({id:x.id,capability:x.capability,instance:x.instance})).sort((a,b)=>a.id.localeCompare(b.id))
 const admitted=clean(expected);demand(admitted.length>0&&admitted.every(x=>typeof x.id==='string'&&typeof x.capability==='string'&&x.instance&&typeof x.instance==='object'))
 demand(new Set(admitted.map(x=>x.id)).size===admitted.length)
 demand(admitted.length===1&&admitted[0].id==='meeting-notes'&&admitted[0].capability==='meeting-owner-stop-v1')
 const selected=Object.freeze(owners.map(x=>Object.freeze({...x})))
 demand(selected.every(x=>typeof x.fence==='function'))
 // Compare instance identity, not deep equality of plugin-provided data.
 const same=rows=>{const current=clean(rows);return current.length===admitted.length&&current.every((x,i)=>x.id===admitted[i].id&&x.capability===admitted[i].capability&&x.instance===admitted[i].instance)}
 demand(same(selected)&&same(observe()))
 let used=false
 return Object.freeze({id:'meeting-native-owner-cohort',fence(){
  demand(!used&&same(observe()));used=true
  const epoch=randomUUID(),permits=[];let drained,retired=false
  const reopen=()=>{const failures=[];for(const row of [...permits].reverse())try{row.permit.reopen()}catch(e){failures.push(e)}
   retired=true;if(failures.length)throw new AggregateError(failures,'PAIR_UPDATE_NATIVE_REOPEN_UNCONFIRMED')}
  try{
   // All owner fences close synchronously, before any drain awaits.
   for(const owner of [...selected].sort((a,b)=>a.id.localeCompare(b.id))){
    const permit=owner.fence();permits.push({id:owner.id,permit})
    demand(uuid(permit.epoch)&&typeof permit.drain==='function'&&typeof permit.reopen==='function'&&typeof permit.confirmDisposed==='function')
   }
   demand(same(observe()))
  }catch(e){reopen();throw e}
  return Object.freeze({epoch,async drain(signal){
   demand(!retired);signal.throwIfAborted()
   const receipts=[]
   for(const row of permits){const digest=await row.permit.drain(signal);signal.throwIfAborted();demand(hex(digest));receipts.push([row.id,row.permit.epoch,digest])}
   demand(same(observe()));drained=hash([epoch,receipts]);return drained
  },reopen,async confirmDisposed(signal){
   demand(!retired&&hex(drained));const receipts=[]
   for(const row of permits){const digest=await row.permit.confirmDisposed(signal);signal.throwIfAborted();demand(hex(digest));receipts.push([row.id,row.permit.epoch,digest])}
   retired=true;return hash([epoch,drained,receipts])
  }})
 }})
}
/** Actual current standard product native owner cohort; exact owner identity,
 * synchronous gate, reversible durable drain. No synthetic service registry.
 * Caller is the same original profile owner at the trusted Carrier fence. */
export function captureNativeProductUpdateOwners(ctx,originalSymbol){
 const orig=x=>x?.[originalSymbol]??x,profile=orig(ctx.get('profileContext')),reflect=orig(ctx.reflect),root=orig(ctx.fiber)
 const required=['pairSkillCenter','pairKbLiteOwner','meetingNotes','pairDocumentProcessing'],companion='pairDocumentRuntime'
 const readRows=()=>Reflect.ownKeys(reflect.store).map(k=>reflect.store[k])
 const registry=()=>[...ctx.registry.values()].flatMap(runtime=>[...runtime.fibers]).map(orig)
 const descendant=(fiber,owner)=>{const seen=new Set();for(let f=fiber;f&&!seen.has(f);f=orig(f.parent?.fiber)){if(f===owner)return true;if(f.uid===0)return false;seen.add(f)}return false}
 const rows=readRows(),missing=[],bound=[]
 for(const name of [...required,companion]){
  const actual=rows.filter(r=>r.name===name),instance=orig(ctx.get(name))
  if(actual.length!==1||!instance||orig(actual[0].value)!==instance||required.includes(name)&&typeof instance.fenceForUpdate!=='function'){missing.push(name);continue}
  const fiber=orig(actual[0].ctx.fiber),entry=orig(fiber.entry),owner=orig(entry?.fiber?.ctx.fiber)
  if(!owner||owner.uid===null||!descendant(fiber,owner)){missing.push(name+':configured-owner');continue}
  bound.push({name,row:actual[0],instance,fiber,uid:fiber.uid,root:owner,entry,rootUid:owner.uid})
 }
 if(ctx.get('pairKcOwned')!==undefined||rows.some(r=>r.name==='pairKcOwned'))missing.push('unexpected-separate-kc-owner')
 const doc=bound.find(x=>x.name==='pairDocumentProcessing'),runtime=bound.find(x=>x.name===companion)
 if(doc&&runtime&&doc.root!==runtime.root)missing.push('document-runtime-owner-conflict')
 const actors=bound.filter(x=>required.includes(x.name)),groups=actors.map(x=>({...x,fibers:registry().filter(f=>descendant(f,x.root)),companions:bound.filter(y=>y!==x&&y.root===x.root)}))
 // SkillCenter owns a real separate isolated McpClientHost on its exact
 // configured native fiber. It is NOT the root-visible mcpManager host.
 // Capture that particular original provision and its own isolation context.
 const skill=groups.find(x=>x.name==='pairSkillCenter'),mcpRows=rows.filter(row=>row.name==='mcpClientHost'),rootMcp=orig(ctx.get('mcpClientHost'))
 const mainMcp=mcpRows.find(row=>orig(row.value)===rootMcp),skillMcp=mcpRows.find(row=>skill&&orig(row.ctx.fiber)===skill.fiber&&row!==mainMcp)
 const skillMcpLive=()=>!!(skill&&skillMcp&&mainMcp&&skillMcp.isolate!==mainMcp.isolate&&readRows().includes(skillMcp)&&orig(skillMcp.ctx.fiber)===skill.fiber&&skill.fiber.uid===skill.uid&&orig(skillMcp.ctx.get('mcpClientHost',false))===orig(skillMcp.value)&&skillMcp.ctx.reflect._getImpl('mcpClientHost',false)===skillMcp)
 const skillMcpGone=()=>!!(skillMcp&&!readRows().includes(skillMcp)&&skillMcp.ctx.get('mcpClientHost',false)===undefined)
 if(skill&&(mcpRows.length!==2||!rootMcp||!mainMcp||orig(mainMcp.ctx.fiber)===skill.fiber||!skillMcpLive()))missing.push('skill-mcp-host-owner')
 const ownsSkillMcpProvision=row=>row===skillMcp&&skillMcpLive()
 if(new Set(groups.map(x=>x.root)).size!==groups.length||new Set(groups.flatMap(x=>x.fibers)).size!==groups.reduce((n,x)=>n+x.fibers.length,0))missing.push('overlapping-product-owner')
 const current=(retired=new Map())=>orig(ctx.fiber)===root&&root.uid===0&&orig(ctx.get('profileContext'))===profile&&orig(ctx.reflect)===reflect&&bound.every(x=>{
  if(retired.has(x.root))return ctx.get(x.name)===undefined&&!readRows().includes(x.row)&&x.root.uid===null
  return readRows().includes(x.row)&&orig(ctx.get(x.name))===x.instance&&orig(x.row.ctx.fiber)===x.fiber&&x.fiber.uid===x.uid&&x.root.uid===x.rootUid&&orig(x.root.entry)===x.entry
 })&&ctx.get('pairKcOwned')===undefined&&(!skill||(retired.has(skill.root)?skillMcpGone():skillMcpLive()))
 // Cordis FiberState.ACTIVE is 2 (const enum in the pinned native fiber source).
 // Strict ctx.get(name) already proves provider ACTIVE; its distinct
 // configured ancestor may retain its UID while loading/unloading/failed.
 // Record both actual raw fiber states before advertising readiness.
 const activeOwner=x=>x.fiber.state===2&&x.root.state===2
 return Object.freeze({ownsSkillMcpProvision,readiness(){return Object.freeze({
  ready:missing.length===0&&current()&&bound.every(activeOwner),
  missingKb:missing.some(name=>name==='pairKbLiteOwner'||name==='pairKbLiteOwner:configured-owner')||bound.some(x=>x.name==='pairKbLiteOwner'&&!activeOwner(x)),
 })},fence(observe){
  observeDrain(observe,'product-roster')
  if(missing.length||!current())return Object.freeze({blocked:true,reopened:true,reason:'native-product-owner-roster-unqualified',missing:Object.freeze([...missing])})
  const permits=[],retired=new Map(),drained=new Map();let reopened=false
  const valid=()=>!reopened&&current(retired)&&permits.every(x=>{if(retired.has(x.root))return true;const ok=x.permit.valid()===true;if(!ok)observeDrain(observe,'product-owner-invalid',x.name);return ok})
  const quiet=()=>valid()&&permits.every(x=>{if(retired.has(x.root))return true;const ok=x.permit.quiet()===true;if(!ok)observeDrain(observe,'product-owner-not-quiet',x.name);return ok})
  const reopen=()=>{demand(!retired.size&&valid());for(const x of [...permits].reverse())x.permit.reopen();reopened=true}
  const gate=()=>Object.freeze({blocked:false,valid,quiet,reopen,ownsSkillMcpProvision,scopes:Object.freeze([...permits]),allDrained:()=>quiet()&&drained.size===required.length,
   async drain(signal){demand(quiet()&&permits.length===required.length);const evidence=[];for(const x of permits){observeDrain(observe,'product-drain-before',x.name);signal.throwIfAborted();observeDrain(observe,'product-drain',x.name);const digest=await x.permit.drain(signal);signal.throwIfAborted();observeDrain(observe,'product-drain-after',x.name);demand(hex(digest)&&quiet());drained.set(x.root,digest);evidence.push([x.name,x.permit.epoch,digest])}return hash(evidence)},
   async confirmRetired(scope,signal){demand(permits.includes(scope)&&drained.has(scope.root)&&!retired.has(scope.root)&&scope.root.uid===null&&scope.fibers.every(f=>f.uid===null)&&[scope,...scope.companions].every(x=>ctx.get(x.name)===undefined&&!readRows().includes(x.row))&&(scope.name!=='pairSkillCenter'||skillMcpGone()));signal.throwIfAborted();const digest=await scope.permit.confirmDisposed(signal);signal.throwIfAborted();demand(hex(digest));retired.set(scope.root,digest);demand(valid());return digest},
   retiredReceipts:()=>Object.freeze(permits.map(x=>[x.name,retired.get(x.root)])),allRetired:()=>valid()&&retired.size===required.length})
  try{
   // Exact native consumers first. A busy owner refuses without yielding
   // before any accepted descendant needs a later provider fence.
   for(const actor of groups){observeDrain(observe,'product-fence',actor.name);const permit=actor.instance.fenceForUpdate();permits.push({...actor,permit});demand(uuid(permit.epoch)&&typeof permit.valid==='function'&&typeof permit.quiet==='function'&&typeof permit.drain==='function'&&typeof permit.reopen==='function'&&typeof permit.confirmDisposed==='function');observeDrain(observe,'product-quiet',actor.name);if(!quiet())return gate()}
   demand(quiet())
  }catch{try{if(permits.length&&valid())reopen()}catch{}return Object.freeze({blocked:true,reopened:false,reason:'native-product-owner-admission-unknown'})}
  return gate()
 }})
}

/** Actual PAIR host still lacks comprehensive Loader/native owner gates; do
 * not turn a complete-looking caller list or one real plugin into a permit. */
export function nativeProfileUpdateAdmissionStatus(ctx){
 const loader=ctx?.get('loader')
 if(!loader)return Object.freeze({supported:false,reason:'loader-unavailable'})
 // A known individual service is not authority for its native dependencies
 // or the Loader's other writers. Even if only it looks busy, refuse.
 return Object.freeze({supported:false,reason:'native-loader-and-other-owner-gates-unqualified',meetingCapabilityPresent:typeof ctx.get('meetingNotes')?.fenceForUpdate==='function'})
}
export function resolveNativeProfileUpdateParticipant(ctx,binding,canonicalScope){
 nativeProfileUpdateAdmissionStatus(ctx)
 // Only this trusted inherited owner request may consume the current native
 // panel arm. The old panel preview or already committed scoped receipt is
 // never a participant. Unknown ordinary product roots still fail closed.
 if(process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION!== '1'||!binding||process.platform==='win32'&&!windowsNativeUpdateRootMatches(ctx,canonicalScope))return undefined
 const original=Symbol.for('cordis.original'),orig=x=>x?.[original]??x
 const root=orig(ctx?.fiber),handoff=orig(ctx?.get('pairPlannedUpdateQualification'))
 if(!root||root.uid!==0||root.runtime!==null||typeof handoff?.claimNativeCarrierParticipant!=='function')return undefined
 return handoff.claimNativeCarrierParticipant(binding,ctx,canonicalScope)
}

/** Reversible *admission-only* qualification of exact native core owner scope.
 * There is intentionally no drain/disposal permit, no process-stop result.
 * Caller supplies actual resolved native service instances from a pinned
 * isolated profile. Busy snapshots are rolled back synchronously before any
 * admitted continuation can resume on the microtask queue. */
export function fenceCoreAdmissionQualification({ctx,expected,originalSymbol,qualificationOnly,qualificationClose=false}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx))
 const names=['agents','agentLoop','sessions','sessionPersistence']
 demand(typeof originalSymbol==='symbol')
 const original=x=>x?.[originalSymbol]??x
 const actual=names.map(name=>({name,instance:ctx.get(name)}))
 demand(actual.every((x,i)=>x.instance&&x.name===expected[i]?.name&&original(x.instance)===expected[i]?.instance&&typeof x.instance.fenceForUpdate==='function')&&expected.length===names.length)
 const permits=[];let reopened=false
 const reopen=()=>{
  demand(!reopened);reopened=true
  const failures=[];for(const p of [...permits].reverse())try{p.reopen()}catch(e){failures.push(e)}
  if(failures.length)throw new AggregateError(failures,'PAIR_CORE_UPDATE_REOPEN_UNCONFIRMED')
 }
 try{
  for(const owner of actual)permits.push(owner.instance.fenceForUpdate())
  const identities=permits.map(p=>[...p.ids].sort())
  const ids=identities[0]
  const same=identities.every(x=>x.length===ids.length&&x.every((id,i)=>id===ids[i]))&&new Set(ids).size===ids.length
  const registry=permits[0].agents,factory=permits[1].agents,sessions=permits[2].sessions
  const actualAgents=registry?.length===ids.length&&factory?.length===ids.length&&sessions?.length===ids.length
    &&factory.every(agent=>original(registry.find(x=>x.id===agent.id))===original(agent)
      &&original(sessions.find(x=>x.id===agent.id))===original(agent.session))
  const busy=!same||!actualAgents||permits.some(p=>p.busy)
  if(busy){reopen();return Object.freeze({kind:'blocked',reason:'busy-or-unowned-native-core',reopened:true,stopAuthorized:false,installAuthorized:false})}
  const valid=()=>{
   if(reopened)return false
   try{return actual.every(owner=>original(ctx.get(owner.name))===original(owner.instance))&&permits.every(p=>p.valid())}catch{return false}
  }
  let phase='admission',closedGroupConfirm
  const release=()=>{ const wasValid=valid();reopen();if(!wasValid)throw new Error('PAIR_CORE_UPDATE_FENCE_INVALIDATED') }
  // The sole actual writer drain used by named core close and a dependent
  // scope's reversible proof; exact same original actor, binding and fence.
  const prepareNamedWriter=async(check,signal)=>{
   demand(valid()&&ids.length===1);check()
   const id=ids[0],agent=factory[0],session=sessions[0]
   const events=structuredClone(session.snapshotEvents()),queued=agent.inbox.nextStep.concat(agent.inbox.nextTurn).map(x=>x.id)
   const binding=permits[3].bindNamedWriter(id,candidate=>permits[1].matchesWriter(id,candidate))
   demand(valid());check()
   demand(typeof permits[2].flushNamed==='function');demand(await permits[2].flushNamed(session))
   demand(valid());check()
   const physical=await binding.drain(events,signal)
   const confirmed=()=>valid()&&JSON.stringify(session.snapshotEvents())===JSON.stringify(events)
   demand(confirmed());check()
   return {id,events,queued,binding,physical,confirmed}
  }
  // A zero core has no writer to close, but still requires the same original
  // four native owners and each owner's actual current empty counters. Never
  // treat caller-supplied empty IDs as native storage or lifecycle evidence.
  const confirmEmpty=()=>valid()&&ids.length===0&&permits.every(p=>typeof p.confirmEmpty==='function'&&p.confirmEmpty()===true)&&valid()
  const groupValid=prefix=>{
   if(reopened)return false
   try{return actual.every(owner=>original(ctx.get(owner.name))===original(owner.instance))
     &&permits.every(p=>typeof p.confirmRemaining==='function'&&p.confirmRemaining(prefix)===true)}catch{return false}
  }
  // Same four original owners and per-writer physical binding. All group
  // identities and logical snapshots are captured BEFORE any named flush.
  const prepareGroup=async(check,signal,retired,observePhysical)=>{
   demand(ids.length>1&&groupValid(retired));check()
   const rows=ids.map(id=>{
    const agent=factory.find(a=>a.id===id),session=sessions.find(x=>x.id===id)
    demand(agent&&session)
    const events=structuredClone(session.snapshotEvents()),queued=agent.inbox.nextStep.concat(agent.inbox.nextTurn).map(x=>x.id)
    const binding=permits[3].bindNamedWriter(id,candidate=>permits[1].matchesWriter(id,candidate),()=>retired)
    const logical=()=>JSON.stringify(session.snapshotEvents())===JSON.stringify(events)
      &&JSON.stringify(agent.inbox.nextStep.concat(agent.inbox.nextTurn).map(x=>x.id))===JSON.stringify(queued)
    return {id,session,events,queued,binding,logical,physical:undefined}
   })
   const logicalGroup=()=>groupValid(retired)&&rows.every(r=>retired.includes(r.id)||r.logical())
   demand(logicalGroup());check()
   for(const row of rows){
    demand(logicalGroup());check();observePhysical(true)
    demand(typeof permits[2].flushNamed==='function'&&await permits[2].flushNamed(row.session))
    demand(logicalGroup());check()
    row.physical=await row.binding.drain(row.events,signal)
    observePhysical(false);demand(logicalGroup());check()
   }
   const confirmCurrent=()=>{
    demand(logicalGroup());observePhysical(true)
    for(const row of rows)demand(typeof row.binding.confirmPhysicalCurrent==='function'&&row.binding.confirmPhysicalCurrent()===true)
    observePhysical(false);demand(logicalGroup())
   }
   const confirm=async(check,signal,repair=false)=>{
    demand(logicalGroup());check()
    for(const row of rows){
     demand(logicalGroup());check();observePhysical(true)
     const physical=retired.includes(row.id)?await row.binding.confirmClosed(row.events,signal):await row.binding.confirmDrained(row.events,signal,repair)
     // Only a same original physical receipt is accepted. In dependent
     // explicit repair, the existing bound writer may prove original inode
     // restored with ctime-only change; retain its original authority.
     if(!repair||retired.includes(row.id))demand(JSON.stringify(physical)===JSON.stringify(row.physical))
     observePhysical(false);demand(logicalGroup());check()
    }
    check();confirmCurrent();check()
    return Object.freeze({kind:'confirmed-native-core-group',ids:Object.freeze([...ids])})
   }
   return {rows,logicalGroup,confirm,confirmCurrent}
  }
  let jointPrepared
  const prepareDependentScope=async(check,signal,joint=false,currentProductIds)=>{
   demand(qualificationClose===true&&phase==='admission'&&!jointPrepared)
   if(joint)demand(ids.length===2||currentProductIds===ids&&ids.length===3)
   if(ids.length===0){
    signal.throwIfAborted();demand(confirmEmpty());check()
    return Object.freeze({valid:confirmEmpty,confirm:async(check,signal)=>{
     signal.throwIfAborted();demand(confirmEmpty());check()
     return Object.freeze({kind:'confirmed-empty-native-core',ids:Object.freeze([])})
    }})
   }
   if(ids.length>1){
    let uncertain=false
    try{
     const retired=[],group=await prepareGroup(check,signal,retired,value=>{uncertain=value})
     if(joint)jointPrepared={group,retired}
     return Object.freeze({valid:group.logicalGroup,confirm:group.confirm,confirmCurrent:group.confirmCurrent})
    }catch(error){if(uncertain&&valid())phase='repair-needed';throw error}
   }
   const proof=await prepareNamedWriter(check,signal)
   const confirm = async(check,signal,repair=false)=>{
    demand(proof.confirmed());check()
    demand(typeof proof.binding.confirmDrained==='function')
    const physical=await proof.binding.confirmDrained(proof.events,signal,repair)
    demand(proof.confirmed());check()
    return physical
   }
   return Object.freeze({valid:proof.confirmed,confirm})
  }
  const closeNamed=async (timeoutMs,retirement)=>{
   demand(qualificationClose===true&&phase==='admission'&&Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
   demand(Boolean(jointPrepared)===(retirement?.jointPrepared===true))
   phase='preparing';const deadline=retirement?.jointPrepared===true?retirement.deadline:performance.now()+timeoutMs,controller=new AbortController()
   const timer=setTimeout(()=>controller.abort(),retirement?.jointPrepared===true?Math.max(0,Math.ceil(deadline-performance.now())):timeoutMs)
   const check=()=>{if(performance.now()>=deadline||controller.signal.aborted)throw new Error('PAIR_CORE_UPDATE_CLOSE_DEADLINE')}
   const same=()=>actual.every(owner=>original(ctx.get(owner.name))===original(owner.instance))
   let groupPhysicalUncertain=false
   try{
    if(ids.length===0){
     demand(confirmEmpty());check()
     const receipt=Object.freeze({kind:'closed-empty-core-qualification',ids:Object.freeze([]),stopAuthorized:false,installAuthorized:false})
     // There is no native teardown or writer release to perform. Retain the
     // existing four gates, re-observe their actual empty ownership and check
     // the full elapsed budget before sealing the scoped qualification.
     demand(confirmEmpty());check();phase='closed';return receipt
    }
    if(ids.length>1){
     demand(typeof permits[1].closeNextNamed==='function')
     if(retirement)demand(typeof permits[2].armNamedRetirement==='function')
     let retired,group
     if(retirement?.jointPrepared===true){demand(jointPrepared);({retired,group}=jointPrepared);demand(retired.length===0);await group.confirm(check,controller.signal)}
     else{retired=[];group=await prepareGroup(check,controller.signal,retired,value=>{groupPhysicalUncertain=value})}
     for(const row of group.rows){
      await group.confirm(check,controller.signal)
      demand(group.logicalGroup());check()
      let witness
      const closeOwner=()=>permits[1].closeNextNamed(row.id,()=>{
       demand(group.logicalGroup());check();group.confirmCurrent();check()
       if(retirement){demand(retirement.valid());check();group.confirmCurrent();check()}
       if(phase==='preparing')phase='closing'
       else demand(phase==='closing')
       if(retirement){witness=permits[2].armNamedRetirement(row.session);retirement.begin(row.session,witness.consume);check()}
      })
      if(retirement?.aroundOwnerClose)await retirement.aroundOwnerClose(row.id,closeOwner)
      else await closeOwner()
      if(retirement)demand(witness?.finish()===true&&retirement.finish(row.session)===true)
      if(retirement?.after){
       let abort;try{
        const canceled=new Promise((_,reject)=>{abort=()=>reject(Error('PAIR_CORE_UPDATE_CLOSE_DEADLINE'));controller.signal.addEventListener('abort',abort,{once:true});if(controller.signal.aborted)abort()})
        demand(await Promise.race([retirement.after(),canceled])===true);check()
       }finally{if(abort)controller.signal.removeEventListener('abort',abort)}
      }
      retired.push(row.id)
      demand(group.logicalGroup());check()
      await group.confirm(check,controller.signal)
     }
     demand(group.logicalGroup()&&retired.length===ids.length)
     const writers=group.rows.map(row=>Object.freeze({id:row.id,queued:Object.freeze(row.queued),eventDigest:hash(row.events),physical:row.physical}))
     const receipt=Object.freeze({kind:'closed-core-group-qualification',ids:Object.freeze(ids),writers:Object.freeze(writers),stopAuthorized:false,installAuthorized:false})
     demand(group.logicalGroup());check();group.confirmCurrent();check();closedGroupConfirm=()=>{group.confirmCurrent();return group.logicalGroup()};phase='closed';return receipt
    }
    demand(retirement===undefined)
    const {id,events,queued,binding}=await prepareNamedWriter(check,controller.signal)
    // Factory performs its own final synchronous exact-lifetime checks. The
    // callback is invoked at its actual private teardown entry, not before
    // those checks; elapsed preparation still reopens the same old cohort.
    await permits[1].closeNamed(()=>{demand(valid());check();phase='closing'})
    demand(same()&&permits[0].confirmNamedClosed()&&permits[2].confirmNamedClosed());check()
    const confirmed=await binding.confirmClosed(events,controller.signal)
    demand(same()&&permits[0].confirmNamedClosed()&&permits[2].confirmNamedClosed())
    const receipt=Object.freeze({kind:'closed-core-qualification',id,queued:Object.freeze(queued),eventDigest:hash(events),physical:confirmed,stopAuthorized:false,installAuthorized:false})
    // Hash/serialization and all other synchronous receipt work count toward
    // the same budget; a queued timer cannot preempt synchronous work.
    check();phase='closed'
    return receipt
   }catch(e){
    if(phase==='closing'||retirement?.jointPrepared===true){phase='unknown';return Object.freeze({kind:'unknown-core-closure',reason:controller.signal.aborted||performance.now()>=deadline?'deadline':'named-close-unconfirmed',stopAuthorized:false,installAuthorized:false})}
    if(ids.length>1&&retirement?.physicalHealthy&&valid()&&retirement.physicalHealthy()!==true){
     phase='repair-needed';return Object.freeze({kind:'blocked',reason:'projection-physical-unconfirmed',reopened:false,stopAuthorized:false,installAuthorized:false})
    }
    if(ids.length>1&&groupPhysicalUncertain&&valid()){
     phase='repair-needed'
     return Object.freeze({kind:'blocked',reason:'group-core-physical-repair-needed',reopened:false,repairRequired:true,stopAuthorized:false,installAuthorized:false})
    }
    phase='refused'
    // Reopen only if the exact original cohort still exists and no irreversible action began.
    if(!valid()){phase='unknown';return Object.freeze({kind:'unknown-core-closure',reason:'owner-withdrawn',stopAuthorized:false,installAuthorized:false})}
    try{release()}catch{phase='unknown';return Object.freeze({kind:'unknown-core-closure',reason:'reopen-unconfirmed',stopAuthorized:false,installAuthorized:false})}
    return Object.freeze({kind:'blocked',reason:controller.signal.aborted||performance.now()>=deadline?'deadline':'named-drain-unconfirmed',reopened:true,stopAuthorized:false,installAuthorized:false})
   }finally{clearTimeout(timer)}
  }
  return Object.freeze({get kind(){return phase==='admission'?(valid()?'fenced-core-qualification':'invalidated-core-qualification'):phase==='closed'&&ids.length===0&&!confirmEmpty()?'invalidated-core-qualification':phase},ids:Object.freeze(ids),reopen(){demand(phase==='admission');release()},
   ...(qualificationClose===true?{closeNamed,prepareDependentScope,...(typeof permits[1].lifecycleWitnesses==='function'?{lifecycleWitnesses(){
    demand(valid());const rows=permits[1].lifecycleWitnesses();demand(Array.isArray(rows)&&rows.length===ids.length&&new Set(rows.map(row=>row.id)).size===ids.length&&new Set(rows.map(row=>row.effect)).size===ids.length)
    demand(rows.every(row=>ids.includes(row.id)&&original(row.agent)===original(factory.find(agent=>agent.id===row.id))&&row.owner&&typeof row.effect==='function'&&[...row.owner._disposables].includes(row.effect)));return rows
   }}:{}),confirmRetired(){try{return phase==='closed'&&closedGroupConfirm?.()===true}catch{return false}}}:{}),stopAuthorized:false,installAuthorized:false})
 }catch(error){
  if(!reopened)reopen()
  throw error
 }
}

/** Exact actual native LocalJobRegistry scoped participant, never a global
 * stop authorization. Retained terminal rows are user-visible memory, not
 * durable output, and are never silently discarded to achieve readiness. */
export function fenceJobsAdmissionQualification({ctx,expected,originalSymbol,qualificationOnly}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 const orig=x=>x?.[originalSymbol]??x,owner=ctx.get('jobs')
 demand(owner&&orig(owner)===expected&&typeof owner.fenceForUpdate==='function')
 const permit=owner.fenceForUpdate()
 if(permit.busy){permit.reopen();return Object.freeze({kind:'blocked',reason:'retained-or-unresolved-native-jobs',reopened:true,stopAuthorized:false,installAuthorized:false})}
 let phase='admission'
 const same=()=>orig(ctx.get('jobs'))===expected
 const valid=()=>{try{return phase==='admission'&&same()&&permit.valid()}catch{return false}}
 const closeNamed=async timeoutMs=>{
  demand(phase==='admission'&&Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
  const deadline=performance.now()+timeoutMs,check=()=>{if(performance.now()>=deadline)throw Error('PAIR_JOBS_UPDATE_DEADLINE')}
  try{
   demand(valid());check()
   const result=await permit.closeNamed(()=>{demand(valid());check();phase='closing'})
   demand(same()&&permit.confirmClosed()&&result.retainedRecords===0)
   const receipt=Object.freeze({kind:'closed-jobs-qualification',...result,stopAuthorized:false,installAuthorized:false})
   check();phase='closed';return receipt
  }catch(error){
   const late=performance.now()>=deadline
   if(phase==='closing'||!valid()){phase='unknown';return Object.freeze({kind:'unknown-jobs-closure',reason:late?'deadline':'native-jobs-close-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   try{permit.reopen()}catch{phase='unknown';return Object.freeze({kind:'unknown-jobs-closure',reason:'reopen-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   phase='refused';return Object.freeze({kind:'blocked',reason:late?'deadline':'native-jobs-close-unqualified',reopened:true,stopAuthorized:false,installAuthorized:false})
  }
 }
 return Object.freeze({get kind(){return phase==='admission'?(valid()?'fenced-jobs-qualification':'invalidated-jobs-qualification'):phase},reopen(){
  demand(phase==='admission');const wasValid=valid();permit.reopen();phase='reopened';if(!wasValid)throw Error('PAIR_JOBS_UPDATE_FENCE_INVALIDATED')
 },closeNamed,stopAuthorized:false,installAuthorized:false})
}

/** Reversible exact native schedule scope only, not durable close or host stop. */
export function fenceScheduleAdmissionQualification({ctx,expected,originalSymbol,qualificationOnly,qualificationClose=false,coreExpected}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 const orig=x=>x?.[originalSymbol]??x,owner=ctx.get('schedule')
 demand(owner&&orig(owner)===expected&&typeof owner.fenceForUpdate==='function')
 const p=owner.fenceForUpdate(qualificationClose)
 if(p.busy){p.reopen();return Object.freeze({kind:'blocked',reason:'pending-or-uncertain-native-schedule',reopened:true,stopAuthorized:false,installAuthorized:false})}
 let phase='admission',heldCore,heldDurable,attemptActive=false
 const same=()=>orig(ctx.get('schedule'))===expected
 const valid=()=>{try{return phase==='admission'&&same()&&p.valid()}catch{return false}}
 const reopen=()=>{demand(phase==='admission');const wasValid=valid();p.reopen();phase='reopened';if(!wasValid)throw Error('PAIR_SCHEDULE_UPDATE_FENCE_INVALIDATED')}
 const closeNamed=async timeoutMs=>{
  demand(qualificationClose===true&&phase==='admission'&&!attemptActive&&Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
  attemptActive=true
  const deadline=performance.now()+timeoutMs,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs)
  const check=()=>{if(controller.signal.aborted||performance.now()>=deadline)throw Error('PAIR_SCHEDULE_UPDATE_DEADLINE')}
  let core,durable,physicalUncertain=false
  try{
   demand(valid());check()
   core=fenceCoreAdmissionQualification({ctx,expected:coreExpected,originalSymbol,qualificationOnly:true,qualificationClose:true})
   demand(core.kind==='fenced-core-qualification');check()
   durable=await core.prepareDependentScope(check,controller.signal)
   demand(valid()&&durable.valid());check()
   const prepared=await p.prepareNamed()
   demand(valid()&&durable.valid());check()
   physicalUncertain=true
   await durable.confirm(check,controller.signal)
   physicalUncertain=false
   demand(valid()&&durable.valid());check()
   await p.closeNamed(()=>{
    demand(valid()&&durable.valid());check()
    if(typeof durable.confirmCurrent==='function'){physicalUncertain=true;durable.confirmCurrent();physicalUncertain=false;check()}
    phase='closing'
   })
   demand(same()&&durable.valid());check()
   const physical=await p.confirmNamedClosed()
   demand(same()&&durable.valid()&&JSON.stringify(prepared)===JSON.stringify(physical));check()
   await durable.confirm(check,controller.signal)
   demand(same()&&durable.valid())
   const receipt=Object.freeze({kind:'closed-schedule-qualification',physical,stopAuthorized:false,installAuthorized:false})
   // All synchronous digest/identity checks and original core reopen must
   // finish inside the same budget before a positive scoped receipt.
   check()
   if(typeof durable.confirmCurrent==='function'){durable.confirmCurrent();check()}
   core.reopen();core=undefined;check();phase='closed';return receipt
  }catch(error){
   const late=controller.signal.aborted||performance.now()>=deadline
   if(phase==='closing'){phase='unknown';return Object.freeze({kind:'unknown-schedule-closure',reason:late?'deadline':'named-close-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   if(physicalUncertain){
    if(valid()&&core?.kind==='fenced-core-qualification'&&durable?.valid()){
     heldCore=core;heldDurable=durable;phase='repair-needed'
     return Object.freeze({kind:'blocked',reason:'core-physical-repair-needed',reopened:false,repairRequired:true,stopAuthorized:false,installAuthorized:false})
    }
    phase='unknown';return Object.freeze({kind:'unknown-schedule-closure',reason:'core-physical-reconfirmation-unconfirmed',stopAuthorized:false,installAuthorized:false})
   }
   let coreReopened=true
   if(core?.kind==='fenced-core-qualification'){try{core.reopen()}catch{coreReopened=false}}
   else if(core&&core.kind!=='blocked')coreReopened=false
   if(phase==='closing'||!valid()||!coreReopened){phase='unknown';return Object.freeze({kind:'unknown-schedule-closure',reason:late?'deadline':'named-close-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   try{reopen()}catch{phase='unknown';return Object.freeze({kind:'unknown-schedule-closure',reason:'reopen-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   return Object.freeze({kind:'blocked',reason:late?'deadline':'named-drain-unconfirmed',reopened:true,stopAuthorized:false,installAuthorized:false})
  }finally{attemptActive=false;clearTimeout(timer)}
 }
 // Explicit attempt to release both still-live scopes only after canonical
 // original physical receipt is restored. No automatic retry or retirement.
 const reopenAfterRepair=async timeoutMs=>{
  demand(qualificationClose===true&&phase==='repair-needed'&&!attemptActive&&Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
  attemptActive=true
  const deadline=performance.now()+timeoutMs,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs)
  const check=()=>{if(controller.signal.aborted||performance.now()>=deadline)throw Error('PAIR_SCHEDULE_UPDATE_DEADLINE')}
  const sameLive=()=>{try{return same()&&p.valid()&&heldCore?.kind==='fenced-core-qualification'&&heldDurable?.valid()}catch{return false}}
  try{
   demand(sameLive());check()
   await heldDurable.confirm(check,controller.signal,true)
   demand(sameLive());check()
   if(typeof heldDurable.confirmCurrent==='function'){heldDurable.confirmCurrent();check()}
   phase='releasing'
   heldCore.reopen();check();p.reopen();check()
   heldCore=undefined;heldDurable=undefined;phase='reopened'
   return Object.freeze({kind:'reopened-schedule-qualification',stopAuthorized:false,installAuthorized:false})
  }catch{
   if(phase==='releasing'||!sameLive()){phase='unknown';return Object.freeze({kind:'unknown-schedule-closure',reason:'repair-reopen-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   return Object.freeze({kind:'blocked',reason:'core-physical-repair-needed',reopened:false,repairRequired:true,stopAuthorized:false,installAuthorized:false})
  }finally{attemptActive=false;clearTimeout(timer)}
 }
 return Object.freeze({get kind(){return phase==='admission'?(valid()?'fenced-schedule-qualification':'invalidated-schedule-qualification'):phase},reopen(){demand(!attemptActive);reopen()},
  ...(qualificationClose===true?{closeNamed,reopenAfterRepair}:{}),stopAuthorized:false,installAuthorized:false})
}

/** Exact native primary Workspace owner, reversible admission or explicitly
 * isolated zero-core named domain retirement. No profile stop authority. */
export function fenceWorkspaceAdmissionQualification({ctx,expected,originalSymbol,qualificationOnly,qualificationClose=false,coreExpected}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 const original=x=>x?.[originalSymbol]??x,owner=ctx.get('workspaceRegistry')
 demand(owner&&original(owner)===expected&&typeof owner.fenceForUpdate==='function')
 const permit=owner.fenceForUpdate(qualificationClose)
 if(permit.blocked)return Object.freeze({kind:'blocked',reason:permit.reason,reopened:permit.reopened,stopAuthorized:false,installAuthorized:false})
 let phase='admission',attemptActive=false
 const same=()=>original(ctx.get('workspaceRegistry'))===expected
 const valid=()=>{try{return phase==='admission'&&same()&&permit.valid()}catch{return false}}
 const reopen=()=>{demand(valid());permit.reopen();phase='reopened'}
 const dependenciesAbsent=()=>ctx.get('schedule')===undefined&&ctx.get('sessionProjectionCache')===undefined
 const closeNamed=async timeoutMs=>{
  demand(qualificationClose===true&&phase==='admission'&&!attemptActive&&Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
  attemptActive=true
  const deadline=performance.now()+timeoutMs,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs)
  const check=()=>{if(controller.signal.aborted||performance.now()>=deadline)throw Error('PAIR_WORKSPACE_UPDATE_DEADLINE')}
  let core,durable,uncertain=false,physicalPrepared=false
  const coreValid=()=>core?.kind==='fenced-core-qualification'&&durable?.valid()===true
  const pre=()=>valid()&&dependenciesAbsent()&&coreValid()
  try{
   demand(valid()&&dependenciesAbsent());check()
   core=fenceCoreAdmissionQualification({ctx,expected:coreExpected,originalSymbol,qualificationOnly:true,qualificationClose:true})
   demand(core.kind==='fenced-core-qualification'&&core.ids.length===0);check()
   durable=await core.prepareDependentScope(check,controller.signal)
   demand(pre());check()
   // Unknown authoritative primary state or the initial physical read is not
   // a healthy reversible failure: hold both existing admission fences.
   uncertain=true
   demand(typeof permit.namedHealthy==='function'&&permit.namedHealthy())
   const physical=await permit.prepareNamed()
   demand(pre()&&permit.confirmCurrent());physicalPrepared=true;uncertain=false;check()
   await durable.confirm(check,controller.signal)
   demand(pre());check()
   await permit.closeNamed(()=>{
    demand(pre());uncertain=true;demand(permit.confirmCurrent());uncertain=false;check()
    phase='closing'
   })
   demand(same()&&dependenciesAbsent()&&coreValid());check()
   const confirmed=await permit.confirmNamedClosed()
   demand(same()&&dependenciesAbsent()&&coreValid()&&JSON.stringify(physical)===JSON.stringify(confirmed));check()
   await durable.confirm(check,controller.signal)
   const receipt=Object.freeze({kind:'closed-workspace-qualification',physical,stopAuthorized:false,installAuthorized:false})
   demand(same()&&dependenciesAbsent()&&coreValid()&&permit.confirmClosedCurrent());check()
   // Keep the exact actual core and Workspace gates held. No resumption
   // toward a retired primary domain and no whole-profile receipt.
   phase='closed';return receipt
  }catch{
   const late=controller.signal.aborted||performance.now()>=deadline
   if(phase==='closing'||!valid()){phase='unknown';return Object.freeze({kind:'unknown-workspace-closure',reason:late?'deadline':'native-workspace-close-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   if(uncertain){phase='repair-needed';return Object.freeze({kind:'blocked',reason:'workspace-primary-state-unconfirmed',reopened:false,stopAuthorized:false,installAuthorized:false})}
   // A failure after prepare may itself be physical drift, even if the
   // native close rejected before invoking its final callback.
   if(physicalPrepared&&(!permit.namedHealthy?.()||permit.confirmCurrent?.()!==true)){
    phase='repair-needed';return Object.freeze({kind:'blocked',reason:'workspace-primary-state-unconfirmed',reopened:false,stopAuthorized:false,installAuthorized:false})
   }
   let released=true
   if(core?.kind==='fenced-core-qualification'){try{core.reopen()}catch{released=false}}
   else if(core&&core.kind!=='blocked')released=false
   if(!released){phase='unknown';return Object.freeze({kind:'unknown-workspace-closure',reason:'reopen-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   try{reopen()}catch{phase='unknown';return Object.freeze({kind:'unknown-workspace-closure',reason:'reopen-unconfirmed',stopAuthorized:false,installAuthorized:false})}
   return Object.freeze({kind:'blocked',reason:late?'deadline':'workspace-dependency-unqualified',reopened:true,stopAuthorized:false,installAuthorized:false})
  }finally{attemptActive=false;clearTimeout(timer)}
 }
 return Object.freeze({get kind(){return phase==='admission'?(valid()?'fenced-workspace-qualification':'invalidated-workspace-qualification'):phase==='reopened'?'reopened-workspace-qualification':phase},reopen(){demand(!attemptActive);reopen()},
  ...(qualificationClose===true?{closeNamed}:{}),stopAuthorized:false,installAuthorized:false})
}

/** Reversible actual derived projection-cache owner only. Core named close
 * and mandatory detach retirement are deliberately separate. */
export function fenceProjectionAdmissionQualification({ctx,expected,originalSymbol,qualificationOnly}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 const original=x=>x?.[originalSymbol]??x,owner=ctx.get('sessionProjectionCache')
 demand(owner&&original(owner)===expected&&typeof owner.fenceForUpdate==='function')
 const permit=owner.fenceForUpdate()
 if(permit.blocked)return Object.freeze({kind:'blocked',reason:permit.reason,reopened:permit.reopened,stopAuthorized:false,installAuthorized:false})
 let reopened=false
 const valid=()=>{try{return !reopened&&original(ctx.get('sessionProjectionCache'))===expected&&permit.valid()}catch{return false}}
 return Object.freeze({get kind(){return reopened?'reopened-projection-qualification':valid()?'fenced-projection-qualification':'invalidated-projection-qualification'},reopen(){
  demand(valid());permit.reopen();reopened=true
 },stopAuthorized:false,installAuthorized:false})
}

/** Joint scoped proof of actual core retirement and mandatory projection
 * final writes. Explicit named mode alone can close that exact original
 * projection Domain; neither mode is a whole-host stop. */
export async function retireCoreWithProjectionQualification(options){return retireCoreProjectionScoped(options)}
async function retireCoreProjectionScoped({ctx,expected,coreExpected,originalSymbol,qualificationOnly,timeoutMs,closeProjectionDomain=false},joint){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 demand(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
 const orig=x=>x?.[originalSymbol]??x,owner=ctx.get('sessionProjectionCache')
 demand(owner&&orig(owner)===expected&&typeof owner.fenceForUpdate==='function')
 const deadline=joint?.deadline??performance.now()+timeoutMs,check=()=>{if(performance.now()>=deadline||joint?.signal.aborted)throw Error('PAIR_PROJECTION_RETIREMENT_DEADLINE')}
 const p=joint?.projection??owner.fenceForUpdate(closeProjectionDomain===true)
 if(p.blocked)return Object.freeze({kind:'blocked',reason:p.reason,reopened:p.reopened,stopAuthorized:false,installAuthorized:false})
 let core=joint?.core,started=false,physicalUncertain=false,physicalPrepared=false,priorPhysical=joint?.priorPhysical
 const extra=()=>!joint||joint.valid()===true
 const valid=()=>orig(ctx.get('sessionProjectionCache'))===expected&&p.valid()&&extra()
 const unknown=reason=>Object.freeze({kind:'unknown-core-projection-retirement',reason:reason==='deadline'||performance.now()>=deadline?'deadline':'native-retirement-unconfirmed',stopAuthorized:false,installAuthorized:false})
 const blocked=reason=>Object.freeze({kind:'blocked',reason,reopened:true,stopAuthorized:false,installAuthorized:false})
 try{
  check();demand(valid())
  if(!joint){
   core=fenceCoreAdmissionQualification({ctx,expected:coreExpected,originalSymbol,qualificationOnly:true,qualificationClose:true})
   if(core.kind==='blocked'){demand(valid());p.reopen();return blocked(core.reason)}
  }
  demand(core.kind==='fenced-core-qualification'&&(core.ids.length===2||joint?.currentProductIds===core.ids&&core.ids.length===3))
  check();demand(valid())
  if(closeProjectionDomain===true&&!joint){physicalUncertain=true;demand(typeof p.prepareNamed==='function');priorPhysical=p.prepareNamed();demand(p.namedCurrent()===true);physicalPrepared=true;physicalUncertain=false;check()}
  if(joint)demand(extra()&&p.namedCurrent()===true)
  const result=await core.closeNamed(Math.max(1,Math.floor(deadline-performance.now())),{
   valid:()=>orig(ctx.get('sessionProjectionCache'))===expected&&p.canRetire()===true&&(!closeProjectionDomain||p.namedCurrent()===true)&&extra(),
   ...(closeProjectionDomain===true?{physicalHealthy:()=>p.namedCurrent()===true,after:async()=>await p.awaitRetirement()===true&&extra()}:{}),
   ...(joint?{jointPrepared:true,deadline,...joint.aroundOwnerClose?{aroundOwnerClose:joint.aroundOwnerClose}:{}}:{}),
   begin(session,consume){started=true;demand(orig(ctx.get('sessionProjectionCache'))===expected&&extra());p.beginRetirement(session,consume)},
   finish(session){return p.finishRetirement(session)}
  })
  if(joint&&result.kind!=='closed-core-group-qualification')return unknown(result.reason)
  if(result.kind==='blocked'&&result.reopened&&!started){demand(valid());p.reopen();return blocked(result.reason)}
  if(closeProjectionDomain===true&&result.kind==='blocked'&&!result.reopened&&!started){if(!valid())return unknown();return Object.freeze({kind:'blocked',reason:result.reason,reopened:false,stopAuthorized:false,installAuthorized:false})}
  if(result.kind!=='closed-core-group-qualification'||!started)return unknown(result.reason)
  check()
  let timer
  try{
   const budget=new Promise((_,reject)=>{const elapsed=()=>{const remaining=deadline-performance.now();if(remaining<=0)reject(Error('PAIR_PROJECTION_RETIREMENT_DEADLINE'));else timer=setTimeout(elapsed,Math.ceil(remaining))};elapsed()})
   demand(await Promise.race([p.drainRetirements(result.ids),budget])===true)
  }finally{clearTimeout(timer)}
  demand(orig(ctx.get('sessionProjectionCache'))===expected&&p.confirmRetirements(result.ids)===true&&core.confirmRetired()===true&&extra())
  if(closeProjectionDomain===true){
   demand(p.namedCurrent()===true&&core.confirmRetired()===true&&extra());check()
   let closeTimer
   try{
    const budget=new Promise((_,reject)=>{const elapsed=()=>{const remaining=deadline-performance.now();if(remaining<=0)reject(Error('PAIR_PROJECTION_RETIREMENT_DEADLINE'));else closeTimer=setTimeout(elapsed,Math.ceil(remaining))};elapsed()})
    await Promise.race([p.closeNamed(result.ids,()=>{demand(core.confirmRetired()===true&&p.namedCurrent()===true&&extra());check()}),budget])
   }finally{clearTimeout(closeTimer)}
   demand(orig(ctx.get('sessionProjectionCache'))===expected&&core.confirmRetired()===true);check()
   const physical=p.confirmNamedClosed()
   const receipt=Object.freeze({kind:'closed-core-projection-domain-qualification',core:result,priorPhysical,physical,projectionDomainClosed:true,stopAuthorized:false,installAuthorized:false})
   demand(orig(ctx.get('sessionProjectionCache'))===expected&&core.confirmRetired()===true&&JSON.stringify(p.confirmNamedClosed())===JSON.stringify(physical)&&core.confirmRetired()===true&&extra());check();return receipt
  }
  const receipt=Object.freeze({kind:'retired-core-projection-writes-qualification',core:result,projectionDomainClosed:false,stopAuthorized:false,installAuthorized:false})
  check();return receipt
 }catch {
  if(joint||started||core&&core.kind!=='fenced-core-qualification')return unknown()
  if(closeProjectionDomain===true&&(physicalUncertain||physicalPrepared&&p.namedCurrent()!==true)){if(!valid())return unknown();return Object.freeze({kind:'blocked',reason:'projection-physical-unconfirmed',reopened:false,stopAuthorized:false,installAuthorized:false})}
  try{if(core)core.reopen();demand(valid());p.reopen()}catch{return unknown()}
  return blocked(performance.now()>=deadline?'deadline':'native-retirement-unqualified')
 }
}


/** Joint qualification only: actual mounted Schedule, Workspace, projection
 * and four core native owners. Leave the original Workspace Domain OPEN and
 * fenced after retiring schedule → core → projection. No host stop. */
export async function closeJointScheduleCoreProjectionQualification(options){
 const prepared=await prepareJointScheduleCoreProjectionQualification(options)
 return prepared.kind==='prepared-joint-business-qualification'?prepared.commit():prepared
}
async function prepareJointScheduleCoreProjectionQualification({ctx,expected,coreExpected,originalSymbol,qualificationOnly,timeoutMs,closeWorkspaceDomain=false},shared){

 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 demand(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
 const orig=x=>x?.[originalSymbol]??x,names=['schedule','workspaceRegistry','sessionProjectionCache']
 const owners=names.map(n=>ctx.get(n));demand(names.every((n,i)=>owners[i]&&orig(owners[i])===expected[n]&&typeof owners[i].fenceForUpdate==='function'))
 const deadline=shared?.deadline??performance.now()+timeoutMs,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.max(0,Math.ceil(deadline-performance.now())))
 const check=()=>{if(controller.signal.aborted||performance.now()>=deadline)throw Error('PAIR_JOINT_UPDATE_DEADLINE')}
 const same=()=>names.every((n,i)=>orig(ctx.get(n))===orig(owners[i]))
 let schedule,workspace,projection,core,durable,priorSchedule,priorWorkspace,priorProjection,currentProductIds,irreversible=false,physicalUncertain=false,prepared=false,consumed=false
 const release=[]
 const unknown=reason=>Object.freeze({kind:'unknown-joint-schedule-core-projection',reason:reason==='deadline'||controller.signal.aborted||performance.now()>=deadline?'deadline':'native-joint-unconfirmed',stopAuthorized:false,installAuthorized:false})
 const blocked=(reason,reopened)=>Object.freeze({kind:'blocked',reason,reopened,stopAuthorized:false,installAuthorized:false})
 const reversible=reason=>{
  if(irreversible||!same()||shared&&shared.valid()!==true)return unknown()
  try{if(!release.every(p=>p.valid()))return unknown();for(const row of [...release].reverse()){if(!same()||!row.valid())return unknown();row.reopen()}}catch{return unknown()}
  return blocked(reason,true)
 }
 const within=async work=>{
  check();let abort;try{
   const canceled=new Promise((_,reject)=>{abort=()=>reject(Error('PAIR_JOINT_UPDATE_DEADLINE'));controller.signal.addEventListener('abort',abort,{once:true});if(controller.signal.aborted)abort()})
   return await Promise.race([work(),canceled])
  }finally{if(abort)controller.signal.removeEventListener('abort',abort)}
 }
 const liveDependencies=()=>same()&&(!shared||shared.valid()===true)&&workspace?.confirmCurrent()===true&&projection?.namedCurrent()===true
 const laterDependencies=()=>same()&&(!shared||shared.valid()===true)&&workspace?.confirmCurrent()===true&&schedule?.confirmClosedCurrent()===true
 const pre=()=>{demand(liveDependencies()&&schedule?.confirmCurrent()===true&&durable?.valid()===true);durable.confirmCurrent();demand(liveDependencies()&&schedule.confirmCurrent()===true);durable.confirmCurrent();check()}
 try{
  observeDrain(shared?.observe,'joint-schedule-fence');schedule=owners[0].fenceForUpdate(true,true)
  if(schedule.busy){schedule.reopen();return blocked('pending-native-schedule',true)}
  release.push(schedule)
  observeDrain(shared?.observe,'joint-workspace-fence');workspace=shared?.workspace??owners[1].fenceForUpdate(true,closeWorkspaceDomain===true)
  if(workspace.blocked)return workspace.reopened?reversible(workspace.reason):unknown()
  if(shared){demand(shared.valid()===true&&workspace.valid()===true)}
  else release.push(workspace)
  observeDrain(shared?.observe,'joint-projection-fence');projection=owners[2].fenceForUpdate(true)
  if(projection.blocked)return projection.reopened?reversible(projection.reason):unknown()
  release.push(projection)
  observeDrain(shared?.observe,'joint-core-fence');core=fenceCoreAdmissionQualification({ctx,expected:coreExpected,originalSymbol,qualificationOnly:true,qualificationClose:true})
  if(core.kind==='blocked')return reversible(core.reason)
  demand(core.kind==='fenced-core-qualification');release.push({valid:()=>core.kind==='fenced-core-qualification',reopen:()=>core.reopen()})
  // Current product may retain the genuinely materialized default blank
  // alongside two normal Sessions. Never omit or create a writer to fit
  // the historical two-writer fixture. The exact original core IDs and
  // per-writer physical bindings remain the authority for this three case.
  observeDrain(shared?.observe,'joint-core-roster');if(shared?.authority===joinedSelectionAuthority&&shared.productGate?.allDrained()===true&&core.ids.length===3)currentProductIds=core.ids
  demand(core.ids.length===2||currentProductIds===core.ids&&core.ids.length===3)
  check();demand(same()&&release.every(p=>p.valid()))
  physicalUncertain=true
  observeDrain(shared?.observe,'joint-schedule-physical');priorSchedule=await within(()=>schedule.prepareNamed());demand(schedule.confirmCurrent()===true);physicalUncertain=false;check()
  physicalUncertain=true
  observeDrain(shared?.observe,'joint-workspace-physical');priorWorkspace=await within(()=>workspace.prepareNamed());demand(workspace.confirmCurrent()===true);physicalUncertain=false;check()
  physicalUncertain=true
  observeDrain(shared?.observe,'joint-projection-physical');priorProjection=projection.prepareNamed();demand(projection.namedCurrent()===true);physicalUncertain=false;check()
  physicalUncertain=true
  observeDrain(shared?.observe,'joint-core-physical');durable=await within(()=>core.prepareDependentScope(check,controller.signal,true,currentProductIds));demand(durable.valid());durable.confirmCurrent();physicalUncertain=false;check()
  observeDrain(shared?.observe,'joint-core-confirm');physicalUncertain=true;await within(()=>durable.confirm(check,controller.signal));physicalUncertain=false;check()
  observeDrain(shared?.observe,'joint-prepared');pre()
  prepared=true
  const validPrepared=()=>{try{if(consumed)return false;pre();return true}catch{return false}}
  const reopenPrepared=()=>{
   if(consumed||!same()||shared&&shared.valid()!==true)return unknown()
   // A physical mismatch may not reopen a writer. Deadline alone permits the
   // existing healthy pre-cut owners to reopen, not a fresh identity bind.
   try{
    if(!schedule.confirmCurrent()||!workspace.confirmCurrent()||!projection.namedCurrent()||!durable.valid())return blocked('joint-physical-unconfirmed',false)
    durable.confirmCurrent()
   }catch{return blocked('joint-physical-unconfirmed',false)}
   const result=reversible(performance.now()>=deadline?'deadline':'joint-preparation-reopened')
   if(result.reopened===true){consumed=true;clearTimeout(timer)}
   return result
  }
  const commit=async()=>{
   // An externally held UI source profile has no all-owner terminal authority
   // in this qualification. It may prepare/reopen the SAME publisher but
   // cannot independently retire any of the native business owners.
   if(shared&&shared.authority!==joinedSelectionAuthority||consumed)return unknown()
   consumed=true
   try{
    pre()
    observeDrain(shared?.observe,'joint-commit-query');if(shared?.authority===joinedSelectionAuthority){await within(()=>shared.beforeSchedule(()=>{pre();irreversible=true},check));pre()}
    observeDrain(shared?.observe,'joint-commit-schedule');const closeSchedule=()=>schedule.closeNamed(()=>{pre();irreversible=true},()=>{
   demand(liveDependencies()&&durable.valid());durable.confirmCurrent();demand(liveDependencies());check()
  },check)
    await within(()=>shared?.authority===joinedSelectionAuthority?shared.aroundScheduleClose(closeSchedule):closeSchedule())
  demand(laterDependencies()&&projection.namedCurrent()===true&&durable.valid());durable.confirmCurrent();check()
  const schedulePhysical=await within(()=>schedule.confirmNamedClosed())
  demand(JSON.stringify(schedulePhysical)===JSON.stringify(priorSchedule)&&laterDependencies()&&projection.namedCurrent()===true&&durable.valid());durable.confirmCurrent();check();observeDrain(shared?.observe,'joint-commit-schedule-closed')
  observeDrain(shared?.observe,'joint-commit-core-projection');const pair=await retireCoreProjectionScoped({ctx,expected:expected.sessionProjectionCache,coreExpected,originalSymbol,qualificationOnly:true,timeoutMs,closeProjectionDomain:true},
   {core,projection,priorPhysical:priorProjection,deadline,signal:controller.signal,valid:laterDependencies,...(currentProductIds?{currentProductIds}:{}),...shared?.authority===joinedSelectionAuthority?{aroundOwnerClose:shared.aroundOwnerClose}:{}})
  observeDrain(shared?.observe,'joint-commit-core-projection-result',undefined,pair);if(pair.kind!=='closed-core-projection-domain-qualification'&&pair.reason==='deadline')return unknown('deadline')
  demand(pair.kind==='closed-core-projection-domain-qualification'&&laterDependencies()&&core.confirmRetired()===true)
  // Re-read the same already bound authoritative single-file scopes; no
  // new prepare/identity, no Workspace close or independent reopen.
  const finalSchedule=await within(()=>schedule.confirmNamedClosed()),finalWorkspace=await within(()=>workspace.confirmPrepared())
  demand(JSON.stringify(finalSchedule)===JSON.stringify(priorSchedule)&&JSON.stringify(finalWorkspace)===JSON.stringify(priorWorkspace)&&laterDependencies()&&core.confirmRetired()===true);check()
  if(closeWorkspaceDomain===true){
   // Same actual retained Workspace permit. No second prepare, no new
   // physical identity; all earlier irreversible owners stay retired.
   const priorRetired=()=>same()&&schedule.confirmClosedCurrent()===true&&core.confirmRetired()===true
    &&JSON.stringify(projection.confirmNamedClosed())===JSON.stringify(pair.physical)&&schedule.confirmClosedCurrent()===true&&core.confirmRetired()===true
   demand(laterDependencies()&&priorRetired());check()
   observeDrain(shared?.observe,'joint-commit-workspace');if(shared?.authority===joinedSelectionAuthority){await within(()=>shared.beforeWorkspaceClose(()=>{demand(laterDependencies()&&priorRetired());check()}));demand(laterDependencies()&&priorRetired());check()}
   await within(()=>workspace.closeNamed(()=>{demand(workspace.confirmCurrent()===true&&priorRetired());check()},check))
   demand(workspace.confirmClosedCurrent()===true&&priorRetired());check()
   if(shared?.authority===joinedSelectionAuthority){shared.workspaceClosed();demand(shared.valid()===true);check()}
   const closedWorkspace=await within(()=>workspace.confirmNamedClosed()),closedSchedule=await within(()=>schedule.confirmNamedClosed())
   demand(JSON.stringify(closedWorkspace)===JSON.stringify(priorWorkspace)&&JSON.stringify(closedSchedule)===JSON.stringify(priorSchedule)&&workspace.confirmClosedCurrent()===true&&priorRetired());check();observeDrain(shared?.observe,'joint-commit-workspace-closed')
   const receipt=Object.freeze({kind:'closed-joint-schedule-core-projection-workspace-qualification',schedule:closedSchedule,projection:pair,workspace:closedWorkspace,workspaceDomainClosed:true,stopAuthorized:false,installAuthorized:false})
   demand(priorRetired()&&workspace.confirmClosedCurrent()===true&&core.confirmRetired()===true);check();return receipt
  }
  const receipt=Object.freeze({kind:'closed-joint-schedule-core-projection-qualification',schedule:finalSchedule,projection:pair,workspace:finalWorkspace,workspaceDomainClosed:false,stopAuthorized:false,installAuthorized:false})
  demand(laterDependencies()&&core.confirmRetired()===true&&JSON.stringify(projection.confirmNamedClosed())===JSON.stringify(pair.physical)&&laterDependencies()&&core.confirmRetired()===true);check();return receipt
   }catch{return failed()}
   finally{clearTimeout(timer)}
  }
  const receipt=Object.freeze({kind:'prepared-joint-business-qualification',ids:core.ids,
   schedule:priorSchedule,workspace:priorWorkspace,projection:priorProjection,
   ...(shared?.authority===joinedSelectionAuthority&&shared.productGate&&typeof core.lifecycleWitnesses==='function'?{lifecycleWitnesses:()=>{demand(validPrepared());return core.lifecycleWitnesses()}}:{}),
   stopAuthorized:false,installAuthorized:false,valid:validPrepared,reopen:reopenPrepared,commit})
  // Successful preparation never starts native disposal; caller owns the
  // retained exact scope until commit, healthy reopen or unknown.
  return receipt
 }catch{return failed()}
 finally{if(!prepared)clearTimeout(timer)}
 function failed(){
  if(irreversible)return unknown()
  const healthy=()=>same()&&(!shared||shared.valid()===true)&&release.every(p=>p.valid())&&(!priorSchedule||schedule.confirmCurrent()===true)&&(!priorWorkspace||workspace.confirmCurrent()===true)&&(!priorProjection||projection.namedCurrent()===true)&&(!durable||durable.valid()===true)
  if(physicalUncertain||!healthy())return healthy()?blocked('joint-physical-unconfirmed',false):unknown()
  try{if(durable)durable.confirmCurrent()}catch{return blocked('joint-physical-unconfirmed',false)}
  return reversible(performance.now()>=deadline?'deadline':'joint-native-unqualified')
 }
}

/** Actual source-profile input observation only. No positive stop authority.
 * The original native owner identity and Loader roster are checked before
 * releasing the same synchronously held gates; unqualified participants
 * always block. This probe never calls any disposer or package operation. */
export function probeNativeProfileInputQualification({ctx,originalSymbol,qualificationOnly,observeTransport=false}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 const original=x=>x?.[originalSymbol]??x
 const names=['webServer','typertGateway','pluginManager'],loader=ctx.get('loader')
 demand(loader&&typeof loader.entries==='function')
 const owners=names.map(name=>({name,instance:ctx.get(name)}))
 demand(owners.every(x=>x.instance&&typeof x.instance.fenceForUpdateInput==='function'))
 const permits=[]
 const roster=()=>[...loader.entries()].map(x=>({entry:original(x),fiber:original(x.fiber),id:x.id,name:x.options?.name}))
 const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x.entry===b[i].entry&&x.fiber===b[i].fiber&&x.id===b[i].id&&x.name===b[i].name)
 const services=()=>Object.keys(ctx.reflect.props).filter(key=>ctx.reflect.props[key].type==='service').sort().map(key=>({key,instance:original(ctx.get(key))}))
 const sameServices=(a,b)=>a.length===b.length&&a.every((x,i)=>x.key===b[i].key&&x.instance===b[i].instance)
 let result
 try{
  // All original filters close before examining native activities or roster.
  for(const owner of owners)permits.push(owner.instance.fenceForUpdateInput())
  const before=roster(),serviceBefore=services(),busy=owners.filter((_,i)=>permits[i].busy).map(x=>x.name)
  const current=original(ctx.get('loader'))===original(loader)&&owners.every(x=>original(ctx.get(x.name))===original(x.instance))&&permits.every(x=>x.valid())&&same(before,roster())&&sameServices(serviceBefore,services())
  demand(current)
  let transport
  if(observeTransport===true){
   demand(typeof permits[0].observeTransport==='function'&&typeof permits[1].observeTransport==='function')
   const gateway=permits[1].observeTransport()
   const web=permits[0].observeTransport(gateway.sockets)
   transport={knownMuxSockets:gateway.sockets.length,idleEventSubscriptions:gateway.events,
    idle:gateway.idle&&web,webExact:web,gatewayIdle:gateway.idle,
    // This is a narrower input observation, never a native retirement receipt.
    businessBusy:busy.filter(n=>n!=='webServer'&&n!=='typertGateway').concat(web?[]:['webServer'],gateway.idle?[]:['typertGateway'])}
   demand(permits.every(p=>p.valid())&&same(before,roster())&&sameServices(serviceBefore,services()))
  }
  result={kind:'blocked',reason:(transport?transport.businessBusy:busy).length?'native-input-busy':'native-owner-closure-unqualified',busy,...(transport?{transport}:{}),actualLoaderEntries:before.length,activeLoaderFibers:before.filter(x=>x.fiber).length,loaderRosterSha256:hash(before.map(x=>[x.id,x.name,!!x.fiber])),actualServiceKeys:serviceBefore.filter(x=>x.instance!==undefined).map(x=>x.key),unqualifiedServiceKeys:serviceBefore.filter(x=>x.instance!==undefined&&!names.includes(x.key)).map(x=>x.key),stopAuthorized:false,installAuthorized:false}
 }finally{
  const errors=[]
  for(const p of permits.reverse())try{p.reopen()}catch(e){errors.push(e)}
  if(errors.length)throw new AggregateError(errors,'PAIR_UPDATE_INPUT_REOPEN_UNCONFIRMED')
 }
 return Object.freeze({...result,reopened:true})
}

/** Scoped actual source/UI Workspace follower qualification. The same
 * original Web/Gateway input owners and Workspace registry/Domain fence,
 * no general host stop or install authority. Only one exact native wire
 * follower is supported; its original prepared invocation signal and
 * native terminal write must agree, never a caller-supplied count. */
export function prepareNativeWorkspaceFeedQualification({ctx,expected,originalSymbol,qualificationOnly,timeoutMs}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 demand(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
 const orig=x=>x?.[originalSymbol]??x,names=['webServer','typertGateway','workspaceController','workspaceRegistry','storageDomain']
 const owners=names.map(n=>ctx.get(n)),same=()=>owners.every((x,i)=>x&&orig(ctx.get(names[i]))===expected[names[i]]&&orig(x)===expected[names[i]])
 demand(same()&&typeof owners[0].fenceForUpdateInput==='function'&&typeof owners[1].fenceForUpdateInput==='function'&&typeof owners[2].fenceForUpdateFeed==='function')
 const deadline=performance.now()+timeoutMs,check=()=>{if(performance.now()>=deadline)throw Error('PAIR_WORKSPACE_FEED_UPDATE_DEADLINE')}
 let web,gateway,feed,wire,closed=false
 const note=(kind,reason,reopened)=>Object.freeze({kind,reason,reopened,stopAuthorized:false,installAuthorized:false})
 const inputs=()=>same()&&web?.valid()===true&&gateway?.valid()===true
 const valid=()=>inputs()&&feed?.valid()===true&&!feed.entered()
 const exactSockets=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(s=>b.includes(s))
 const capture=()=>{
  demand(valid()&&feed.quiet()===true&&feed.sources.length===1)
  const observed=gateway.observeTransport(feed.sources)
  demand(observed.idle===true&&observed.workspace.length===1&&observed.workspace[0].signal===feed.sources[0]&&web.observeTransport(observed.sockets)===true)
  demand(valid()&&feed.quiet()===true);check();return observed
 }
 const reopen=()=>{
  demand(inputs()&&(!feed||valid())&&!closed)
  if(feed)feed.reopen()
  gateway.reopen();web.reopen();closed=true
 }
 try{
  web=owners[0].fenceForUpdateInput();gateway=owners[1].fenceForUpdateInput();feed=owners[2].fenceForUpdateFeed()
  if(feed.blocked){
   const result=feed
   if(result.reopened!==true)return note('unknown-workspace-feed','native-publisher-unconfirmed',false)
   feed=undefined;reopen();return note('blocked',result.reason,true)
  }
  if(feed.uncertainPublication?.()===true&&valid()){reopen();return note('blocked','workspace-source-publication-unconfirmed',true)}
  wire=capture()
 }catch{
  if(web&&!gateway&&same()&&web.valid()===true)try{web.reopen();return note('blocked','native-input-owner-busy',true)}catch{}
  if(web&&gateway&&inputs()&&(!feed||valid())){
   try{reopen();return note('blocked',performance.now()>=deadline?'deadline':'native-feed-or-wire-busy',true)}catch{}
  }
  return note('unknown-workspace-feed','native-feed-admission-unconfirmed',false)
 }
 return Object.freeze({kind:'fenced-workspace-feed-qualification',sources:feed.sources,valid,reopen,
  async retire(){
   demand(!closed)
   let timer
   const current=()=>{const now=capture();demand(exactSockets(now.sockets,wire.sockets)&&now.events===wire.events);check()}
   const retired=()=>inputs()&&feed.confirmRetired()===true
   const wireComplete=()=>{const now=gateway.observeTransport();return now.idle===true&&exactSockets(now.sockets,wire.sockets)&&now.events===wire.events
      &&web.observeTransport(now.sockets)===true&&wire.workspace[0].ended()===true&&retired()}
   try{
    current()
    const work=async()=>{
     await feed.retire(current,check)
     demand(retired());check()
     // The original gateway pump must send the actual terminal frame and
     // remove the original active row. No cancellation or artificial end.
     while(!wireComplete()){demand(retired());check();await new Promise(resolve=>setTimeout(resolve,5))}
     demand(wireComplete());check()
    }
    const elapsed=new Promise((_,reject)=>{const observe=()=>{const remaining=deadline-performance.now();if(remaining<=0)reject(Error('PAIR_WORKSPACE_FEED_UPDATE_DEADLINE'));else timer=setTimeout(observe,Math.ceil(remaining))};observe()})
    await Promise.race([work(),elapsed]);demand(wireComplete());check();closed=true
    return note('retired-workspace-feed-qualification','native-source-and-wire-terminal-confirmed',false)
   }catch{
    if(valid())try{reopen();return note('blocked',performance.now()>=deadline?'deadline':'native-feed-or-wire-busy',true)}catch{}
    return note('unknown-workspace-feed',performance.now()>=deadline?'deadline':'native-feed-retirement-unconfirmed',false)
   }finally{clearTimeout(timer)}
  }})
}

/** Native DeviceHub source-only retirement. One existing input epoch,
 * exact original DeviceHub binding/generation and same native wire source.
 * No Peer logout/disposal, no Remote source or host/installation authority. */
export function prepareNativeDevicePresenceQualification({ctx,expected,originalSymbol,qualificationOnly,timeoutMs}){
 demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 demand(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
 const orig=x=>x?.[originalSymbol]??x,names=['webServer','typertGateway','deviceHub']
 const owners=names.map(n=>ctx.get(n)),same=()=>owners.every((x,i)=>x&&orig(ctx.get(names[i]))===expected[names[i]]&&orig(x)===expected[names[i]])
 demand(same()&&typeof owners[0].fenceForUpdateInput==='function'&&typeof owners[1].fenceForUpdateInput==='function'&&typeof owners[2].fenceForUpdatePresence==='function')
 const deadline=performance.now()+timeoutMs,check=()=>{if(performance.now()>=deadline)throw Error('PAIR_DEVICE_UPDATE_DEADLINE')}
 let web,gateway,device,wire,closed=false
 const note=(kind,reason,reopened)=>Object.freeze({kind,reason,reopened,stopAuthorized:false,installAuthorized:false})
 const inputs=()=>same()&&web?.valid()===true&&gateway?.valid()===true
 const valid=()=>inputs()&&device?.valid()===true&&!device.entered()
 const exactSockets=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(s=>b.includes(s))
 const capture=()=>{
  demand(valid()&&device.quiet()===true&&device.sources.length===1)
  const observed=gateway.observeTransport([],device.sources)
  demand(observed.idle===true&&observed.presence.length===1&&observed.presence[0].signal===device.sources[0]&&web.observeTransport(observed.sockets)===true)
  demand(valid()&&device.quiet()===true);check();return observed
 }
 const reopen=()=>{
  demand(inputs()&&(!device||valid())&&!closed)
  if(device)device.reopen()
  gateway.reopen();web.reopen();closed=true
 }
 try{
  web=owners[0].fenceForUpdateInput();gateway=owners[1].fenceForUpdateInput();device=owners[2].fenceForUpdatePresence()
  if(device.blocked){
   const result=device;device=undefined
   demand(result.reopened===true);reopen();return note('blocked',result.reason,true)
  }
  wire=capture()
 }catch{
  if(web&&!gateway&&same()&&web.valid()===true)try{web.reopen();return note('blocked','native-input-owner-busy',true)}catch{}
  if(web&&gateway&&inputs()&&(!device||valid()))try{reopen();return note('blocked',performance.now()>=deadline?'deadline':'native-device-or-wire-busy',true)}catch{}
  return note('unknown-device-presence','native-device-admission-unconfirmed',false)
 }
 return Object.freeze({kind:'fenced-device-presence-qualification',sources:device.sources,valid,reopen,
  async retire(){
   demand(!closed)
   let timer
   const current=()=>{const now=capture();demand(exactSockets(now.sockets,wire.sockets)&&now.events===wire.events);check()}
   const retiring=()=>inputs()&&device.confirmRetiring()===true
   const wireComplete=()=>{const now=gateway.observeTransport();return now.idle===true&&exactSockets(now.sockets,wire.sockets)&&now.events===wire.events
      &&web.observeTransport(now.sockets)===true&&wire.presence[0].ended()===true&&device.confirmRetired()===true&&retiring()}
   try{
    current()
    const work=async()=>{
     device.retire(current)
     while(!wireComplete()){demand(retiring());check();await new Promise(resolve=>setTimeout(resolve,5))}
     demand(wireComplete());check()
    }
    const elapsed=new Promise((_,reject)=>{const observe=()=>{const remaining=deadline-performance.now();if(remaining<=0)reject(Error('PAIR_DEVICE_UPDATE_DEADLINE'));else timer=setTimeout(observe,Math.ceil(remaining))};observe()})
    await Promise.race([work(),elapsed]);demand(wireComplete());check();closed=true
    return note('retired-device-presence-qualification','native-device-final-publication-and-wire-terminal-confirmed',false)
   }catch{
    if(valid())try{reopen();return note('blocked',performance.now()>=deadline?'deadline':'native-device-or-wire-busy',true)}catch{}
    return note('unknown-device-presence',performance.now()>=deadline?'deadline':'native-device-retirement-unconfirmed',false)
   }finally{clearTimeout(timer)}
  }})
}

/** One original native input/producer preflight for the mounted source UI.
 * The Remotes queue is an observer of publications, not a global publisher
 * admission authority. The current real source profile still contains
 * unqualified publisher/owner scopes, so NO irreversible terminal is invoked
 * here. Existing independently held producer receipts cannot be chained. */
export function probeNativeUiProducerQualification(options){return acquireNativeUiProducerScope(options,false)}
function acquireNativeUiProducerScope({ctx,expected,originalSymbol,qualificationOnly,timeoutMs,observeLifecycleOwners=false,observeConfigurationOwner=false,joinedSelected=false,joinedPublishers=false,joinedRegistrationRetirement=false,joinedSessionRetirement=false,observeSessionUiFollowers=false,plannedUiBinding,finalPublishers=false,observeAutonomousOwners=false,deadlineAt,productOwners,observe,observeInitialOwnerInput=false},holdBusiness){
 observeDrain(observe,'acquire');demand(qualificationOnly===true&&nativeQualificationPlatform(ctx)&&typeof originalSymbol==='symbol')
 demand(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=30000)
 const orig=x=>x?.[originalSymbol]??x
 const names=['webServer','typertGateway','pluginManager','workspaceController','workspaceRegistry','storageDomain','deviceHub',...observeConfigurationOwner===true?['configEditor']:[],...observeLifecycleOwners===true?['hmr','loader']:[],...joinedPublishers===true?['settings']:[],...observeSessionUiFollowers===true?['sessionController']:[],...finalPublishers?['actionCards','pluginRecommendations']:[],...(process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1'?['connection']:[])]
 const owners=Object.fromEntries(names.map(n=>[n,ctx.get(n)])),loader=ctx.get('loader'),reflect=orig(ctx.reflect)
 let settingsRetired=false
 const retiredServices=new Set(),retiredLoaderRows=new Map()
 const same=()=>loader&&orig(ctx.reflect)===reflect&&orig(ctx.get('loader'))===orig(loader)&&names.every(n=>owners[n]&&orig(owners[n])===expected[n]&&(retiredServices.has(n)?ctx.get(n)===undefined:orig(ctx.get(n))===expected[n]))
 demand(same()&&typeof owners.webServer.fenceForUpdateInput==='function'&&typeof owners.typertGateway.fenceForUpdateInput==='function'
  &&typeof owners.pluginManager.fenceForUpdateInput==='function'&&typeof owners.workspaceController.fenceForUpdateFeed==='function'
  &&typeof owners.deviceHub.fenceForUpdatePresence==='function')
 const deadline=Math.min(performance.now()+timeoutMs,deadlineAt??Infinity),check=()=>{if(performance.now()>=deadline)throw Error('PAIR_UI_PRODUCERS_UPDATE_DEADLINE')}
 const roster=()=>[...loader.entries()].map(x=>({entry:orig(x),fiber:orig(x.fiber),uid:x.fiber?.uid,state:x.fiber?.state,inertia:x.fiber?.inertia,id:x.id,name:x.options?.name}))
 const services=()=>Object.keys(ctx.reflect.props).filter(k=>ctx.reflect.props[k].type==='service'&&!retiredServices.has(k)).sort().map(k=>({key:k,instance:orig(ctx.get(k))}))
 // The native store includes isolated service provisions not visible to
 // ctx.get(name), notably preset terminals and multiple per-agent services.
 // Observe actual implementation/fiber/dependent identity, never its data.
 const provisions=()=>Reflect.ownKeys(reflect.store).map(key=>{
  const impl=reflect.store[key],fiber=orig(impl.ctx.fiber)
  return {key,impl,uid:impl.uid,name:impl.name,owner:fiber,ownerUid:fiber.uid,state:fiber.state,inertia:fiber.inertia,entry:fiber.entry?.id??null,
   instance:orig(impl.value),dependents:[...impl.dependents].map(orig)}
 })
 const provisionsSame=(a,b)=>a.length===b.length&&a.every((x,i)=>{
  const y=b[i]
  return x.key===y.key&&x.impl===y.impl&&x.uid===y.uid&&x.name===y.name&&x.owner===y.owner&&x.ownerUid===y.ownerUid&&x.state===y.state&&x.inertia===y.inertia&&x.entry===y.entry&&x.instance===y.instance
   &&x.dependents.length===y.dependents.length&&x.dependents.every((fiber,j)=>fiber===y.dependents[j])
 })
 const rosterSame=(a,b)=>a.length===b.length&&a.every((x,i)=>{
  const y=b[i]
  if(retiredLoaderRows.has(x)){const owner=retiredLoaderRows.get(x);return y.entry===x.entry&&y.id===x.id&&y.name===x.name&&y.fiber===x.fiber&&y.uid===null&&y.state===owner.state&&!y.inertia}
  return x.entry===y.entry&&x.fiber===y.fiber&&x.uid===y.uid&&x.state===y.state&&x.inertia===y.inertia&&x.id===y.id&&x.name===y.name
 })
 const servicesSame=(a,b)=>a.length===b.length&&a.every((x,i)=>x.key===b[i].key&&x.instance===b[i].instance)
 const permits=[]
 let web,gateway,connectionGate,manager,actionGate,recommendationGate,configuration,hmr,loaderGate,feed,device,remotes,settings,settingsScopes,sessionUi,priorRoster,priorServices,priorProvisions
 let autonomousScopes,compatibilityScope,transportScopes,productGate,productRetirement=[]
 const nativeAgentEffects=new Map()
 let sessionUiRetired=false,nativeRegistry,retiredScopes=new Set(),namedScopes,scheduleScope,settingsOwner,settingsRosterRow,registrationGroup,feedRetired=false,workspaceClosed=false,devicePhase='live'
 const registry=()=>[...ctx.registry.values()].flatMap(runtime=>[...runtime.fibers]).map(orig)
 const permitValid=p=>p===productGate?productGate.valid()===true:p===gateway&&retiredServices.has('typertGateway')?ctx.get('typertGateway')===undefined
  :p===device&&retiredServices.has('deviceHub')?ctx.get('deviceHub')===undefined
  :p===remotes&&transportScopes&&retiredScopes.has(transportScopes.remotes.root)?true
  :p===feed&&feedRetired
  ?(workspaceClosed?(devicePhase==='peer-retired'?feed.confirmNamedRetiredAfterFinalPeer?.()===true:feed.confirmNamedRetiredAfterPublisher?.()===true):feed.confirmRetired()===true)
  :p===sessionUi&&sessionUiRetired&&retiredServices.has('sessionController')?ctx.get('sessionController')===undefined
  :p===actionGate&&retiredServices.has('actionCards')?ctx.get('actionCards')===undefined
  :p===recommendationGate&&retiredServices.has('pluginRecommendations')?ctx.get('pluginRecommendations')===undefined
  :p===manager&&retiredServices.has('pluginManager')?ctx.get('pluginManager')===undefined
  :p===settings&&settingsRetired?ctx.get('settings')===undefined&&orig(owners.settings).closed===true
  :p===device&&devicePhase!=='live'?(devicePhase==='peer-retired'?device.confirmFinalPeerRetired()===true:devicePhase==='retired'?device.confirmRetired()===true:device.confirmRetiring()===true)
  :p.valid()===true
 const note=(kind,reason,reopened,extra={})=>Object.freeze({kind,reason,reopened,stopAuthorized:false,installAuthorized:false,...extra})
 const healthy=()=>same()&&[...retiredServices].every(name=>ctx.get(name)===undefined)&&permits.every(permitValid)&&(!priorRoster||rosterSame(priorRoster,roster()))&&(!priorServices||servicesSame(priorServices.filter(row=>!retiredServices.has(row.key)),services()))
  &&(!priorProvisions||provisionsSame(priorProvisions.filter(row=>!retiredScopes.has(row.owner)).map(row=>({...row,dependents:row.dependents.filter(fiber=>!retiredScopes.has(fiber))})),provisions()))
  &&(!nativeRegistry||(()=>{const actual=registry(),remaining=nativeRegistry.filter(fiber=>!retiredScopes.has(fiber));return actual.length===remaining.length&&remaining.every(fiber=>actual.includes(fiber))})())
  &&[...nativeAgentEffects.values()].every(row=>(row.owner.uid===row.ownerUid||row.retired&&row.owner.uid===null&&retiredScopes.has(row.owner))&&[...row.owner._disposables].includes(row.effect)!==row.retired)
  &&(!registrationGroup?.sessionGroup||Object.values(registrationGroup.sessionGroup).filter(row=>typeof row.unchanged==='function').every(row=>retiredScopes.has(row.root)?(!row.confirmRoutesRemoved||row.confirmRoutesRemoved()):row.unchanged()))
 const refuse=(reason,extra={})=>{
  try{if(!healthy())return note('unknown-ui-producers','native-owner-epoch-unconfirmed',false)}catch{return note('unknown-ui-producers','native-owner-epoch-unconfirmed',false)}
  try{for(const p of [...permits].reverse())p.reopen()}catch{return note('unknown-ui-producers','native-input-reopen-unconfirmed',false)}
  return note('blocked',reason,true,extra)
 }
 const exact=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(x=>b.includes(x))
 try{
  observeDrain(observe,'web');web=owners.webServer.fenceForUpdateInput();permits.push(web)
  if(observeInitialOwnerInput){
   demand(typeof web.priorStatusDisposition==='function')
   const initial=web.priorStatusDisposition();observeDrain(observe,initial)
   if(initial!=='web-prior-status-idle')return refuse('native-ui-producer-or-wire-busy')
   check()
  }
  observeDrain(observe,'gateway');gateway=owners.typertGateway.fenceForUpdateInput();permits.push(gateway)
  if(process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1'){demand(typeof owners.connection?.fenceForUpdateInput==='function');observeDrain(observe,'connection');connectionGate=orig(owners.connection).fenceForUpdateInput();permits.push(connectionGate)}
  if(productOwners){observeDrain(observe,'product-cohort');productGate=productOwners.fence(observe);if(productGate.blocked)return productGate.reopened===true?refuse(productGate.reason,{actualProductOwnerMissing:productGate.missing??[]}):note('unknown-ui-producers',productGate.reason,false);permits.push(productGate);if(!productGate.quiet())return refuse('native-product-owner-busy');check()}
  if(finalPublishers){
   // Native action/recommendation owners are upstream of PluginManager;
   // never seal an accepted action's manager descendant first.
   observeDrain(observe,'action-cards');actionGate=owners.actionCards.fenceForUpdate();permits.push(actionGate)
   if(!actionGate.localQuiet())return refuse('native-final-action-cards-busy')
   observeDrain(observe,'plugin-recommendations');recommendationGate=owners.pluginRecommendations.fenceForUpdate();permits.push(recommendationGate)
   if(!recommendationGate.localQuiet())return refuse('native-final-recommendations-busy')
   check()
  }
  observeDrain(observe,'plugin-manager');manager=owners.pluginManager.fenceForUpdateInput();permits.push(manager)
  priorRoster=roster();priorServices=services();priorProvisions=provisions()
  if(manager.busy)return refuse('native-plugin-manager-busy')
  if(observeConfigurationOwner===true){
   demand(typeof owners.configEditor.fenceForUpdate==='function')
   observeDrain(observe,'configuration');configuration=owners.configEditor.fenceForUpdate();permits.push(configuration)
   if(typeof configuration.localQuiet!=='function'||configuration.localQuiet()!==true)return refuse('native-configuration-write-busy')
   check()
  }
  // Original accepted ConfigEditor reconciliations must settle before HMR
  // and Loader preflight; do not gate a still-admitted write's descendants.
  if(observeLifecycleOwners===true){
   demand(typeof owners.hmr.fenceForUpdateInput==='function'&&typeof owners.loader.fenceForUpdateInput==='function')
   observeDrain(observe,'hmr');hmr=owners.hmr.fenceForUpdateInput()
   if(hmr.blocked){demand(hmr.reopened===true);return refuse('native-hmr-busy')}
   permits.push(hmr)
   if(hmr.busy)return refuse('native-hmr-busy')
   observeDrain(observe,'loader');loaderGate=owners.loader.fenceForUpdateInput()
   if(loaderGate.blocked){demand(loaderGate.reopened===true);return refuse('native-loader-busy')}
   permits.push(loaderGate)
   if(loaderGate.busy)return refuse('native-loader-busy')
  }
  if(joinedPublishers===true){
   demand(typeof owners.settings.fencePresentationsForUpdate==='function')
   observeDrain(observe,'settings');settings=owners.settings.fencePresentationsForUpdate()
   if(settings.blocked){demand(settings.reopened===true);return refuse('native-settings-publisher-busy')}
   permits.push(settings)
   if(!settings.quiet())return refuse('native-settings-publisher-busy')
   check()
  }
  if(observeSessionUiFollowers===true){
   demand(typeof owners.sessionController.fenceUiFollowersForUpdate==='function')
   observeDrain(observe,'session-ui');sessionUi=owners.sessionController.fenceUiFollowersForUpdate();permits.push(sessionUi)
   if(!sessionUi.quiet())return refuse('native-session-ui-source-busy')
   check()
  }
  observeDrain(observe,'workspace-feed');feed=owners.workspaceController.fenceForUpdateFeed(holdBusiness===true)
  if(feed.blocked)return feed.reopened===true?refuse(feed.reason):note('unknown-ui-producers','native-workspace-unconfirmed',false)
  permits.push(feed)
  observeDrain(observe,'device-presence');device=owners.deviceHub.fenceForUpdatePresence()
  if(device.blocked)return device.reopened===true?refuse(device.reason):note('unknown-ui-producers','native-device-unconfirmed',false)
  permits.push(device)
  observeDrain(observe,'remote-events');remotes=gateway.fenceRemotes();permits.push(remotes)
  check()
  if(!remotes.quiet())return refuse('native-remotes-busy')
  if(!feed.quiet()||feed.uncertainPublication?.()===true||!device.quiet())return refuse('native-ui-producer-busy')
  let retainedSources=plannedUiBinding?.retainedSources??[]
  observeDrain(observe,'wire-census');const wire=gateway.observeTransport(feed.sources,device.sources,sessionUi?.sources,retainedSources)
  observeDrain(observe,'wire-idle');demand(wire.idle===true)
  observeDrain(observe,'wire-workspace');demand(exact(wire.workspace.map(x=>x.signal),feed.sources))
  observeDrain(observe,'wire-presence');demand(exact(wire.presence.map(x=>x.signal),device.sources))
  observeDrain(observe,'wire-events');demand(exact(wire.eventSources,remotes.sources)&&wire.events===remotes.sources.length)
  observeDrain(observe,'wire-session');demand(!sessionUi||exact(wire.session.map(x=>x.signal),sessionUi.sources))
  observeDrain(observe,'wire-retained');demand(!plannedUiBinding||exact(wire.retained.map(row=>row.signal),retainedSources))
  observeDrain(observe,'wire-web');if(web.observeTransport(wire.sockets)!==true){if(typeof web.transportFailure==='function')observeDrain(observe,web.transportFailure(wire.sockets));demand(false)}
  const retainedOwnerCarrier=()=>!observeInitialOwnerInput||typeof web.hasRetainedOwnerHttpCarrier==='function'&&typeof plannedUiBinding?.ownsRetainedStatusCarrier==='function'&&web.hasRetainedOwnerHttpCarrier(plannedUiBinding.ownsRetainedStatusCarrier)===true
  if(observeInitialOwnerInput){observeDrain(observe,'wire-web-retained-owner-carrier');demand(retainedOwnerCarrier())}
  observeDrain(observe,'wire-owner');demand(healthy());check()
  if(!remotes.quiet()||!feed.quiet()||!device.quiet()||hmr?.busy||loaderGate?.busy)return refuse('native-ui-producer-changed')
  check()
  // Actual scoped quietness does not prove every Cordis publisher has
  // stopped admitting events. Refuse before any native source terminal.
  const unqualified=priorServices.filter(x=>x.instance!==undefined&&!names.includes(x.key)).map(x=>x.key)
  const known=new Set(Object.values(owners).map(orig))
  const unknownProvisionOwners=priorProvisions.filter(x=>!known.has(x.instance)).map(x=>({service:x.name,entry:x.entry,fiberUid:x.ownerUid}))
  const observed={knownMuxSockets:wire.sockets.length,workspaceSubscriptions:wire.workspace.length,
   presenceSubscriptions:wire.presence.length,remoteSubscriptions:wire.events,actualLoaderEntries:priorRoster.length,
   actualNativeProvisions:priorProvisions.length,actualNativeProvisionFibers:new Set(priorProvisions.map(x=>x.owner)).size,unqualifiedProvisionOwners:unknownProvisionOwners,unqualifiedServiceKeys:unqualified,...observeLifecycleOwners===true?{lifecycleInputObservationOnly:['hmr','loader']}: {},actualServiceKeys:priorServices.filter(x=>x.instance!==undefined).map(x=>x.key)}
  if(holdBusiness===true){
   // No async Loader gate: accepted native HMR refresh may legitimately
   // mutate Loader. This remains a reversible business-only qualification.
   demand((observeLifecycleOwners!==true||joinedSelected===true)&&feed.namedPublisher?.valid()===true)
   const quiet=()=>{
    const now=gateway.observeTransport(feed.sources,device.sources,sessionUiRetired?[]:sessionUi?.sources,retainedSources)
    return healthy()&&(!configuration||configuration.localQuiet()===true)&&remotes.quiet()&&feed.quiet()&&!feed.uncertainPublication?.()&&device.quiet()&&now.idle===true
     &&exact(now.sockets,wire.sockets)&&exact(now.workspace.map(x=>x.signal),feed.sources)&&exact(now.presence.map(x=>x.signal),device.sources)
     &&exact(now.eventSources,remotes.sources)&&now.events===remotes.sources.length&&(!sessionUi||(sessionUiRetired?sessionUi.confirmRetired()===true&&now.session.length===0:sessionUi.quiet()&&exact(now.session.map(x=>x.signal),sessionUi.sources)))&&(!plannedUiBinding||exact(now.retained.map(x=>x.signal),retainedSources))&&web.observeTransport(now.sockets)===true
   }
   const bindJoinedScopes=(ids,registrationPermits,lifecycleWitnesses)=>{
    let phase='initial';try{
    demand(joinedSelected===true&&!nativeRegistry&&healthy()&&quiet()&&Array.isArray(ids)&&(ids.length===2||productGate?.allDrained()===true&&ids.length===3))
    nativeRegistry=registry()
    const descendant=(fiber,root)=>{const seen=new Set();for(let x=fiber;x&&!seen.has(x);x=orig(x.parent?.fiber)){if(x===root)return true;if(x.uid===0)return false;seen.add(x)}return false}
    const productFibers=new Set(productGate?.scopes.flatMap(row=>row.fibers)??[])
    if(productGate){
     phase='product-roster';demand(productGate.allDrained()&&productGate.scopes.length===4&&productFibers.size===productGate.scopes.reduce((n,row)=>n+row.fibers.length,0));check()
     const pending=productGate.scopes.map(scope=>{
      phase='product-root';const rosterRow=priorRoster.find(row=>orig(row.fiber?.ctx.fiber)===scope.root&&row.entry===scope.entry&&row.uid===scope.rootUid)
      const actual=nativeRegistry.filter(f=>descendant(f,scope.root));demand(rosterRow&&exact(actual,scope.fibers))
      const services=priorProvisions.filter(row=>scope.fibers.includes(row.owner))
      const deps=new Set(services.flatMap(row=>row.dependents).filter(fiber=>!scope.fibers.includes(fiber)))
      // An unqualified external consumer cannot be force-unloaded by the
      // product owner. Only the exact other prebound product roots may retire
      // earlier in this dependency order.
      phase='product-dependencies';demand([...deps].every(fiber=>productFibers.has(fiber)))
      return {scope,rosterRow,services,deps}
     })
     phase='product-dependency-order';while(pending.length){const next=pending.find(row=>[...row.deps].every(fiber=>productRetirement.some(done=>done.scope.fibers.includes(fiber))));demand(next);productRetirement.push(next);pending.splice(pending.indexOf(next),1)}
    }
    // Every anticipated product-owner withdrawal is bound to the actual
    // original native provision/fiber above. The authoritative live roster
    // remains priorProvisions in healthy(); only this dependency plan is
    // projected to the exact expected shrinking graph.
    const plannedProvisions=priorProvisions.filter(row=>!productFibers.has(row.owner)).map(row=>({...row,dependents:row.dependents.filter(f=>!productFibers.has(f))}))
    const bind=root=>{
     demand(root&&nativeRegistry.includes(root)&&typeof root.constructor.prepareNamedUpdateClosure==='function')
     const fibers=nativeRegistry.filter(row=>descendant(row,root));demand(fibers.length>0)
     const permit=root.constructor.prepareNamedUpdateClosure(root,fibers,Math.max(1,Math.floor(deadline-performance.now())),true)
     if(permit.kind==='blocked')observeDrain(observe,'grouped-bind-owner-refused',undefined,permit)
     demand(permit.kind==='observed-native-named-closure'&&permit.valid()===true&&typeof permit.closeThroughOriginalOwner==='function')
     return {root,fibers,permit}
    }
    phase='agents';namedScopes=new Map(ids.map(id=>{phase='agents-owner';const actual=ctx.get('agents').get(id);demand(actual);phase='agents-fiber';return [id,bind(orig(actual.ctx?.fiber))]}))
    // The original ScheduleService named close physically retires its
    // optional SessionController child, not an arbitrary Loader withdrawal.
    phase='schedule';const actualSchedule=orig(ctx.get('schedule')),controllerChild=orig(actualSchedule.controllerChild?.ctx?.fiber)
    phase='schedule-child';demand(actualSchedule===expected.schedule&&controllerChild&&orig(controllerChild.parent.fiber)===orig(actualSchedule.ctx.fiber)
      &&[...controllerChild.committed?Object.values(controllerChild.committed):[]].some(impl=>orig(impl?.value)===orig(ctx.get('sessionController'))))
    phase='schedule-fiber';scheduleScope=bind(controllerChild)
    phase='settings';if(joinedPublishers===true){
     const actual=plannedProvisions.filter(row=>row.name==='settings')
     phase='settings-identity';demand(actual.length===1&&actual[0].instance===orig(owners.settings)&&settings.quiet())
     settingsOwner=actual[0].owner
     phase='settings-root';demand(nativeRegistry.includes(settingsOwner)&&settingsOwner.entry?.id==="include:settings"&&settingsOwner.entry?.options?.name==="@deepseek-ai/dsh-settings")
     settingsRosterRow=priorRoster.find(row=>row.uid===settingsOwner.uid&&row.fiber&&orig(row.fiber.ctx.fiber)===settingsOwner&&row.entry===orig(settingsOwner.entry))
     phase='settings-roster';demand(settingsRosterRow)
     const sources=settings.sources().map(orig)
     phase='settings-sources';demand(exact(sources,actual[0].dependents))
     settingsScopes=sources.map(root=>{
      // Each live source is the actual native configure() registration
      // injection; reject unknown descendants/other effects.
      phase='settings-fiber';const scope=bind(root);phase='settings-effects';demand(scope.fibers.length===1&&root.provisions.size===0&&root.getEffects().length===1)
      return scope
     })
    }
    phase='web-command';if(joinedRegistrationRetirement===true){
     phase='web-command-permits';demand(joinedPublishers===true&&registrationPermits&&registrationPermits.web.quiet()&&registrationPermits.commands.quiet())
     const webRow=plannedProvisions.filter(row=>row.name==='web'),commandRow=plannedProvisions.filter(row=>row.name==='commands')
     phase='web-command-provisions';demand(webRow.length===1&&commandRow.length===1&&webRow[0].instance===expected.web&&commandRow[0].instance===expected.commands)
     const actualWeb=orig(ctx.get('web')),actualCommands=orig(ctx.get('commands'))
     phase='web-command-instances';demand(actualWeb===expected.web&&actualCommands===expected.commands)
     const sources=actualWeb.updateSources().map(orig).filter(f=>!productFibers.has(f)),webDeps=webRow[0].dependents
     const registeredCommands=actualCommands.updateSources().map(orig).filter(f=>!productFibers.has(f)),commandDeps=commandRow[0].dependents
     phase='web-command-sources';demand(exact(registeredCommands,commandDeps)&&sources.length===3&&sources.every(source=>webDeps.includes(source))&&webDeps.length===7)
     const capture=(root,allowedEffects,entryRoot)=>{
      demand(nativeRegistry.includes(root)&&root.provisions.size===0&&(orig(root.entry?.fiber?.ctx.fiber)===root)===entryRoot)
      const effects=root.getEffects().map(effect=>effect.label),required=allowedEffects(root)
      demand(exact(effects.map((label,i)=>label+':'+effects.slice(0,i).filter(x=>x===label).length),required.map((label,i)=>label+':'+required.slice(0,i).filter(x=>x===label).length)))
      const row=bind(root);demand(row.fibers.length===1)
      if(entryRoot){
       const entry=orig(root.entry);demand(entry&&orig(entry.fiber.ctx.fiber)===root)
       row.entry=entry
       row.roster=priorRoster.find(x=>x.entry===entry&&x.uid===root.uid&&orig(x.fiber?.ctx.fiber)===root)
      }
      return row
     }
     const withVolatile=(root,effects)=>root.getEffects().some(e=>e.label==='ctx.on("loader/volatile-update")')?[...effects,'ctx.on("loader/volatile-update")']:effects
     phase='web-command-tools';const tools=webDeps.filter(root=>!sources.includes(root));demand(tools.length===4&&tools.every(root=>root.entry?.options?.name==='@deepseek-ai/dsh-tool-web'))
     phase='web-command-tool-capture';const toolRows=tools.map(root=>capture(root,r=>withVolatile(r,['tool-web.web_search','tools.include()','tool-web.web_search.checks','ctx.on("agent/created")','ctx.on("session/event")','ctx.on("credentials/reference-updated")','ctx.on("credentials/record-updated")','ctx.on("web/providers-changed")','systemPrompt.section()','tool-web.web_fetch','tools.include()','tool-web.web_fetch.checks','ctx.on("agent/created")','ctx.on("session/event")','ctx.on("credentials/reference-updated")','ctx.on("credentials/record-updated")','ctx.on("web/providers-changed")','systemPrompt.section()']),true))
     const providerNames=['@deepseek-ai/dsh-web-search-deepseek','@deepseek-ai/dsh-web-fetch-http','@deepseek-ai/dsh-web-deepseek-api']
     phase='web-command-provider-names';demand(exact(sources.map(root=>root.entry?.options?.name),providerNames))
     phase='web-command-provider-capture';const providerRows=sources.map(root=>capture(root,r=>withVolatile(r,r.entry.options.name==='@deepseek-ai/dsh-web-deepseek-api'?['web.registerProvider()','web.registerProvider()']:['web.registerProvider()']),true))
     const leafNames=['@deepseek-ai/dsh-permission-presets','@deepseek-ai/dsh-command-goal','@deepseek-ai/dsh-command-compact','@deepseek-ai/dsh-plan-mode']
     phase='web-command-leaf-roster';const leaf=registeredCommands.filter(root=>leafNames.includes(root.entry?.options?.name));demand(leaf.length===12)
     const remainingCommands=registeredCommands.filter(root=>!leaf.includes(root))
     phase='web-command-remainder-roster';demand(exact(remainingCommands.map(root=>root.entry?.options?.name),['@deepseek-ai/dsh-command-feedback','@deepseek-ai/dsh-session-log-export','@deepseek-ai/dsh-client-file-upload']))
     phase='web-command-leaf-capture';const commandRows=leaf.map(root=>{
      const name=root.entry.options.name,entryRoot=name==='@deepseek-ai/dsh-command-goal'||name==='@deepseek-ai/dsh-command-compact'
      return capture(root,r=>withVolatile(r,[name==='@deepseek-ai/dsh-command-compact'?'command-compact lifecycle':'commands.register()']),entryRoot)
     })
     const webOwner=webRow[0].owner,webEntry=orig(webOwner.entry),webRoster=priorRoster.find(x=>x.entry===webEntry&&x.uid===webOwner.uid&&orig(x.fiber?.ctx.fiber)===webOwner)
     phase='web-command-web-owner';demand(webRoster&&webOwner.entry?.options?.name==='@deepseek-ai/dsh-web'&&webOwner.provisions.size===1&&exact(webOwner.getEffects().map(x=>x.label),['ctx.provide("web")','ctx.on("loader/volatile-update")']))
     registrationGroup={actualWeb,actualCommands,webOwner,webRoster,toolRows,providerRows,commandRows,registrationPermits,remainingCommands}
     phase='session';if(joinedSessionRetirement===true){
      const one=name=>{const rows=plannedProvisions.filter(row=>row.name===name);demand(rows.length===1&&rows[0].instance===expected[name]);return rows[0]}
      phase='session-provisions';const session=one('sessionController'),skill=one('sessionSkillCatalog'),upload=one('fileUploads')
      // A real Agent's caller-owned native effect is not a generic controller
      // registration. The SAME held Factory record supplies its original
      // returned Cordis callback, and named Agent retirement must settle that
      // exact callback before its caller root is eligible to close.
      if(productGate){
       phase='session-agent-witness-count';const root=orig(ctx.fiber);demand(Array.isArray(lifecycleWitnesses)&&lifecycleWitnesses.length===ids.length&&exact(lifecycleWitnesses.map(row=>row.id),ids))
       phase='session-agent-witness';for(const witness of lifecycleWitnesses){
        const {id,agent,effect}=witness,owner=orig(witness.owner),label=effect?.[Symbol.for('cordis.effect')]?.label
        demand(orig(ctx.get('agents').get(id))===orig(agent)&&[root,session.owner].includes(owner)&&owner.uid!==null&&typeof effect==='function'&&[...owner._disposables].includes(effect)&&label===`agentLoop.lifecycle(${id})`&&!nativeAgentEffects.has(id))
        nativeAgentEffects.set(id,{id,owner,ownerUid:owner.uid,effect,label,retired:false})
       }
      }
      phase='session-permits';demand(registrationPermits.sessionController.quiet()&&registrationPermits.sessionSkillCatalog.quiet()&&registrationPermits.fileUploads.quiet())
      phase='session-dependents';demand(exact(session.dependents,[scheduleScope.root])&&exact(skill.dependents,[])&&exact(upload.dependents,[session.owner]))
      phase='session-modules';demand(session.owner.entry?.options?.name==='@deepseek-ai/dsh-api-session-controller'&&upload.owner.entry?.options?.name==='@deepseek-ai/dsh-client-file-upload')
      const captureRoot=(root,expectedEffects,serviceNames,children,heldAgentEffects=[])=>{
       const scopePhase=phase;phase=scopePhase+'-roster';const entry=orig(root.entry),roster=priorRoster.find(x=>x.entry===entry&&x.uid===root.uid&&orig(x.fiber?.ctx.fiber)===root)
       demand(roster&&nativeRegistry.includes(root)&&orig(entry.fiber.ctx.fiber)===root)
       const fibers=nativeRegistry.filter(row=>descendant(row,root))
       phase=scopePhase+'-effects';demand(fibers.length===children.length+1&&JSON.stringify(root.getEffects().map(e=>e.label).sort())===JSON.stringify([...expectedEffects,...heldAgentEffects.map(row=>row.label)].sort())&&heldAgentEffects.every(row=>row.owner===root&&[...root._disposables].includes(row.effect)&&!row.retired))
       const direct=fibers.filter(fiber=>fiber!==root)
       phase=scopePhase+'-children';demand(children.every(labels=>direct.filter(fiber=>orig(fiber.parent.fiber)===root&&exact(fiber.getEffects().map(e=>e.label),labels)).length===1))
       const selectedServices=plannedProvisions.filter(row=>fibers.includes(row.owner))
       phase=scopePhase+'-services';demand(exact(selectedServices.map(row=>row.name).sort(),serviceNames.slice().sort()))
       const pinned=fibers.map(fiber=>({fiber,epoch:fiber._runner.epoch,configuration:fiber._configRevision,committed:fiber.committed,dispose:fiber.dispose,effects:[...fiber._disposables]}))
       const unchanged=()=>pinned.every(({fiber,epoch,configuration,committed,dispose,effects})=>fiber._runner.epoch===epoch&&fiber._configRevision===configuration&&fiber.committed===committed&&fiber.dispose===dispose&&exact([...fiber._disposables],effects.filter(effect=>!heldAgentEffects.some(row=>row.owner===fiber&&row.effect===effect&&row.retired))))
       return {root,entry,roster,fibers,serviceNames,unchanged}
      }
      const sessionEffects=['ctx.provide("sessionController")','typert.resources.register("session")','typert.lookups.configure("agent")','typert.lookups.configure("session")','typert.contexts.configureHost("agent")','sessionController.fork','typert.register()','typert.register()','typert.register()','session-controller: file-upload Agent resolver','sessionProjections.onEventChanged()','session-controller.control','session-controller.promotions','ctx.on("agent/assistant-stream")','ctx.on("agent/disposed")','session-controller.assistant-streams','sessionProjections.register()','sessionProjections.register()','ctx.plugin()','ctx.plugin()','ctx.plugin()','ctx.on("session/created")','ctx.on("session/disposed")','ctx.on("agent/created")','ctx.on("agent/disposed")','ctx.on("agent/status")','ctx.on("agent/error")','ctx.on("session/event")','ctx.on("loader/volatile-update")']
      phase='session-controller';const sessionRoot=captureRoot(session.owner,sessionEffects,['sessionController','sessionSkillCatalog'],[['session-controller: /api/file'],['ctx.provide("sessionSkillCatalog")'],['ctx.on("agent/pre-step")']],[...nativeAgentEffects.values()].filter(row=>row.owner===session.owner))
      phase='session-skill-owner';demand(sessionRoot.fibers.includes(skill.owner))
      phase='session-upload';const uploadRoot=captureRoot(upload.owner,['ctx.provide("fileUploads")','file-upload: command file receipt resolver','file-upload: streaming route','ctx.on("session/event")','ctx.on("session/disposed")','ctx.on("loader/volatile-update")'],['fileUploads'],[])
      const feedback=remainingCommands.find(root=>root.entry.options.name==='@deepseek-ai/dsh-command-feedback')
      const exportRoot=remainingCommands.find(root=>root.entry.options.name==='@deepseek-ai/dsh-session-log-export')
      const feedbackRow=plannedProvisions.filter(row=>row.name==='sessionFeedback')
      phase='session-feedback-provision';demand(feedbackRow.length===1&&feedbackRow[0].dependents.length===0)
      phase='session-feedback';const feedbackRoot=captureRoot(feedback,['ctx.plugin()','commands.register()','ctx.on("loader/volatile-update")'],['sessionFeedback'],[['ctx.provide("sessionFeedback")']])
      phase='session-export';const exportOwner=captureRoot(exportRoot,['session-log-download: command','client-connection: /api/session.export Fetch route','client-connection: /api/session.markdown Fetch route','ctx.on("loader/volatile-update")'],[],[])
      phase='session-commands';const commandsRoot=captureRoot(commandRow[0].owner,['ctx.provide("commands")','ctx.on("loader/volatile-update")'],['commands'],[])
      phase='session-upload-resolver';demand(remainingCommands.includes(upload.owner)&&orig(ctx.get('fileUploads')).agentResolution.resolver!==undefined&&orig(ctx.get('fileUploads')).retainedUpdateReceiptCount()===0)
      // Confirm actual original Connection route entries, not just effect labels.
      const connection=orig(ctx.get('connection')),routes=connection.fetchRoutes
      phase='session-connection';demand(routes instanceof Map&&priorServices.some(row=>row.key==='connection'&&row.instance===connection))
      phase='session-routes';for(const [scope,paths] of [[sessionRoot,['/api/file']],[uploadRoot,['/api/session/uploadFileBinary']],[exportOwner,['/api/session.export','/api/session.markdown']]]){
       const entries=paths.map(path=>[path,routes.get(path)])
       demand(entries.every(([,entry])=>entry&&typeof entry.fetch==='function'))
       const originalUnchanged=scope.unchanged
       scope.unchanged=()=>originalUnchanged()&&connection.fetchRoutes===routes&&entries.every(([path,entry])=>routes.get(path)===entry)
       scope.confirmRoutesRemoved=()=>connection.fetchRoutes===routes&&entries.every(([path])=>!routes.has(path))
      }
      registrationGroup.sessionGroup={sessionRoot,uploadRoot,feedbackRoot,exportOwner,commandsRoot,upload:orig(ctx.get('fileUploads'))}
      phase='preset';if(registrationPermits.agentPresets){
       const preset=one('agentPresets'),permit=registrationPermits.agentPresets
       const sources=permit.sources(),root=preset.owner,entry=orig(root.entry)
       phase='preset-sources';demand(sources.length===5&&exact(sources.map(x=>x.id),['standard','chat','ptc','minimal','cordis'])&&exact(preset.dependents,sources.map(row=>row.definition)))
       const ownerRoster=priorRoster.find(row=>row.entry===entry&&row.uid===root.uid&&orig(row.fiber?.ctx.fiber)===root)
       phase='preset-owner';demand(ownerRoster&&root.entry?.options?.name==='@deepseek-ai/dsh-agent-preset-registry')
       const rows=sources.map(source=>{
        const declaration=source.definition,generation=source.generation,tree=source.tree,declEntry=orig(declaration.entry)
        const declarationRoster=priorRoster.find(row=>row.entry===declEntry&&row.uid===declaration.uid&&orig(row.fiber?.ctx.fiber)===declaration)
        phase='preset-declaration';demand(declarationRoster&&declaration.entry?.options?.name==='@deepseek-ai/dsh-agent-preset'&&declaration.getEffects().every(effect=>effect.label==='ctx.on("loader/volatile-update")')&&declaration.provisions.size===0)
        phase='preset-generation';demand(nativeRegistry.includes(generation)&&orig(generation.parent.fiber)===root&&orig(tree.ctx.fiber)===generation)
        const fibers=nativeRegistry.filter(row=>descendant(row,generation)),entries=Object.values(tree.store)
        phase='preset-tree';demand(fibers.length>0&&entries.length>0&&entries.every(item=>item.parent.tree===tree)&&fibers.every(row=>(row===generation||row.entry?.parent.tree===tree||row.entry===generation.entry)&&(row.state!==0||row.constructor.isInertPendingForUpdate?.(row)===true)))
        return {source,declaration,generation,tree,entries,fibers,declarationRoster}
       })
       phase='preset-overlap';demand(new Set(rows.flatMap(row=>row.fibers)).size===rows.reduce((count,row)=>count+row.fibers.length,0))
       registrationGroup.presetGroup={permit,root,ownerRoster,rows,descendant}
      }
      phase='model';if(registrationPermits.auxiliaryModel){
       const verify=(ok,stage)=>{if(!ok)throw Error('native-model-bind:'+stage)}
       const all=registrationPermits,modelNames=['auxiliaryModel','sessionTitle','settingsController','credentialsController','modelController','agentDefaultModel','permissionPresets','llm','authorization','piAiProviders']
       verify(registrationGroup.presetGroup&&modelNames.every(name=>all[name]?.quiet()===true),'permits')
       const provision=name=>{const rows=plannedProvisions.filter(row=>row.name===name);verify(rows.length===1,'provision');return rows[0]}
       const scope=(root,entryId,moduleName)=>{
        const entry=orig(root.entry),roster=priorRoster.find(row=>row.entry===entry&&row.uid===root.uid&&orig(row.fiber?.ctx.fiber)===root)
        verify(roster&&nativeRegistry.includes(root)&&root.entry?.id===entryId&&root.entry.options.name===moduleName,'root-identity')
        const fibers=nativeRegistry.filter(fiber=>descendant(fiber,root)),services=plannedProvisions.filter(row=>fibers.includes(row.owner))
        return {root,entry,roster,fibers,services,epoch:root._runner.epoch,revision:root._configRevision,dispose:root.dispose}
       }
       const from=(name,id,module)=>scope(provision(name).owner,'include:'+id,module)
       const fixed={
        settings:from('settingsController','settings-controller','@deepseek-ai/dsh-api-settings-controller'),
        title:from('sessionTitle','session-title','@deepseek-ai/dsh-session-title'),
        auxiliary:from('auxiliaryModel','auxiliary-model','@deepseek-ai/dsh-auxiliary-model'),
        defaultModel:from('agentDefaultModel','agent-default-model','@deepseek-ai/dsh-agent-default-model'),
        permission:from('permissionPresets','permission','@deepseek-ai/dsh-permission-presets'),
        agentLoop:from('agentLoop','agent-loop','@pair/agent-factory'),
        provider:from('piAiProviders','llm-pi-ai','@pair/llm-provider-canonical/native-dsh'),
        llm:from('llm','llm','@deepseek-ai/dsh-llm')
       }
       const aux=orig(ctx.get('auxiliaryModel')),title=orig(ctx.get('sessionTitle')),llm=orig(ctx.get('llm')),auth=orig(ctx.get('authorization'))
       const titleOwner=title.updateProviderSource()
       verify(titleOwner&&exact(provision('sessionTitle').dependents,[titleOwner]),'title-source')
       fixed.titleProvider=scope(titleOwner,'include:session-title-llm','@deepseek-ai/dsh-session-title-first-prompt-llm')
       const auxSources=aux.updateRegistrationSources(),expectedAux=provision('auxiliaryModel').dependents
       verify(auxSources.length===5&&exact(auxSources.map(x=>x.owner),expectedAux),'auxiliary-sources')
       const auxLeaves=auxSources.filter(row=>row.kind==='preference')
       verify(auxLeaves.length===4&&auxSources.filter(row=>row.kind==='task').every(row=>fixed.titleProvider.fibers.includes(row.owner)),'auxiliary-leaves')
       const slots=auxLeaves.map(row=>scope(row.owner,row.owner.entry?.id,'@deepseek-ai/dsh-auxiliary-model/slot'))
       verify(exact(slots.map(row=>row.root.entry.id),['include:auxiliary-model-session-title','include:auxiliary-model-timeline-report','include:auxiliary-model-translation','include:auxiliary-model-auto-review']),'auxiliary-slot-roster')
       const checkpoint=provision('llm').dependents.find(fiber=>fiber.entry?.id==='include:session-checkpoint-policy')
       fixed.checkpoint=scope(checkpoint,'include:session-checkpoint-policy','@deepseek-ai/dsh-session-checkpoint-policy')
       const sourceRegs=llm.updateRegistrationSources(),flowRegs=auth.updateFlowSources()
       verify(productGate?inspectNativeCanonicalProviderSources({ctx,llm,providerRoot:fixed.provider.root,sourceRegs,originalSymbol}):sourceRegs.length===3&&exact(sourceRegs.map(row=>row.kind),['adapter','directory','discovery'])&&sourceRegs.every(row=>fixed.provider.fibers.includes(row.owner)),'provider-source-roster')
       const providerFlows=flowRegs.filter(row=>fixed.provider.fibers.includes(row.owner))
       verify(providerFlows.length===2,'provider-flow-roster')
       const presetFibers=registrationGroup.presetGroup.rows.flatMap(row=>row.fibers)
       const llmDeps=provision('llm').dependents
       const earlySettings=settingsScopes.flatMap(row=>row.fibers).filter(fiber=>fixed.provider.fibers.includes(fiber))
       if(productGate){
        const consumers=inspectNativeCanonicalModelConsumers({ctx,originalSymbol,fixed,earlySettings,sessionRoot:sessionRoot.root,llmProvision:provision('llm'),settingsProvision:provision('settings'),modelControllerProvision:provision('modelController'),presetFibers,productFibers})
        verify(consumers.earlier,'earlier-model-consumers')
        verify(consumers.roster,'llm-dependency-roster')
       }else{
        const earlier=[...earlySettings,sessionRoot.root]
        verify(earlySettings.length===1&&llmDeps.includes(earlySettings[0])&&llmDeps.includes(sessionRoot.root),'earlier-model-consumers')
        const modelDeps=[fixed.settings,fixed.titleProvider,fixed.auxiliary,fixed.agentLoop,fixed.checkpoint,fixed.provider].flatMap(row=>row.fibers).filter(fiber=>!earlier.includes(fiber))
        verify(llmDeps.every(fiber=>presetFibers.includes(fiber)||modelDeps.includes(fiber)||earlier.includes(fiber))&&llmDeps.filter(fiber=>presetFibers.includes(fiber)).length===5&&llmDeps.filter(fiber=>modelDeps.includes(fiber)).length===9&&llmDeps.filter(fiber=>earlier.includes(fiber)).length===2,'llm-dependency-roster')
       }
       verify(exact(provision('agentDefaultModel').dependents,[provision('modelController').owner,sessionRoot.root])&&provision('permissionPresets').dependents.length===0,'default-permission-dependents')
       // No opaque new provision root inside this selected known graph.
       const serviceNames=(row,names)=>verify(exact(row.services.map(x=>x.name),names),'service-roster')
       serviceNames(fixed.settings,['settingsController','credentialsController','modelController']);serviceNames(fixed.title,['sessionTitle']);serviceNames(fixed.auxiliary,['auxiliaryModel']);serviceNames(fixed.defaultModel,['agentDefaultModel']);serviceNames(fixed.permission,['permissionPresets']);serviceNames(fixed.agentLoop,['agentLoop']);serviceNames(fixed.llm,['llm'])
       // The current signed six-package canonical provider has no preview
       // route service. The historical preview fixture really had five.
       // Require the exact current four from this original mounted owner,
       // not a subset of the old roster or a fabricated preview service.
       const providerNames=['pairQwenAsr','piAiProviders','pairNativeAzureSetup','pairProviderAccounts']
       if(productGate){
        verify(ctx.get('pairSdkTextPreviewRoute')===undefined&&!priorProvisions.some(row=>row.name==='pairSdkTextPreviewRoute'),'canonical-provider-preview-absent')
        serviceNames(fixed.provider,providerNames)
        verify(providerNames.every(name=>{const rows=priorProvisions.filter(row=>row.name===name);return rows.length===1&&rows[0].instance===orig(ctx.get(name))&&fixed.provider.fibers.includes(rows[0].owner)}),'canonical-provider-exact-provisions')
       }else serviceNames(fixed.provider,[...providerNames,'pairSdkTextPreviewRoute'])
       serviceNames(fixed.titleProvider,[]);serviceNames(fixed.checkpoint,[]);slots.forEach(row=>serviceNames(row,[]))
       registrationGroup.modelGroup={fixed,slots,aux, title,llm,auth,auxSources,sourceRegs,flowRegs,providerFlows,permits:all,descendant}
       if(all.deepseekAccount){
        const accountNames=['dynamicCordisRunner','cordisInspect','connectorAccounts','cliAccounts','mcpAccounts','mcpManager','mcpClientHost','deepseekAuth','deepseekAccount','authorization','credentials']
        verify(accountNames.every(n=>all[n]?.quiet()===true),'account-permits')
        const rows={
         dynamic:from('dynamicCordisRunner','cordis-host-runner','@deepseek-ai/dsh-cordis-host-runner'),
         cli:from('cliAccounts','cli-account','@deepseek-ai/dsh-cli-account'),
         mcpAccount:from('mcpAccounts','mcp-account','@deepseek-ai/dsh-mcp-account'),
         connector:from('connectorAccounts','ui-connector-account','@deepseek-ai/dsh-client-ui-connector-account'),
         mcp:from('mcpManager','mcp-manager','@deepseek-ai/dsh-mcp-manager'),
         deepseek:from('deepseekAccount','deepseek-account','@deepseek-ai/dsh-deepseek-account'),
         deepseekAuth:from('deepseekAuth','deepseek-auth','@deepseek-ai/dsh-deepseek-auth'),
         auth:from('authorization','authorization','@deepseek-ai/dsh-authorization')
        }
        for(const [key,names] of Object.entries({dynamic:['dynamicCordisRunner','cordisInspect'],cli:['cliAccounts'],mcpAccount:['mcpAccounts'],connector:['connectorAccounts'],mcp:['mcpManager','mcpClientHost'],deepseek:['deepseekAccount'],deepseekAuth:['deepseekAuth'],auth:['authorization']}))serviceNames(rows[key],names)
        const members=Object.values(rows).flatMap(row=>row.fibers)
        const priorCordis=presetFibers.filter(f=>f.entry?.options?.name==='@deepseek-ai/dsh-tool-cordis')
        const priorWeb=registrationGroup.providerRows.filter(row=>['@deepseek-ai/dsh-web-search-deepseek','@deepseek-ai/dsh-web-deepseek-api'].includes(row.root.entry?.options?.name)).flatMap(row=>row.fibers)
        verify(priorCordis.length===2&&exact(provision('cordisInspect').dependents,priorCordis)&&priorWeb.length===2&&exact(provision('deepseekAuth').dependents,priorWeb),'account-prior-consumers')
        const known=[...members,...fixed.provider.fibers,...priorCordis,...priorWeb]
        verify(new Set(members).size===members.length&&Object.values(rows).every(row=>row.services.every(service=>service.dependents.every(fiber=>known.includes(fiber)))),'account-dependency-roster')
        verify(exact(provision('connectorAccounts').dependents,[rows.mcpAccount.root])&&exact(provision('mcpManager').dependents,[rows.mcpAccount.root]),'connector-dependency-roster')
        const accountFlows=flowRegs.filter(row=>rows.deepseek.fibers.includes(row.owner))
        verify(accountFlows.length===1&&flowRegs.length===providerFlows.length+accountFlows.length,'account-flow-roster')
        const connector=orig(ctx.get('connectorAccounts')),cli=orig(ctx.get('cliAccounts')),mcpAccount=orig(ctx.get('mcpAccounts'))
        verify(connector.updateSources().length===0&&cli.updateSources().length===0&&mcpAccount.updateSources().length===0,'connector-source-roster')
        registrationGroup.modelGroup.accountGroup={rows,accountFlows,connector,cli,mcpAccount}
        if(finalPublishers){
         verify(actionGate?.quiet()===true&&recommendationGate?.quiet()===true&&!manager.busy&&['approval','userQuestions','goals','credentials'].every(name=>all[name]?.quiet()===true),'final-publisher-permits')
         const cards=orig(ctx.get('actionCards')),recommendations=orig(ctx.get('pluginRecommendations')),kinds=cards.updateKindSources()
         const creation=kinds.find(row=>row.name==='create_personalized_page'),rec=kinds.find(row=>row.name==='enable_official_plugin')
         verify(kinds.length===2&&creation&&rec&&kinds.every(row=>typeof row.quiet==='function'&&row.quiet()===true),'final-action-kind-roster')
         const final={
          creation:scope(creation.owner,'include:creation-recommendations','@deepseek-ai/dsh-creation-recommendations'),
          recommendations:scope(orig(provision('pluginRecommendations').owner.parent.fiber),'include:plugin-recommendations','@deepseek-ai/dsh-plugin-recommendations'),
          cards:from('actionCards','action-cards','@deepseek-ai/dsh-action-cards'),
          approval:from('approval','approval','@deepseek-ai/dsh-user-approval'),
          questions:from('userQuestions','user-questions','@deepseek-ai/dsh-user-questions'),
          goals:from('goals','goal','@deepseek-ai/dsh-goal'),
          goalDriver:scope(expected.goalDriverFiber,'include:goal-round-driver','@deepseek-ai/dsh-goal-round-driver'),
          manager:scope(provision('pluginManager').owner,productGate?'include:plugin-manager':'include:m4d-plugin-manager',productGate?'@deepseek-ai/dsh-plugin-manager':provision('pluginManager').owner.entry?.options?.name)
         }
         verify(productGate?final.manager.root.entry.options.name==='@deepseek-ai/dsh-plugin-manager':final.manager.root.entry.options.name.endsWith('/plugin-manager/lib/index.js'),'final-manager-origin')
         for(const [key,names] of Object.entries({creation:[],recommendations:['pluginRecommendations'],cards:['actionCards'],approval:['approval'],questions:['userQuestions'],goals:['goals'],goalDriver:[],manager:['pluginManager']}))serviceNames(final[key],names)
         const priorGoal=provision('goals').dependents.filter(f=>[...presetFibers,...registrationGroup.commandRows.flatMap(row=>row.fibers)].includes(f)&&['@deepseek-ai/dsh-tool-goal','@deepseek-ai/dsh-command-goal'].includes(f.entry?.options?.name))
         verify(final.recommendations.fibers.includes(rec.owner)&&final.creation.fibers.includes(creation.owner)&&priorGoal.filter(f=>f.entry.options.name==='@deepseek-ai/dsh-tool-goal').length===3&&priorGoal.filter(f=>f.entry.options.name==='@deepseek-ai/dsh-command-goal').length===3&&exact(provision('goals').dependents,[final.goalDriver.root,...priorGoal]),'final-functional-owner-roster')
         const consumers=[final.creation.root,final.recommendations.root,provision('pluginRecommendations').owner]
         const presetManager=provision('pluginManager').dependents.filter(f=>presetFibers.includes(f)&&f.entry?.options?.name==='@deepseek-ai/dsh-plugin-manager/tools')
         verify(presetManager.length===3&&exact(provision('actionCards').dependents,consumers)&&exact(provision('pluginManager').dependents,[...consumers,...presetManager]),'final-manager-dependency-roster')
         const askTools=provision('userQuestions').dependents.filter(f=>presetFibers.includes(f)&&f.entry?.options?.name==='@deepseek-ai/dsh-tool-ask-user')
         verify(exact(provision('approval').dependents,[fixed.permission.root])&&askTools.length===3&&exact(provision('userQuestions').dependents,askTools),'final-human-dependency-roster')
         verify(typeof all.credentials.retireWatcher==='function'&&typeof all.credentials.confirmWatcherRetired==='function'&&typeof all.goals.armDriverRetirement==='function','final-physical-owner-contract')
         registrationGroup.modelGroup.finalPublisherGroup={final,cards,recommendations,kinds}
        }
       }
      }
     }
    }
    phase='autonomous';if(observeAutonomousOwners===true&&finalPublishers){
     const one=(name)=>{const rows=plannedProvisions.filter(row=>row.name===name&&row.instance===expected[name]);demand(rows.length===1&&rows[0].impl===expected.autonomousProvisions[name]&&rows[0].owner===expected.autonomousFibers[name]);return rows[0]}
     phase='autonomous-provisions';const workspace=one('workspaceChanges'),spill=one('spillStore'),modules=one('clientModules'),otel=process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1'?one('otel'):undefined
     const owner=(id,name)=>{const rows=priorRoster.filter(row=>row.id===id&&row.name===name&&row.fiber);demand(rows.length===1);return orig(rows[0].fiber.ctx.fiber)}
     phase='autonomous-loader';const deliverable=owner('include:ui-deliverables','@deepseek-ai/dsh-client-ui-deliverables')
     const clientHmr=owner('include:client-hmr','@deepseek-ai/dsh-client-hmr')
     const capture=(root,services,labels,children=[])=>{
      phase='autonomous-'+root.entry?.options?.id;const rosterRow=priorRoster.find(row=>orig(row.fiber?.ctx.fiber)===root&&row.entry===orig(root.entry)&&row.uid===root.uid)
      const rows=nativeRegistry.filter(f=>descendant(f,root))
      demand(rosterRow&&root.uid!==null&&exact(rows,[root,...children])&&exact([...root.provisions].map(x=>x.name),services)&&root.getEffects().map(x=>x.label).sort().join('\0')===labels.slice().sort().join('\0'))
      return {root,rows,rosterRow,epoch:root._runner.epoch,revision:root._configRevision,labels:rows.map(f=>[f,f.getEffects().map(x=>x.label)])}
     }
     phase='autonomous-hmr-child';const hmrChildren=nativeRegistry.filter(f=>f!==clientHmr&&descendant(f,clientHmr));demand(hmrChildren.length===1);phase='autonomous-hmr-child-provision';demand(exact([...hmrChildren[0].provisions].map(x=>x.name),['pluginEvents']));phase='autonomous-hmr-child-effects';demand(exact(hmrChildren[0].getEffects().map(x=>x.label),['ctx.provide("pluginEvents")','client-hmr: plugin event followers']))
     phase='autonomous-module-child';const moduleChildren=nativeRegistry.filter(f=>f!==modules.owner&&descendant(f,modules.owner));demand(moduleChildren.length===1&&moduleChildren[0].provisions.size===0&&exact(moduleChildren[0].getEffects().map(x=>x.label),['client-modules: bundle route']))
     phase='autonomous-dependents';demand(exact(workspace.dependents,[deliverable])&&exact(modules.dependents,[clientHmr,...hmrChildren]))
     let otelScope
     if(otel){
      phase='autonomous-otel';const children=nativeRegistry.filter(f=>f!==otel.owner&&descendant(f,otel.owner))
      demand(otel.dependents.length===0&&children.length===1&&children[0].provisions.size===0&&exact(children[0].getEffects().map(x=>x.label),['otel executionEnvironment sandbox cache']))
      demand(typeof ctx.get('otel').confirmUpdateOwnerQuiet==='function'&&ctx.get('otel').confirmUpdateOwnerQuiet()===true)
      otelScope=capture(otel.owner,['otel'],['ctx.provide("otel")','ctx.plugin()','otel executionEnvironment background probes','ctx.on("loader/volatile-update")'],children)
     }
     autonomousScopes={...(otelScope?{otel:otelScope}:{}),
      deliverable:capture(deliverable,[],['client-connection: /api/present.host Fetch route','client-connection: /api/changes.summary Fetch route','anonymous','client-connection: /api/present.open Fetch route','client-connection: /api/changes.open Fetch route','client-connection: /api/changes.diff Fetch route','ctx.on("loader/volatile-update")']),
      workspace:capture(workspace.owner,['workspaceChanges'],['anonymous','ctx.provide("workspaceChanges")','ctx.on("session/event")','ctx.on("session/disposed")','ctx.on("agent/turn-stopping")','ctx.on("fs/write-intent")','ctx.on("fs/edit-intent")','ctx.on("fs/delete-intent")','ctx.on("tools/pre-execute")','ctx.on("loader/volatile-update")']),
      spill:capture(spill.owner,['spillStore'],['ctx.provide("spillStore")','spill-local cleanup sweep','ctx.on("loader/volatile-update")']),
      clientHmr:capture(clientHmr,[],['client-hmr: bundle watches','ctx.plugin()','ctx.on("loader/volatile-update")'],hmrChildren),
      modules:capture(modules.owner,['clientModules'],['ctx.provide("clientModules")','ctx.on("internal/plugin")','ctx.on("internal/plugin")','ctx.on("internal/status")','client-modules: synced configuration watches','ctx.plugin()','ctx.on("webserver/index-inject")','ctx.on("loader/volatile-update")'],moduleChildren)
     }
     if(connectionGate&&finalPublishers){
      phase='final-transport-bind'
      phase='final-transport-panel-provision';const panel=plannedProvisions.filter(row=>row.name==='pairPlannedUpdateQualification');demand(panel.length===1&&panel[0].dependents.length===0)
      const panelRoot=orig(panel[0].owner.entry?.fiber?.ctx.fiber),panelChildren=nativeRegistry.filter(f=>f!==panelRoot&&descendant(f,panelRoot))
      phase='final-transport-gateway-provision';const gatewayRow=plannedProvisions.filter(row=>row.name==='typertGateway'&&row.instance===orig(owners.typertGateway));demand(gatewayRow.length===1)
      const gatewayRoot=gatewayRow[0].owner,gatewayChildren=nativeRegistry.filter(f=>f!==gatewayRoot&&descendant(f,gatewayRoot))
      phase='final-transport-device-provision';const deviceRow=plannedProvisions.filter(row=>row.name==='deviceHub'&&row.instance===orig(owners.deviceHub));demand(deviceRow.length===1)
      const remotesEntry=priorRoster.find(row=>row.id===(productGate?'include:api-remotes':'include:m4d-api-remotes')&&row.fiber&&(!productGate||row.name==='@deepseek-ai/dsh-api-remotes')),remotesRoot=orig(remotesEntry?.fiber.ctx.fiber)
      phase='final-transport-panel-child';demand(panelRoot&&panelChildren.length===1&&panelChildren[0]===panel[0].owner&&exact(panelChildren[0].getEffects().map(x=>x.label),['ctx.provide("pairPlannedUpdateQualification")','pair-enterprise-update-qualification: exact read-only status','pair-enterprise-update-qualification: owner route']))
      phase='final-transport-gateway-children';demand(gatewayChildren.length===2&&gatewayChildren.every(f=>f.provisions.size===0)&&gatewayChildren.some(f=>exact(f.getEffects().map(x=>x.label),['client-connection: /api rpc interceptor']))&&gatewayChildren.some(f=>exact(f.getEffects().map(x=>x.label),['api-gateway: application readiness','api-gateway: /api/remote.mux WebSocket'])))
      phase='final-transport-gateway-deps';demand(exact(gatewayRow[0].dependents,[remotesRoot,registrationGroup.sessionGroup.sessionRoot.root,panel[0].owner]))
      const transportCapture=(root,services,labels,children=[])=>capture(root,services,[...labels,...(root.getEffects().some(e=>e.label==='ctx.on("loader/volatile-update")')?['ctx.on("loader/volatile-update")']:[])],children)
      const forwardedEvents=['agent-preset/selected','approval/request','api-session/activity','api-session/added','api-session/error','api-session/removed','api-session/status','auxiliary-model/changed','commands/change','deepseek-account/session-expired','deepseek-account/model-sign-in-required','credentials/record-updated','credentials/reference-updated','goal/activation-changed','cordis/request-run','cordis/request-run-resolved','cordis/dynamic-package','cordis/dynamic-retract','cordis/inspect-query','cordis/inspect-query-resolved','llm/adapters-updated','llm/models-updated','permission-presets/catalog-changed','plugin-manager/changed','plugin-manager/install-log','plugin-manager/install-state','plugin-manager/update-state','plugin-market/changed','settings/document-updated','schedule/changed','user-questions/request','web/providers-changed']

      transportScopes={
       panel:transportCapture(panelRoot,[],['ctx.plugin()'],panelChildren),
       remotes:transportCapture(remotesRoot,[],['api-remotes: forwarded Cordis event source',...forwardedEvents.map(name=>'ctx.on('+JSON.stringify(name)+')')]),
       gateway:transportCapture(gatewayRoot,['typertGateway'],['ctx.provide("typertGateway")','ctx.on("internal/service")','ctx.plugin()','ctx.plugin()'],gatewayChildren),
       device:transportCapture(deviceRow[0].owner,['deviceHub'],['ctx.provide("deviceHub")','device-hub: recognition','device-hub: directory lifetime'])
      }
     }

    }
    if(connectionGate){
     phase='connection-compatibility-peer'
     const connection=orig(owners.connection),peer=connection.browserPeer,root=orig(peer.ctx.fiber)
     demand(nativeRegistry.includes(root)&&root.uid!==null&&root.provisions.size===0&&exact(root.getEffects().map(x=>x.label),['client-connection: Peer lifetime'])&&nativeRegistry.filter(f=>descendant(f,root)).length===1)
     // The exact existing in-process compatibility Peer is distinct from
     // the physical authenticated Token Peer and retained browser wire.
     compatibilityScope={root,peer,epoch:root._runner.epoch,revision:root._configRevision}
    }
    phase='final';const scopes=[...namedScopes.values(),scheduleScope,...settingsScopes??[],...registrationGroup?.toolRows??[],...registrationGroup?.providerRows??[],...registrationGroup?.commandRows??[]]
    demand(new Set([...scopes.flatMap(row=>row.fibers),...productFibers]).size===scopes.reduce((n,row)=>n+row.fibers.length,0)+productFibers.size&&healthy());check()
    }catch(error){if(sessionUiRetired&&!(typeof error?.message==='string'&&/^native-model-bind:[a-z-]+$/.test(error.message)))throw Error('native-selected-bind:'+phase);throw error}
   }
   const prepareOwnedRootWitness=(confirmAdmission)=>{
    const root=orig(ctx.fiber);demand(productGate?.allDrained()&&productRetirement.length===4&&typeof confirmAdmission==='function'&&healthy()&&quiet()&&root.uid===0&&root.runtime===null&&nativeRegistry&&exact(registry(),nativeRegistry));check()
    const remaining=Math.floor(deadline-performance.now());demand(remaining>0)
    const permit=root.constructor.prepareOwnedRootUpdateClosure(root,[root,...nativeRegistry],remaining,true,nativeRegistry.filter(f=>f.constructor.isInertPendingForUpdate(f)),()=>confirmAdmission()===true&&productGate.allDrained()&&healthy()&&quiet())
    demand(permit.kind==='observed-native-named-closure'&&permit.valid());check();return permit
   }
   const retireProductOwners=async(signal)=>{
    if(!productGate)return []
    const root=orig(ctx.fiber);demand(root.constructor.hasOwnedRootUpdateWitness(root)===true&&productGate.allDrained()&&productRetirement.length===4&&healthy()&&quiet());check()
    const terminal=[]
    for(const row of productRetirement){
     const {scope,rosterRow,services}=row;observeDrain(observe,'product-retire-owner',scope.name);signal.throwIfAborted();demand(healthy()&&productGate.valid()&&scope.permit.valid()&&scope.permit.quiet());check()
     const current=registry().filter(f=>scope.fibers.includes(f));demand(exact(current,scope.fibers)&&orig(scope.root.entry)===scope.entry&&scope.root.uid===scope.rootUid)
     const activeRows=provisions().filter(p=>scope.fibers.includes(p.owner));demand(activeRows.every(p=>p.dependents.every(f=>scope.fibers.includes(f))))
     observeDrain(observe,'product-retire-witness',scope.name);const permit=scope.root.constructor.prepareNamedUpdateClosure(scope.root,scope.fibers,Math.max(1,Math.floor(deadline-performance.now())),true,scope.fibers.filter(f=>f.constructor.isInertPendingForUpdate(f)));observeDrain(observe,'product-retire-witness',scope.name,permit)
     demand(permit.kind==='observed-native-named-closure'&&permit.valid());check()
     const armed=loaderGate.armNamedRootRetirement(scope.root);check()
     observeDrain(observe,'product-retire-close',scope.name);const closed=await permit.closeThroughOriginalOwner(()=>scope.root.dispose());observeDrain(observe,'product-retire-close-result',scope.name,closed)
     demand(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===scope.fibers.length&&scope.root.uid===null&&armed.finish()===true);check()
     observeDrain(observe,'product-retire-confirm',scope.name);const digest=await productGate.confirmRetired(scope,signal);check();observeDrain(observe,'product-retire-confirmed',scope.name)
     retiredLoaderRows.set(rosterRow,scope.root);for(const fiber of scope.fibers)retiredScopes.add(fiber)
     for(const service of services)if(priorServices.some(x=>x.key===service.name&&x.instance===service.instance))retiredServices.add(service.name)
     demand(healthy());check();terminal.push(Object.freeze({owner:scope.name,owners:closed.owners,effects:closed.effects,disposalSha256:digest}))
     while(!quiet()){demand(healthy());signal.throwIfAborted();check();await new Promise(resolve=>setTimeout(resolve,5))}
    }
    demand(productGate.allRetired()&&healthy()&&quiet());check();return terminal
   }
   const closeNativeScope=async(row,close,afterConfirmed)=>{
    demand(row&&row.permit.valid()===true&&healthy());check()
    const receipt=await row.permit.closeThroughOriginalOwner(close)
    demand(receipt.kind==='closed-native-named-fiber-qualification'&&receipt.owners===row.fibers.length&&receipt.stopAuthorized===false)
    for(const fiber of row.fibers)retiredScopes.add(fiber)
    afterConfirmed?.();demand(healthy());check()
   }
   const aroundOwnerClose=(id,close)=>closeNativeScope(namedScopes?.get(id),close,()=>{
    const effect=nativeAgentEffects.get(id);if(!effect)return
    demand(!effect.retired&&effect.owner.uid===effect.ownerUid&&![...effect.owner._disposables].includes(effect.effect)&&ctx.get('agents').get(id)===undefined)
    effect.retired=true
   })
   const aroundScheduleClose=close=>closeNativeScope(scheduleScope,close)
   const waitForWire=async(predicate)=>{
    while(!predicate()){demand(healthy());check();await new Promise(resolve=>setTimeout(resolve,5))}
    demand(healthy());check()
   }
   const finalStreams=plannedUiBinding?.finalStreams??[]
   const finalTransport=finalStreams.length===3
   const markFinal=(endpoint,signals)=>{
    if(!finalTransport)return
    const row=finalStreams.find(item=>item.endpoint===endpoint)
    demand(row&&signals.length===1&&signals[0]===row.signal&&healthy())
    check();row.mark(plannedUiBinding.grant)
   }
   const beforeWorkspaceClose=async(confirmBusiness)=>{
    demand(joinedSelected===true&&!feedRetired&&healthy()&&typeof remotes.drained==='function')
    await waitForWire(()=>remotes.drained()&&feed.quiet()===true&&gateway.observeTransport(feed.sources,device.sources).idle===true)
    confirmBusiness();check()
    await feed.retire(()=>{confirmBusiness();check();markFinal('workspace/follow',feed.sources)},check)
    feedRetired=true
    demand(feed.confirmRetired()===true&&healthy());check()
    await waitForWire(()=>{const now=gateway.observeTransport([],device.sources);return now.idle===true&&exact(now.sockets,wire.sockets)&&now.events===wire.events&&wire.workspace.every(row=>row.ended())&&web.observeTransport(now.sockets)===true})
   }
   const markWorkspaceClosed=()=>{demand(feedRetired&&feed.confirmNamedRetiredAfterPublisher?.()===true);workspaceClosed=true;demand(healthy());check()}
   const retirePresence=async()=>{
    demand(workspaceClosed&&devicePhase==='live'&&healthy()&&remotes.drained())
    device.retire(()=>{demand(healthy());check();markFinal('deviceHub/presence',device.sources)});devicePhase='retiring'
    await waitForWire(()=>{const now=gateway.observeTransport();return device.confirmRetired()===true&&now.idle===true&&exact(now.sockets,wire.sockets)&&now.events===wire.events&&wire.presence.every(row=>row.ended())&&web.observeTransport(now.sockets)===true})
    devicePhase='retired';demand(healthy()&&remotes.drained());check()
    return Object.freeze({workspaceFeedRetired:true,devicePresenceRetired:true,remoteEventsDrained:true,remoteSourceStillOpen:true,nativeSelectedFibersRetired:retiredScopes.size,stopAuthorized:false})
   }
   const retireHeldLifecycle=async()=>{
    demand(joinedSelected===true&&devicePhase==='retired'&&workspaceClosed&&healthy()&&remotes.drained())
    demand(typeof owners.loader.ownsUpdateInputPermit==='function'&&owners.loader.ownsUpdateInputPermit(loaderGate)===true)
    check()
    observeDrain(observe,'lifecycle-hmr');const receipt=await hmr.retire(deadline,loaderGate)
    demand(receipt.kind==='retired-hmr-loader-input-qualification'&&receipt.valid()===true&&owners.loader.ownsUpdateInputPermit(loaderGate)===true&&healthy())
    await waitForWire(()=>remotes.drained())
    demand(receipt.valid()===true&&owners.loader.ownsUpdateInputPermit(loaderGate)===true&&healthy());check()
    observeDrain(observe,'lifecycle-settings');for(const row of settingsScopes??[]){
     demand(settings.quiet()&&settings.sources().map(orig).includes(row.root)&&healthy());check()
     settings.arm(row.root)
     await closeNativeScope(row,()=>row.root.dispose())
     demand(settings.finish()===true&&healthy());check()
     await waitForWire(()=>settings.quiet()&&remotes.drained())
    }
    demand(settings?.readyToClose()===true&&healthy()&&receipt.valid()===true);check()
    const settingsRoot=orig(ctx.get('settings'))
    demand(settingsRoot===orig(owners.settings)&&settingsRoot.closed===false&&settingsRoot.scheduled===false)
    const named=settingsOwner.constructor.prepareNamedUpdateClosure(settingsOwner,[settingsOwner],Math.max(1,Math.floor(deadline-performance.now())),true)
    demand(named.kind==='observed-native-named-closure'&&named.valid()===true&&healthy());check()
    demand(typeof loaderGate.armNamedRootRetirement==='function');const expectedLoader=loaderGate.armNamedRootRetirement(settingsOwner);check()
    const closed=await named.closeThroughOriginalOwner(()=>settingsOwner.dispose())
    demand(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===1&&settingsRoot.closed===true&&ctx.get('settings')===undefined)
    demand(expectedLoader.finish()===true)
    settingsRetired=true;retiredServices.add('settings');retiredLoaderRows.set(settingsRosterRow,settingsOwner);retiredScopes.add(settingsOwner)
    demand(healthy()&&receipt.valid()===true);check()
    await waitForWire(()=>remotes.drained())
    let registrations={}
    if(joinedRegistrationRetirement===true){
     observeDrain(observe,'lifecycle-web-command');const group=registrationGroup;demand(group&&ctx.get('agents').list().length===0)
     const closeRegistration=async(row,validate)=>{
      demand(row.permit.valid()===true&&healthy()&&receipt.valid()===true&&validate());check()
      const armed=row.entry?loaderGate.armNamedRootRetirement(row.root):undefined;check()
      const closed=await row.permit.closeThroughOriginalOwner(()=>row.root.dispose())
      demand(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===1&&row.root.uid===null)
      if(armed)demand(armed.finish()===true)
      if(row.roster)retiredLoaderRows.set(row.roster,row.root)
      retiredScopes.add(row.root)
      demand(healthy()&&receipt.valid()===true);check()
      await waitForWire(()=>remotes.drained()&&validate())
     }
     const webQuiet=()=>group.registrationPermits.web.quiet()===true&&ctx.get('agents').list().length===0
     const commandQuiet=()=>group.registrationPermits.commands.quiet()===true&&ctx.get('agents').list().length===0
     for(const row of group.toolRows)await closeRegistration(row,webQuiet)
     for(const row of group.providerRows){
      demand(group.actualWeb.updateSources().map(orig).includes(row.root))
      await closeRegistration(row,webQuiet)
      demand(!group.actualWeb.updateSources().map(orig).includes(row.root));check()
     }
     demand(group.actualWeb.updateSources().length===0&&webQuiet()&&healthy())
     const namedWeb=group.webOwner.constructor.prepareNamedUpdateClosure(group.webOwner,[group.webOwner],Math.max(1,Math.floor(deadline-performance.now())),true)
     demand(namedWeb.kind==='observed-native-named-closure'&&namedWeb.valid()===true);check()
     const armedWeb=loaderGate.armNamedRootRetirement(group.webOwner);check()
     const closedWeb=await namedWeb.closeThroughOriginalOwner(()=>group.webOwner.dispose())
     demand(closedWeb.kind==='closed-native-named-fiber-qualification'&&closedWeb.owners===1&&group.webOwner.uid===null&&ctx.get('web')===undefined&&armedWeb.finish()===true)
     retiredLoaderRows.set(group.webRoster,group.webOwner);retiredServices.add('web');retiredScopes.add(group.webOwner)
     demand(healthy()&&receipt.valid()===true);check()
     await waitForWire(()=>remotes.drained()&&commandQuiet())
     for(const row of group.commandRows){
      demand(group.actualCommands.updateSources().map(orig).includes(row.root))
      await closeRegistration(row,commandQuiet)
      demand(!group.actualCommands.updateSources().map(orig).includes(row.root));check()
     }
     demand(exact(group.actualCommands.updateSources().map(orig),group.remainingCommands)&&healthy()&&receipt.valid()===true&&commandQuiet())
     registrations={nativeWebConsumerScopesRetired:group.toolRows.length,nativeWebProviderScopesRetired:group.providerRows.length,nativeWebRegistryClosed:true,nativeCommandRegistrationScopesRetired:group.commandRows.length,nativeCommandRemainingSources:group.remainingCommands.length,commandsStillOpen:true}
     if(joinedSessionRetirement===true){
      observeDrain(observe,'lifecycle-session');const sg=group.sessionGroup;demand(sg)
      const closeRoot=async(row,validate)=>{
       demand(row.unchanged()&&healthy()&&receipt.valid()===true&&validate());check()
       const permit=row.root.constructor.prepareNamedUpdateClosure(row.root,row.fibers,Math.max(1,Math.floor(deadline-performance.now())),true)
       demand(permit.kind==='observed-native-named-closure'&&permit.valid()===true);check()
       const armed=loaderGate.armNamedRootRetirement(row.root);check()
       const closed=await permit.closeThroughOriginalOwner(()=>row.root.dispose())
       demand(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===row.fibers.length&&armed.finish()===true&&row.serviceNames.every(name=>ctx.get(name)===undefined)&&(!row.confirmRoutesRemoved||row.confirmRoutesRemoved()))
       for(const name of row.serviceNames)retiredServices.add(name)
       for(const fiber of row.fibers)retiredScopes.add(fiber)
       retiredLoaderRows.set(row.roster,row.root)
       demand(healthy()&&receipt.valid()===true);check()
       await waitForWire(()=>remotes.drained())
      }
      const sessionQuiet=()=>group.registrationPermits.sessionController.quiet()===true&&group.registrationPermits.sessionSkillCatalog.quiet()===true&&group.registrationPermits.fileUploads.quiet()===true&&commandQuiet()
      await closeRoot(sg.sessionRoot,sessionQuiet)
      demand(sg.upload.agentResolution.resolver===undefined&&sg.upload.retainedUpdateReceiptCount()===0)
      await closeRoot(sg.uploadRoot,()=>group.registrationPermits.fileUploads.quiet()&&commandQuiet())
      demand(!group.actualCommands.updateSources().map(orig).includes(sg.uploadRoot.root)&&group.actualCommands.fileReceipts.resolver===undefined)
      await closeRoot(sg.feedbackRoot,commandQuiet)
      demand(!group.actualCommands.updateSources().map(orig).includes(sg.feedbackRoot.root))
      await closeRoot(sg.exportOwner,commandQuiet)
      demand(group.actualCommands.updateSources().length===0)
      await closeRoot(sg.commandsRoot,commandQuiet)
      registrations={...registrations,nativeSessionControllerScopesRetired:sg.sessionRoot.fibers.length,nativeFileUploadsClosed:true,nativeFeedbackScopesRetired:sg.feedbackRoot.fibers.length,nativeSessionExportClosed:true,nativeConnectionRoutesRemoved:4,nativeCommandRemainingSources:0,commandsStillOpen:false}
      if(group.presetGroup){
       observeDrain(observe,'lifecycle-preset');const pg=group.presetGroup, selected=[]
       const verifyPreset=(ok,stage,category=stage)=>{if(!ok){observeDrain(observe,'lifecycle-preset-refused',undefined,{reason:'native-preset-retirement:'+category});throw Error('native-preset-retirement:'+stage)}}
       verifyPreset(pg.permit.readyToRetire()&&healthy()&&receipt.valid()===true,'owner-ready');check()
       for(const row of pg.rows){
        verifyPreset(pg.permit.readyToRetire()&&pg.permit.sources().some(x=>x.id===row.source.id&&x.definition===row.declaration&&x.generation===row.generation&&x.tree===row.tree)&&exact(Object.values(row.tree.store),row.entries),'source-roster');check()
        const live=registry().filter(fiber=>pg.descendant(fiber,row.generation)),remaining=row.fibers.filter(fiber=>!retiredScopes.has(fiber))
        verifyPreset(exact(live,remaining)&&remaining.includes(row.generation)&&healthy()&&receipt.valid()===true,'generation-roster')
        const pending=remaining.filter(fiber=>fiber.state===0)
        const generation=row.generation.constructor.prepareNamedUpdateClosure(row.generation,remaining,Math.max(1,Math.floor(deadline-performance.now())),true,pending)
        const declaration=row.declaration.constructor.prepareNamedUpdateClosure(row.declaration,[row.declaration],Math.max(1,Math.floor(deadline-performance.now())),true)
        observeDrain(observe,'lifecycle-preset-generation-witness',undefined,generation);observeDrain(observe,'lifecycle-preset-declaration-witness',undefined,declaration)
        verifyPreset(generation.kind==='observed-native-named-closure'&&generation.valid()===true&&declaration.kind==='observed-native-named-closure'&&declaration.valid()===true,'native-witness-'+generation.kind+'-'+declaration.kind,'native-witness')
        let closedGeneration
        const armedPreset=pg.permit.armRetire(row.source.id,row.declaration,row.generation,async close=>{
         closedGeneration=await generation.closeThroughOriginalOwner(close);observeDrain(observe,'lifecycle-preset-generation-result',undefined,closedGeneration)
         if(closedGeneration.kind!=='closed-native-named-fiber-qualification'||closedGeneration.owners!==remaining.length){if(process.platform!=='win32')console.log('NATIVE_PRESET_GENERATION_UNCONFIRMED',JSON.stringify({id:row.source.id,receipt:closedGeneration}));demand(false)}
        })
        const armed=loaderGate.armNamedRootRetirement(row.declaration,{tree:row.tree,root:row.generation,entries:row.entries});check()
        const closed=await declaration.closeThroughOriginalOwner(()=>row.declaration.dispose());observeDrain(observe,'lifecycle-preset-declaration-result',undefined,closed)
        verifyPreset(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===1&&closedGeneration?.kind==='closed-native-named-fiber-qualification'&&armed.finish()===true&&armedPreset.finish()===true,'actual-closure-'+closed.kind+'-'+(closed.reason??'ok')+'-'+(closedGeneration?.kind??'missing')+'-'+(closedGeneration?.reason??'ok'),'actual-closure')
        retiredLoaderRows.set(row.declarationRoster,row.declaration);retiredScopes.add(row.declaration)
        for(const fiber of remaining)retiredScopes.add(fiber)
        demand(healthy()&&receipt.valid()===true&&pg.permit.readyToRetire());check()
        await waitForWire(()=>remotes.drained())
        selected.push({id:row.source.id,owners:closedGeneration.owners,effects:closedGeneration.effects})
       }
       demand(pg.permit.sources().length===0&&pg.permit.readyToRetire()&&healthy()&&receipt.valid()===true)
       const named=pg.root.constructor.prepareNamedUpdateClosure(pg.root,[pg.root],Math.max(1,Math.floor(deadline-performance.now())),true)
       demand(named.kind==='observed-native-named-closure'&&named.valid()===true)
       const armed=loaderGate.armNamedRootRetirement(pg.root);check()
       const closed=await named.closeThroughOriginalOwner(()=>pg.root.dispose())
       demand(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===1&&armed.finish()===true&&ctx.get('agentPresets')===undefined)
       retiredLoaderRows.set(pg.ownerRoster,pg.root);retiredServices.add('agentPresets');retiredScopes.add(pg.root)
       demand(healthy()&&receipt.valid()===true);check()
       await waitForWire(()=>remotes.drained())
       registrations={...registrations,nativePresetDefinitionsRetired:selected,nativePresetRegistryClosed:true}
      }
      if(group.modelGroup){
       const mg=group.modelGroup, {fixed,permits}=mg, selected=[]
       const verifyModel=(ok,code)=>{if(!ok)throw Error('native-model-retirement:'+code)}
       const currentSources=(rows,now)=>rows.length===now.length&&rows.every(row=>now.some(x=>x.token===row.token&&x.owner===row.owner&&x.kind===row.kind))
       const currentFlows=(rows,now)=>rows.length===now.length&&rows.every(row=>now.some(x=>x.flow===row.flow&&x.owner===row.owner))
       let auxSources=[...mg.auxSources]
       const closeModel=async(row,code,valid=()=>true)=>{observeDrain(observe,'lifecycle-model-'+code)
        verifyModel(healthy()&&receipt.valid()===true&&row.root._runner.epoch===row.epoch&&row.root._configRevision===row.revision&&row.root.dispose===row.dispose&&valid(),code+'-owner')
        const live=registry().filter(fiber=>mg.descendant(fiber,row.root)),remaining=row.fibers.filter(fiber=>!retiredScopes.has(fiber))
        verifyModel(exact(live,remaining)&&remaining.includes(row.root),code+'-roster')
        const pending=remaining.filter(fiber=>fiber.state===0)
        const witness=row.root.constructor.prepareNamedUpdateClosure(row.root,remaining,Math.max(1,Math.floor(deadline-performance.now())),true,pending)
        verifyModel(witness.kind==='observed-native-named-closure'&&witness.valid()===true,code+'-witness');check()
        const arm=loaderGate.armNamedRootRetirement(row.root);check()
        const closed=await witness.closeThroughOriginalOwner(()=>row.root.dispose())
        verifyModel(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===remaining.length&&arm.finish()===true&&row.services.every(x=>ctx.get(x.name)===undefined),code+'-actual-close')
        for(const x of row.services)retiredServices.add(x.name)
        for(const fiber of remaining)retiredScopes.add(fiber)
        retiredLoaderRows.set(row.roster,row.root);selected.push({group:code,owners:closed.owners,effects:closed.effects})
        verifyModel(healthy()&&receipt.valid()===true,code+'-after-owner');check()
        await waitForWire(()=>remotes.drained())
       }
       const stillAux=()=>permits.auxiliaryModel.quiet()&&currentSources(auxSources,mg.aux.updateRegistrationSources())
       await closeModel(fixed.settings,'settings-controller',()=>permits.settingsController.quiet()&&permits.credentialsController.quiet()&&permits.modelController.quiet())
       await closeModel(fixed.titleProvider,'title-provider',()=>permits.sessionTitle.quiet()&&stillAux()&&mg.title.updateProviderSource()===fixed.titleProvider.root)
       auxSources=auxSources.filter(row=>!fixed.titleProvider.fibers.includes(row.owner))
       verifyModel(mg.title.updateProviderSource()===undefined&&permits.sessionTitle.quiet()&&stillAux(),'title-provider-source')
       for(const slot of mg.slots){
        await closeModel(slot,'auxiliary-slot',stillAux)
        auxSources=auxSources.filter(row=>!slot.fibers.includes(row.owner));verifyModel(stillAux(),'auxiliary-slot-source')
       }
       verifyModel(auxSources.length===0&&mg.aux.list().length===0,'auxiliary-empty')
       await closeModel(fixed.auxiliary,'auxiliary-model',stillAux)
       await closeModel(fixed.title,'title',()=>permits.sessionTitle.quiet()&&mg.title.updateProviderSource()===undefined)
       await closeModel(fixed.defaultModel,'default-model',()=>permits.agentDefaultModel.quiet())
       await closeModel(fixed.permission,'permission',()=>permits.permissionPresets.quiet())
       await closeModel(fixed.checkpoint,'checkpoint-policy')
       await closeModel(fixed.agentLoop,'agent-loop',()=>ctx.get('agents').list().length===0)
       const remainingFlows=mg.flowRegs.filter(row=>!mg.providerFlows.includes(row))
       verifyModel(permits.llm.quiet()&&permits.authorization.quiet()&&permits.piAiProviders.quiet()&&currentSources(mg.sourceRegs,mg.llm.updateRegistrationSources())&&currentFlows(mg.flowRegs,mg.auth.updateFlowSources()),'provider-preflight')
       const llmArm=permits.llm.armNamedRetirement([...new Set(mg.sourceRegs.map(row=>row.owner))])
       const authArm=permits.authorization.armNamedRetirement([...new Set(mg.providerFlows.map(row=>row.owner))])
       await closeModel(fixed.provider,'canonical-provider',()=>permits.llm.valid()&&permits.authorization.valid()&&permits.piAiProviders.quiet())
       const profileUse=Reflect.getOwnPropertyDescriptor(orig(ctx.get('profileContext')),Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
       verifyModel(profileUse&&typeof profileUse.quiet==='function','profile-use-owner')
       await waitForWire(()=>profileUse.quiet()===true)
       verifyModel(llmArm.finish()===true&&authArm.finish()===true&&currentFlows(remainingFlows,mg.auth.updateFlowSources())&&mg.llm.updateRegistrationSources().length===0,'provider-registration-terminal')
       await closeModel(fixed.llm,'llm-registry',()=>permits.llm.quiet()&&mg.llm.updateRegistrationSources().length===0&&mg.llm.adapters.size===0&&mg.llm.directory.size===0&&mg.llm.discoveries.size===0)
       registrations={...registrations,nativeModelPublisherRootsRetired:[...selected],nativeLlmRegistryClosed:true,nativeCanonicalProviderClosed:true,credentialAccountOwnersRetained:true}
       if(mg.accountGroup){
        const ag=mg.accountGroup,{rows}=ag,start=selected.length
        verifyModel(currentFlows(ag.accountFlows,mg.auth.updateFlowSources()),'account-flow-preflight')
        const local=(...names)=>()=>names.every(name=>permits[name].quiet()===true)
        await closeModel(rows.dynamic,'dynamic-owner',local('dynamicCordisRunner','cordisInspect'))
        await closeModel(rows.mcpAccount,'mcp-account',()=>permits.mcpAccounts.quiet()&&ag.mcpAccount.updateSources().length===0)
        await closeModel(rows.cli,'cli-account',()=>permits.cliAccounts.quiet()&&ag.cli.updateSources().length===0)
        await closeModel(rows.connector,'connector-registry',()=>permits.connectorAccounts.quiet()&&ag.connector.updateSources().length===0)
        await closeModel(rows.mcp,'mcp-runtime',local('mcpManager','mcpClientHost'))
        const accountArm=permits.authorization.armNamedRetirement([...new Set(ag.accountFlows.map(row=>row.owner))])
        await closeModel(rows.deepseek,'deepseek-account',()=>permits.deepseekAccount.quiet()&&permits.authorization.valid()&&permits.credentials.quiet())
        await waitForWire(()=>profileUse.quiet()===true)
        verifyModel(accountArm.finish()===true&&mg.auth.updateFlowSources().length===0,'account-flow-terminal')
        await closeModel(rows.deepseekAuth,'deepseek-auth',local('deepseekAuth'))
        await closeModel(rows.auth,'authorization-registry',()=>permits.authorization.quiet()&&mg.auth.updateFlowSources().length===0)
        registrations={...registrations,nativeAccountPublisherRootsRetired:selected.slice(start),nativeAccountPublisherGroupClosed:true,credentialAccountOwnersRetained:false,credentialTransportOwnerRetained:true}
        if(mg.finalPublisherGroup){
         const fg=mg.finalPublisherGroup,{final}=fg,start=selected.length
         const sourceCurrent=rows=>exact(rows.map(row=>row.name),fg.cards.updateKindSources().map(row=>row.name))&&rows.every(row=>fg.cards.updateKindSources().some(now=>now.name===row.name&&now.owner===row.owner&&now.quiet===row.quiet&&now.quiet()===true))
         let actionKinds=[...fg.kinds]
         const actionsQuiet=()=>actionGate.quiet()&&sourceCurrent(actionKinds)
         await closeModel(final.creation,'final-creation',actionsQuiet)
         actionKinds=actionKinds.filter(row=>!final.creation.fibers.includes(row.owner));verifyModel(actionsQuiet(),'final-creation-registration')
         await closeModel(final.recommendations,'final-plugin-recommendations',()=>actionsQuiet()&&recommendationGate.quiet())
         actionKinds=actionKinds.filter(row=>!final.recommendations.fibers.includes(row.owner));verifyModel(actionsQuiet()&&actionKinds.length===0,'final-recommendations-registration')
         await closeModel(final.cards,'final-action-cards',actionsQuiet)
         await closeModel(final.manager,'final-plugin-manager',()=>manager.valid()&&!manager.busy)
         await closeModel(final.approval,'final-approval',()=>permits.approval.quiet())
         await closeModel(final.questions,'final-user-questions',()=>permits.userQuestions.quiet())
         const goalArm=permits.goals.armDriverRetirement()
         await closeModel(final.goalDriver,'final-goal-driver',()=>permits.goals.quiet())
         verifyModel(goalArm.finish()===true,'final-goal-driver-terminal')
         await closeModel(final.goals,'final-goals',()=>goalArm.finish()===true)
         // Close only the original credential watch publisher. Read-only
         // auth consumers are still genuinely mounted, not logged out.
         const credential=permits.credentials
         verifyModel(credential.quiet()&&healthy(),'final-credential-preflight');check()
         observeDrain(observe,'lifecycle-credential-watcher');await credential.retireWatcher(check)
         verifyModel(credential.confirmWatcherRetired()===true&&healthy(),'final-credential-watcher-terminal');check()
         await waitForWire(()=>remotes.drained())
         registrations={...registrations,nativeFinalPublisherRootsRetired:selected.slice(start),nativeCredentialWatcherRetired:true,nativeCredentialTransportOwnerRetained:!!ctx.get('credentials'),nativeForwardedSourceDeliberatelyOpen:true}
        }
       }
      }
     }
    }
    return {nativeHmrWatcherRetired:true,originalLoaderPermitRetained:true,nativeSettingsRegistrationsRetired:settingsScopes.length,settingsPublisherClosed:true,...registrations,remoteEventsDrained:true,remoteSourceStillOpen:true}
   }
   const retireSelectedTransport=async(lifecycle)=>{
    demand(finalTransport&&joinedSelected&&finalPublishers&&workspaceClosed&&devicePhase==='retired'&&sessionUiRetired&&healthy()&&remotes.drained())
    // Exact actual native forwarded producer group, not an inference from
    // a zero count of fibers. Arbitrary residual host roots remain unknown.
    const finalNames=['pluginManager','pluginRecommendations','actionCards','approval','userQuestions','goals','sessionController','agentPresets','llm','piAiProviders','deepseekAccount','authorization','settings','commands','web','auxiliaryModel','permissionPresets']
    demand(lifecycle.nativeFinalPublisherRootsRetired?.length===8&&lifecycle.nativeCredentialWatcherRetired&&lifecycle.nativeAccountPublisherGroupClosed&&lifecycle.nativeLlmRegistryClosed&&lifecycle.settingsPublisherClosed&&finalNames.every(name=>ctx.get(name)===undefined)&&ctx.get('pluginMarket')===undefined)
    await waitForWire(()=>remotes.drained()&&gateway.observeTransport().idle&&finalStreams.filter(row=>row.endpoint!=='$events').every(row=>row.ended()))
    const row=finalStreams.find(item=>item.endpoint==='$events')
    demand(row&&remotes.sources.length===1&&row.signal===remotes.sources[0]&&typeof remotes.retireSelectedTransport==='function')
    check();await remotes.retireSelectedTransport(()=>{demand(healthy());check()},()=>{demand(healthy());check();row.mark(plannedUiBinding.grant)})
    await waitForWire(()=>remotes.confirmSelectedTransportRetired()===true&&row.ended()&&gateway.observeTransport().idle===true)
    demand(healthy()&&finalStreams.every(item=>item.ended())&&remotes.confirmSelectedTransportRetired()===true)
    const now=gateway.observeTransport();demand(now.idle&&now.events===0&&exact(now.sockets,wire.sockets)&&web.observeTransport(now.sockets)===true);check()
    let heldFinal
    if(observeInitialOwnerInput){
     demand(now.sockets.length===1&&typeof plannedUiBinding.awaitFinalRead==='function'&&typeof web.bindHeldFinalMuxRead==='function')
     observeDrain(observe,'wire-web-final-read-await')
     heldFinal=await plannedUiBinding.awaitFinalRead(now.sockets[0],deadline);check()
     demand(healthy()&&heldFinal.valid())
    }
    const muxPermit=heldFinal&&web.bindHeldFinalMuxRead(heldFinal.req,heldFinal.res,now.sockets[0],heldFinal.valid)
    if(heldFinal){demand(muxPermit);observeDrain(observe,'wire-web-final-read-held')}
    await gateway.retireEmptyTransport(Math.max(1,Math.floor(deadline-performance.now())),muxPermit)
    demand(healthy()&&(heldFinal?heldFinal.valid()&&web.observeFinalReadControl(heldFinal.req,heldFinal.res)===true:web.observeTransport([])===true)&&gateway.observeTransport().idle===true&&gateway.observeTransport().sockets.length===0);check()
    return {actualSelectedForwardedSourceTerminal:true,actualFinalPhysicalEnds:3,actualEmptyMuxClosed:true,remoteSourceStillOpen:false,nativeForwardedSourceDeliberatelyOpen:false,wholeHostUnqualified:true,stopAuthorized:false,installAuthorized:false}
   }
   // Only continuation of the already held physical 12-stream scope.
   // This is the final read-only status admission, not a new Web permit or
   // stop authority. Unknown remaining owners keep the original Host alive.
   const sealFinalReadControl=(req,res)=>{observeDrain(observe,'final-auth-seal')
    if(!(finalTransport&&healthy()&&finalStreams.every(row=>row.ended())&&
      remotes.confirmSelectedTransportRetired()===true&&typeof web.sealReadControl==='function'&&typeof web.observeFinalReadControl==='function'))return false
    const now=gateway.observeTransport()
    if(!now.idle||now.sockets.length!==0||now.events!==0||web.observeFinalReadControl(req,res)!==true)return false
    const peer=plannedUiBinding.finalPeer,peerFiber=orig(peer?.ctx?.fiber)
    const tokenRoot=nativeRegistry.find(f=>f.entry?.id==='include:authentication-token'&&f.entry.options?.name==='@deepseek-ai/dsh-host-authentication-token'&&orig(f.entry.fiber?.ctx.fiber)===f)
    const remote=orig(ctx.get('remoteConnection')),remoteRoot=orig(remote?.owner?.fiber)
    const token=tokenRoot&&Reflect.get(tokenRoot,Symbol.for('@pair/native-token-final-owner/v1'))
    const epoch=owners.webServer.updateTransportEpoch()
    const rootOf=entry=>orig(entry.fiber?.ctx.fiber)
    if(!(peerFiber&&nativeRegistry.includes(peerFiber)&&orig(peerFiber.parent.fiber)===tokenRoot&&
      token&&typeof token.prepareNaturalRetirement==='function'&&typeof token.quiet==='function'&&
      remoteRoot&&nativeRegistry.includes(remoteRoot)&&remoteRoot.entry?.id==='include:remote-connection'&&
      rootOf(remoteRoot.entry)===remoteRoot&&remote.observeFinalUpdateQuiet(epoch)===true))return false
    const descendant=(f,root)=>{const seen=new Set();for(let x=f;x&&!seen.has(x);x=orig(x.parent?.fiber)){if(x===root)return true;if(x.uid===0)return false;seen.add(x)}return false}
    const capture=root=>{
      const rows=nativeRegistry.filter(f=>!retiredScopes.has(f)&&descendant(f,root))
      const rosterRow=priorRoster.find(row=>rootOf(row.entry)===root&&row.entry===orig(root.entry)&&row.uid===root.uid)
      if(!rosterRow||!rows.includes(root))throw Error('PAIR_FINAL_AUTH_OWNER_UNCONFIRMED')
      return {root,rows,rosterRow,epoch:root._runner.epoch,revision:root._configRevision}
    }
    const credentialRow=priorProvisions.find(row=>row.name==='credentials'&&!retiredScopes.has(row.owner))
    const credential=registrationGroup?.registrationPermits?.credentials
    if(!credentialRow||credentialRow.instance!==orig(ctx.get('credentials'))||credential?.confirmWatcherRetired()!==true||
       credentialRow.dependents.some(f=>!retiredScopes.has(f)&&!descendant(f,tokenRoot)&&!descendant(f,remoteRoot)))return false
    const tokenScope=capture(tokenRoot),remoteScope=capture(remoteRoot),credentialScope=capture(credentialRow.owner)
    if(!tokenScope.rows.includes(peerFiber)||nativeRegistry.some(f=>!retiredScopes.has(f)&&f!==peerFiber&&descendant(f,peerFiber)))return false
    const provision=priorProvisions.find(row=>row.name==='remoteConnection'&&row.owner===remoteRoot)
    if(!provision||provision.dependents.some(f=>!retiredScopes.has(f)))return false
    const root=orig(ctx.fiber),rootMember=!!productGate
    // Current actual canonical root already owns this exact Peer and all of
    // its effects. The final normal carrier-release callback uses that one
    // active original witness, not a second selected effect snapshot.
    const peerPermit=rootMember?peerFiber.constructor.prepareOwnedRootMemberClosure(root,peerFiber,deadline):peerFiber.constructor.prepareNamedUpdateClosure(peerFiber,[peerFiber],Math.max(1,Math.floor(deadline-performance.now())),true)
    if(peerPermit.kind!==(rootMember?'observed-native-owned-root-member-closure':'observed-native-named-closure')||!peerPermit.valid()){
     if(rootMember&&process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION==='1')console.error('PAIR_NATIVE_ROOT_MEMBER_PREPARE_UNCONFIRMED',peerPermit.kind,peerPermit.reason??'not-valid')
     return false
    }
    const natural=token.prepareNaturalRetirement(peer,req.socket,peerPermit)
    if(!natural)return false
    const peerWithdrawal=device.prepareFinalPeerWithdrawal?.(peer)
    if(!peerWithdrawal){demand(natural.cancelBeforeRelease());return false}
    const feedWithdrawal=feed.prepareFinalPeerWithdrawal?.(peer.signal,finalStreams.find(row=>row.endpoint==='workspace/follow')?.signal)
    if(!feedWithdrawal){demand(natural.cancelBeforeRelease()&&peerWithdrawal.cancel());return false}

    let finalRead
    try{
     demand(healthy()&&natural.valid()&&remote.observeFinalUpdateQuiet(epoch)===true);check()
     finalRead=web.sealReadControl(req,res,check)
     if(!finalRead){demand(natural.cancelBeforeRelease()&&peerWithdrawal.cancel()&&feedWithdrawal.cancel());return false}
    }catch(error){natural.cancelBeforeRelease();peerWithdrawal.cancel();feedWithdrawal.cancel();throw error}
    observeDrain(observe,'final-auth-sealed');let used=false
    return {finish:async()=>{
     let phase='natural';try{observeDrain(observe,'final-auth-natural')
     if(used)throw Error('PAIR_FINAL_AUTH_SCOPE_CONSUMED');used=true
     // Normal idle carrier release invokes the exact prebound native Peer
     // witness. No disconnect fallback, no forced socket closure.
     let idleCarrierCloseEntered=false
     while(!finalRead.terminal()||!natural.terminal()){
      demand(natural.valid());if(performance.now()>=deadline){throw Error('PAIR_FINAL_AUTH_NATURAL_PEER_DEADLINE:'+JSON.stringify(natural.observe()))}check()
      if(productGate&&process.env.PAIR_M29_LIVE_BROWSER_QUALIFICATION==='1'&&finalRead.terminal()&&!idleCarrierCloseEntered&&!natural.terminal()){
       demand(typeof natural.closeExactIdleCarriers==='function'&&typeof web.closeExactIdleCarriers==='function');check()
       idleCarrierCloseEntered=natural.closeExactIdleCarriers(sockets=>web.closeExactIdleCarriers(sockets,check))===true
      }
      await new Promise(resolve=>setTimeout(resolve,5))
     }
     phase='peer-terminal';observeDrain(observe,'final-auth-peer-terminal');demand(peerFiber.uid===null&&!registry().includes(peerFiber));retiredScopes.add(peerFiber);devicePhase='peer-retired'
     const use=Reflect.getOwnPropertyDescriptor(orig(ctx.get('profileContext')),Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
     phase='owner-quiet';observeDrain(observe,'final-auth-owner-quiet');while(!(feed.confirmNamedRetiredAfterFinalPeer()&&device.confirmFinalPeerRetired()&&finalRead.terminal()&&natural.terminal()&&token.quiet()&&remote.observeFinalUpdateQuiet(epoch)===true&&use?.quiet()===true)){check();await new Promise(resolve=>setTimeout(resolve,5))}if(!healthy()){
      const actual=registry(),remaining=nativeRegistry.filter(f=>!retiredScopes.has(f))
      const expectedProvisions=priorProvisions.filter(row=>!retiredScopes.has(row.owner)).map(row=>({...row,dependents:row.dependents.filter(fiber=>!retiredScopes.has(fiber))})),actualProvisions=provisions()
      throw Error(JSON.stringify({same:same(),retired:[...retiredServices].every(name=>ctx.get(name)===undefined),permits:permits.map(p=>({name:p===device?'device':p===web?'web':p===gateway?'gateway':p===feed?'feed':p===remotes?'remotes':p===loaderGate?'loader':p===hmr?'hmr':p===configuration?'config':p===settings?'settings':p===sessionUi?'sessionUi':p===manager?'manager':p===actionGate?'cards':p===recommendationGate?'recommendations':'other',valid:permitValid(p)})),roster:rosterSame(priorRoster,roster()),services:servicesSame(priorServices.filter(row=>!retiredServices.has(row.key)),services()),provisionDiff:expectedProvisions.filter(row=>{const latest=actualProvisions.find(p=>p.key===row.key);return !latest||!provisionsSame([row],[latest])}).map(row=>row.name),newProvisions:actualProvisions.filter(row=>!expectedProvisions.some(x=>x.key===row.key)).map(row=>row.name),missing:remaining.filter(f=>!actual.includes(f)).map(f=>({uid:f.uid,entry:f.entry?.id})),added:actual.filter(f=>!remaining.includes(f)).map(f=>({uid:f.uid,entry:f.entry?.id}))}))
     }check()
     const selected=[]
     const close=async(scope,label,quiet,issuer)=>{
      phase=label+'-pre';observeDrain(observe,'final-auth-close-'+label);demand(healthy()&&scope.root._runner.epoch===scope.epoch&&scope.root._configRevision===scope.revision&&quiet())
      const remaining=scope.rows.filter(f=>!retiredScopes.has(f)),current=registry().filter(f=>descendant(f,scope.root))
      phase=label+'-roster';demand(exact(remaining,current))
      const named=scope.root.constructor.prepareNamedUpdateClosure(scope.root,remaining,Math.max(1,Math.floor(deadline-performance.now())),true)
      phase=label+'-named';demand(named.kind==='observed-native-named-closure'&&named.valid());check()
      const expectedDeviceSources=issuer?device.armFinalSourceRetirement(remaining,issuer):undefined
      demand(!issuer||expectedDeviceSources);check()
      const armed=loaderGate.armNamedRootRetirement(scope.root);check()
      const closed=await named.closeThroughOriginalOwner(()=>scope.root.dispose())
      phase=label+'-closed';if(!(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===remaining.length&&scope.root.uid===null&&armed.finish()===true))throw Error(JSON.stringify(closed))
      phase=label+'-device-source';demand(!issuer||expectedDeviceSources.finish()===true)
      retiredLoaderRows.set(scope.rosterRow,scope.root);for(const f of remaining)retiredScopes.add(f)
      if(label==='remote-connection')retiredServices.add('remoteConnection')
      if(label==='credentials')retiredServices.add('credentials')
      if(scope===autonomousScopes?.workspace)retiredServices.add('workspaceChanges')
      if(scope===autonomousScopes?.spill)retiredServices.add('spillStore')
      if(scope===autonomousScopes?.otel)retiredServices.add('otel')
      if(scope===autonomousScopes?.clientHmr)retiredServices.add('pluginEvents')
      if(scope===autonomousScopes?.modules)retiredServices.add('clientModules')
      if(scope===transportScopes?.panel)retiredServices.add('pairPlannedUpdateQualification')
      if(scope===transportScopes?.gateway)retiredServices.add('typertGateway')
      if(scope===transportScopes?.device)retiredServices.add('deviceHub')
      if(autonomousScopes){while(!use.quiet()){check();await new Promise(resolve=>setTimeout(resolve,5))}}
      phase=label+'-post';demand(healthy());check();selected.push({label,owners:closed.owners,effects:closed.effects})
     }
     await close(remoteScope,'remote-connection',()=>remote.observeFinalUpdateQuiet(epoch)===true&&use.quiet(),'client-remote-connection')
     await close(tokenScope,'authentication-token',()=>token.quiet()&&use.quiet(),'host-authentication-token')
     await close(credentialScope,'credentials',()=>credential.confirmWatcherRetired()===true&&use.quiet()&&provisions().find(row=>row.name==='credentials'&&row.owner===credentialScope.root)?.dependents.length===0)
     if(autonomousScopes){
      const unchanged=scope=>scope.labels.every(([fiber,labels])=>fiber.uid!==null&&fiber.getEffects().map(x=>x.label).sort().join('\0')===labels.slice().sort().join('\0'))
      const noDependents=name=>provisions().find(row=>row.name===name)?.dependents.length===0
      const moduleQuiet=()=>use.quiet()&&ctx.get('clientModules')?.updateArtifactsQuiet()===true
      await waitForWire(moduleQuiet)
      const start=selected.length, a=autonomousScopes
      await close(a.deliverable,'autonomous-ui-deliverables',()=>unchanged(a.deliverable)&&moduleQuiet())
      demand(['/api/present.host','/api/changes.summary','/api/present.open','/api/changes.open','/api/changes.diff'].every(path=>!orig(ctx.get('connection')).fetchRoutes.has(path)))
      await waitForWire(moduleQuiet)
      await close(a.workspace,'autonomous-workspace-changes',()=>unchanged(a.workspace)&&moduleQuiet()&&noDependents('workspaceChanges')&&ctx.get('workspaceChanges')?.updateRecordersEmpty()===true)
      await waitForWire(moduleQuiet)
      await close(a.spill,'autonomous-spill',()=>unchanged(a.spill)&&moduleQuiet()&&noDependents('spillStore'))
      if(a.otel){await waitForWire(moduleQuiet);await close(a.otel,'autonomous-otel',()=>unchanged(a.otel)&&moduleQuiet()&&noDependents('otel')&&ctx.get('otel')?.confirmUpdateOwnerQuiet()===true)}
      await waitForWire(moduleQuiet)
      await close(a.clientHmr,'autonomous-client-hmr',()=>unchanged(a.clientHmr)&&moduleQuiet()&&noDependents('pluginEvents'))
      await waitForWire(moduleQuiet)
      await close(a.modules,'autonomous-client-modules',()=>unchanged(a.modules)&&moduleQuiet()&&noDependents('clientModules'))
      demand(['workspaceChanges','spillStore','pluginEvents','clientModules'].every(name=>ctx.get(name)===undefined));check()
     }
     let actualNativeHttpListenerClosed=false,actualNativeTransportRootsClosed
     if(process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1'){
      phase='native-http-listener-preflight';observeDrain(observe,'final-auth-native-listener')
      const listenerOwnerQuiet=()=>use.quiet()&&healthy()&&web.observeTransport([])&&owners.webServer.updateTransportEpoch()===epoch
      demand(listenerOwnerQuiet()&&typeof owners.webServer.closeFinalUpdateListener==='function'&&typeof owners.webServer.confirmFinalUpdateListener==='function');check()
      const listenerCheck=()=>{demand(listenerOwnerQuiet());check()}
      if(observeInitialOwnerInput){
       demand(await owners.webServer.closeFinalUpdateListener(epoch,listenerCheck,deadline,step=>{
        if(['preflight','accept-stop','callback','raw-terminal','native-count','confirmed'].includes(step))phase='native-http-listener-'+step
       })===true)
      }else{
       phase='native-http-listener';demand(await owners.webServer.closeFinalUpdateListener(epoch,check)===true)
      }
      phase='native-http-listener-confirm';demand(owners.webServer.confirmFinalUpdateListener(epoch)===true&&healthy());check()
      actualNativeHttpListenerClosed=true
      if(compatibilityScope){
       phase='compatibility-peer';observeDrain(observe,'final-auth-compatibility');const {root,peer,epoch:peerEpoch,revision}=compatibilityScope
       demand(connectionGate?.valid()&&connectionGate.authenticatorsEmpty()&&orig(owners.connection.browserPeer)===orig(peer)&&orig(peer.ctx.fiber)===root&&
        root._runner.epoch===peerEpoch&&root._configRevision===revision&&registry().includes(root)&&root.provisions.size===0&&exact(root.getEffects().map(x=>x.label),['client-connection: Peer lifetime']));check()
       const named=root.constructor.prepareNamedUpdateClosure(root,[root],Math.max(1,Math.floor(deadline-performance.now())),true)
       demand(named.kind==='observed-native-named-closure'&&named.valid());check()
       const closed=await named.closeThroughOriginalOwner(()=>peer.dispose())
       demand(closed.kind==='closed-native-named-fiber-qualification'&&closed.owners===1&&closed.effects===1&&root.uid===null&&peer.signal.aborted)
       retiredScopes.add(root);demand(healthy()&&connectionGate.authenticatorsEmpty());check()
      }
      if(transportScopes){
       const start=selected.length,a=transportScopes
       // The actual client-modules watch owner has already closed; its one
       // exact volatile listener on each source root is expected withdrawn.
       const unchanged=scope=>scope.labels.every(([fiber,labels])=>fiber.uid!==null&&fiber.getEffects().map(x=>x.label).sort().join('\0')===labels.filter(label=>label!=='ctx.on("loader/volatile-update")').sort().join('\0'))
       const noDependents=name=>provisions().find(row=>row.name===name)?.dependents.length===0
       const listenerTerminal=()=>use.quiet()&&owners.webServer.confirmFinalUpdateListener(epoch)===true&&connectionGate.authenticatorsEmpty()
       demand(listenerTerminal()&&remotes.confirmSelectedTransportRetired()&&device.confirmFinalPeerRetired());check()
       await close(a.panel,'transport-panel',()=>unchanged(a.panel)&&listenerTerminal()&&noDependents('pairPlannedUpdateQualification'))
       await close(a.remotes,'transport-remotes',()=>exact(a.remotes.root.getEffects().map(x=>x.label),['api-remotes: forwarded Cordis event source'])&&listenerTerminal()&&remotes.confirmSelectedTransportRetired())
       await close(a.gateway,'transport-gateway',()=>unchanged(a.gateway)&&listenerTerminal()&&noDependents('typertGateway')&&gateway.observeTransport().idle===true&&gateway.observeTransport().sockets.length===0)
       await close(a.device,'transport-device-hub',()=>unchanged(a.device)&&listenerTerminal()&&noDependents('deviceHub')&&device.confirmFinalPeerRetired())
       actualNativeTransportRootsClosed=selected.slice(start)
      }


     }
     phase='final';demand(ctx.get('remoteConnection')===undefined&&ctx.get('credentials')===undefined&&use.quiet()&&web.observeTransport([])&&healthy());check()
     return Object.freeze({actualFinalAuthReadSealed:true,actualNaturalNamedPeerRetired:true,actualFinalAuthNativeRootsClosed:selected.slice(0,3),...(autonomousScopes?{actualAutonomousNativeRootsClosed:selected.slice(3,actualNativeTransportRootsClosed?selected.length-actualNativeTransportRootsClosed.length:undefined),actualOtelReporterAuthorityUnqualified:!autonomousScopes.otel}:{}),...(actualNativeHttpListenerClosed?{actualNativeHttpListenerClosed:true,actualCompatibilityPeerClosed:!!compatibilityScope,...(actualNativeTransportRootsClosed?{actualNativeTransportRootsClosed}: {})}:{}),wholeHostUnqualified:true,stopAuthorized:false,installAuthorized:false})
     }catch(error){
      observeDrain(observe,'final-auth-failed',undefined,{reason:'native-final-auth:'+phase})
      if(process.platform!=='win32'&&productGate&&process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION==='1'){
       try{console.error('PAIR_M27_NATIVE_FINAL_AUTH_UNCONFIRMED',JSON.stringify({phase,reason:typeof error?.message==='string'&&/^PAIR_[A-Z0-9_-]{1,120}$/.test(error.message)?error.message:'native-final-auth-unconfirmed',natural:natural.observe(),actualReadTerminal:finalRead.terminal(),deadlineRemainingMs:deadline-performance.now()}))}catch{}
      }
      throw Error('PAIR_FINAL_AUTH:'+phase+':'+String(error.message)+':'+JSON.stringify(natural.observe()))
     }
    }}
   }
   const retireSessionUi=async(planned)=>{
    observeDrain(observe,'session-retire');demand(sessionUi&&wire.session.length>0&&quiet()&&retainedOwnerCarrier());check()
    try{
     sessionUi.retire(signal=>{
      const now=gateway.observeTransport(feed.sources,device.sources,sessionUi.sources,retainedSources)
      demand(healthy()&&now.idle&&exact(now.sockets,wire.sockets)&&exact(now.session.map(row=>row.signal),sessionUi.sources)
       &&exact(now.workspace.map(row=>row.signal),feed.sources)&&exact(now.presence.map(row=>row.signal),device.sources)
       &&exact(now.eventSources,remotes.sources)&&now.events===wire.events&&(!plannedUiBinding||exact(now.retained.map(row=>row.signal),retainedSources))&&web.observeTransport(now.sockets)===true)
      if(planned){
       demand(planned.valid()===true)
       const row=wire.session.find(row=>row.signal===signal)
       observeDrain(observe,'session-mark',row?.endpoint)
       demand(row&&planned.grant.streams.some(item=>item.id===row.streamId&&item.endpoint===row.endpoint))
       check();row.markPlanned(planned.grant)
      }else check()
     })
     await waitForWire(()=>{
      const now=gateway.observeTransport(feed.sources,device.sources,[],retainedSources)
      return sessionUi.confirmRetired()===true&&now.idle===true&&now.session.length===0
       &&exact(now.sockets,wire.sockets)&&exact(now.workspace.map(row=>row.signal),feed.sources)&&exact(now.presence.map(row=>row.signal),device.sources)
       &&exact(now.eventSources,remotes.sources)&&now.events===wire.events&&wire.session.every(row=>row.ended())&&(!plannedUiBinding||exact(now.retained.map(row=>row.signal),retainedSources))
       &&web.observeTransport(now.sockets)===true
     })
     demand(healthy()&&sessionUi.confirmRetired()===true);check()
     const observers=planned?.observers??[]
     if(observers.length){
      // Exact source witnesses, not generic physical cancellation. Session
      // status owns a nested access follower and must prove its own finally
      // (including that descendant) before the physical access follower ends.
      const order=['sessionStatus/follow','remoteAccess/follow','pluginEvents/follow','account/watch','connectorAccounts/watch','terminal/watch','job/list'].filter(endpoint=>!planned.omittedObservers?.includes(endpoint))
      demand(exact(observers.map(x=>x.endpoint),order)&&exact(observers.map(x=>x.signal),retainedSources))
      for(const endpoint of order){
       observeDrain(observe,'observer-retire',endpoint)
       const owner=observers.find(x=>x.endpoint===endpoint)
       const now=gateway.observeTransport(feed.sources,device.sources,[],retainedSources)
       demand(owner&&owner.quiet()&&healthy()&&now.idle&&exact(now.sockets,wire.sockets)&&exact(now.retained.map(row=>row.signal),retainedSources)&&exact(now.eventSources,remotes.sources)&&web.observeTransport(now.sockets)===true)
       check();owner.retire(planned.grant,check)
       const next=retainedSources.filter(signal=>signal!==owner.signal)
       await waitForWire(()=>{
        if(!owner.ended())return false
        const current=gateway.observeTransport(feed.sources,device.sources,[],next)
        return current.idle&&exact(current.retained.map(row=>row.signal),next)&&exact(current.sockets,wire.sockets)&&exact(current.eventSources,remotes.sources)&&web.observeTransport(current.sockets)===true
       })
       retainedSources=next;check()
      }
      demand(observers.every(owner=>owner.ended())&&retainedSources.length===0&&healthy());check()
     }
     sessionUiRetired=true;observeDrain(observe,'sources-retired')
     return note('retired-native-session-ui-followers-qualification','session-ui-source-terminal',false,
      {nativePhysicalSessionEnds:wire.session.length,nativePhysicalObserverEnds:observers.length,remoteSourceStillOpen:true,wholeHostUnqualified:true,businessPrepared:false,...(plannedUiBinding?{retainedObserverEndpoints:observers.length?[]:plannedUiBinding.retainedEndpoints}: {})})
    }catch{
     if(!sessionUi.entered())return refuse(performance.now()>=deadline?'deadline':'native-session-ui-source-changed')
     return note('unknown-ui-producers','native-session-ui-terminal-unconfirmed',false)
    }
   }
   const reopenSessionUi=()=>{
    demand(sessionUi?.confirmRetired()===true&&healthy());check()
    const now=gateway.observeTransport(feed.sources,device.sources,[],retainedSources)
    demand(now.idle&&now.session.length===0&&exact(now.sockets,wire.sockets)&&exact(now.workspace.map(row=>row.signal),feed.sources)
     &&exact(now.presence.map(row=>row.signal),device.sources)&&exact(now.eventSources,remotes.sources)&&now.events===wire.events
     &&wire.session.every(row=>row.ended())&&(!plannedUiBinding||exact(now.retained.map(row=>row.signal),retainedSources))&&web.observeTransport(now.sockets)===true)
    check()
    for(const permit of [...permits].reverse())if(permit===sessionUi)permit.reopenAfterRetired();else permit.reopen()
    return true
   }
   observeDrain(observe,'ui-held');return {kind:'held-native-ui-business-qualification',...(sessionUi?{retireSessionUi,reopenSessionUi,sessionBusinessPermit:()=>{demand(sessionUiRetired&&sessionUi.confirmRetired()===true&&typeof sessionUi.businessPermit==='function');return sessionUi.businessPermit()}}:{}),workspace:feed.namedPublisher,valid:healthy,quiet,refuse,observed,deadline,...(productGate?{drainProduct:signal=>productGate.drain(signal),productGate}:{}),
    ...(joinedSelected===true?{bindJoinedScopes,aroundOwnerClose,aroundScheduleClose,beforeWorkspaceClose,markWorkspaceClosed,retirePresence,retireHeldLifecycle,retireSelectedTransport,sealFinalReadControl,prepareOwnedRootWitness,retireProductOwners}:{})}
  }
  return refuse('native-publisher-closure-unqualified',observed)
 }catch{
  return refuse(performance.now()>=deadline?'deadline':'native-ui-producer-or-wire-busy')
 }
}


/** Explicit isolated source terminal prerequisite, never invokes core or host
 * shutdown. Retains the original UI/Loader/input epochs after actual END. */
export async function qualifyNativeSessionUiFollowers({ctx,expected,originalSymbol,qualificationOnly,timeoutMs}){
 const ui=acquireNativeUiProducerScope({ctx,expected,originalSymbol,qualificationOnly,timeoutMs,
   observeLifecycleOwners:true,observeConfigurationOwner:true,joinedSelected:true,observeSessionUiFollowers:true},true)
 if(ui.kind!=='held-native-ui-business-qualification')return ui
 try{return await ui.retireSessionUi()}catch{return ui.refuse('native-session-ui-source-changed')}
}

/** Read-only registration census for the selected canonical provider. The
 * original native LlmRuntime token registry and maps are the authority:
 * a cold, dormant provider has no adapter token or routes, while an adapter
 * that was configured and later cleared retains its actual token. A raw
 * settings key is not an effective route (the native provider may reject
 * legacy configuration). No synthetic route or retirement permit is made. */
export function inspectNativeCanonicalProviderSources({ctx,llm,providerRoot,sourceRegs,originalSymbol}){
 try{
  const orig=x=>x?.[originalSymbol]??x,same=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x))
  const registry=orig(ctx.get('piAiProviders'))
  if(!registry||orig(ctx.get('llm'))!==llm||providerRoot.state!==2||providerRoot.uid===null||
    providerRoot.entry?.options?.id!=='llm-pi-ai'||providerRoot.entry.options.name!=='@pair/llm-provider-canonical/native-dsh'||
    orig(registry.owner?.fiber)!==providerRoot||orig(registry.updateOwnerFiber)!==providerRoot)return false
  const current=llm.updateRegistrationSources(),tokens=sourceRegs.map(row=>row.token),kinds=sourceRegs.map(row=>row.kind)
  const hasAdapter=kinds.includes('adapter')
  if(!same(kinds,hasAdapter?['adapter','directory','discovery']:['directory','discovery'])||
    new Set(tokens).size!==tokens.length||tokens.some(token=>!token||typeof token!=='object')||
    sourceRegs.some(row=>row.owner!==providerRoot)||
    current.length!==sourceRegs.length||!sourceRegs.every(row=>current.filter(x=>x.token===row.token&&x.kind===row.kind&&x.owner===row.owner).length===1))return false
  const {adapters,directory,discoveries}=llm,providers=['azure','github-copilot','qwen-bailian','opencode-go']
  if(!(adapters instanceof Map&&directory instanceof Map&&discoveries instanceof Map)||
    !same([...directory.keys()],providers)||[...directory].some(([id,row])=>row?.provider!==id)||
    !same([...discoveries.keys()],['llm-pi-ai'])||typeof discoveries.get('llm-pi-ai')!=='function')return false
  const adapterRows=[...adapters]
  if(adapterRows.some(([id,row])=>!providers.includes(id)||row?.provider?.id!==id||!row.adapter)||
    new Set(adapterRows.map(([,row])=>row.adapter)).size>1)return false
  // No first adapter registration may be omitted unless the authoritative
  // live registry contains no effective adapter routes or native row source.
  // Configured-then-cleared retains its original adapter token (three case).
  return hasAdapter||adapters.size===0&&registry.registrations instanceof Set&&registry.registrations.size===0&&
   registry.published?.before instanceof Map&&registry.published.before.size===0&&
   registry.published?.after instanceof Map&&registry.published.after.size===0
 }catch{return false}
}

/** Canonical native Provider is not the historical qualification fixture
 * which inherited explicit Loader llm/credentials injection into children.
 * Its settings presentation is a real, earlier Settings-only consumer;
 * preserve the exact native dependency edges and original retirement order. */
export function inspectNativeCanonicalModelConsumers({ctx,originalSymbol,fixed,earlySettings,sessionRoot,llmProvision,settingsProvision,modelControllerProvision,presetFibers,productFibers}){
 let earlier=false
 const fail=()=>({earlier,roster:false})
 try{
  const orig=x=>x?.[originalSymbol]??x,exact=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x))
  const active=f=>f?.uid!=null&&f.state===2
  const liveImpl=(row,name)=>row?.name===name&&active(row.owner)&&orig(row.impl.ctx.fiber)===row.owner&&row.impl===orig(ctx.reflect).store[row.key]&&orig(row.impl.value)===row.instance&&orig(ctx.get(name))===row.instance
  const edge=(fiber,row)=>active(fiber)&&fiber.committed?.[row.name]===row.impl&&row.dependents.includes(fiber)&&row.impl.dependents.has(fiber)
  const liveDeps=row=>productFibers instanceof Set&&exact(row.dependents,[...row.impl.dependents].map(orig).filter(f=>!productFibers.has(f)))
  const {provider}=fixed,root=provider.root,child=earlySettings[0]
  if(!liveImpl(llmProvision,'llm')||!liveImpl(settingsProvision,'settings')||!liveImpl(modelControllerProvision,'modelController')||!liveDeps(settingsProvision)||
   earlySettings.length!==1||!active(root)||!provider.fibers.includes(child)||orig(child.parent.fiber)!==root||orig(child.entry)!==orig(root.entry)||
   !exact(Object.keys(child.committed??{}),['settings'])||!edge(child,settingsProvision)||llmProvision.dependents.includes(child)||llmProvision.impl.dependents.has(child)||
   !edge(sessionRoot,llmProvision)||!edge(root,llmProvision)||!exact(provider.fibers.filter(f=>llmProvision.impl.dependents.has(f)),[root]))return fail()
  // The original native configure() child is retired by Settings, not
  // counted or closed as another LLM consumer. No other injected child may
  // masquerade as one of the six explicitly named model consumers.
  earlier=true
  const modelController=modelControllerProvision.owner
  if(!fixed.settings.fibers.includes(modelController))return fail()
  const model=[modelController,fixed.titleProvider.root,fixed.auxiliary.root,fixed.agentLoop.root,fixed.checkpoint.root,root]
  const deps=llmProvision.dependents,preset=deps.filter(fiber=>presetFibers.includes(fiber))
  return {earlier,roster:liveDeps(llmProvision)&&exact(deps,[sessionRoot,...model,...preset])&&preset.length===5&&deps.every(fiber=>edge(fiber,llmProvision))}
 }catch{return fail()}
}

/** Read-only exact selected native terminal owner proof. The mounted
 * platform's original preset chooses one backend; this grants no fence or
 * PTY operation. The caller's existing native root gate owns the platform. */
export function inspectNativeTerminalOwners({ctx,expected,originalSymbol,platform,observe}){
 const orig=x=>x?.[originalSymbol]??x
 // The preset is isolated: resolve its actual native provision, never
 // infer its absence from the root context or a map cleared by disposal.
 observeDrain(observe,'grouped-terminal-provisions')
 const provision=name=>Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k]).filter(x=>x.name===name)
 const terminalRows=provision('terminals'),controllerRows=provision('terminalController'),subprocessRows=provision('subprocess')
 demand(terminalRows.length===1&&controllerRows.length===1&&subprocessRows.length===1)
 const row=terminalRows[0],terminal=()=>row.ctx.get('terminals')
 demand(row===expected.terminalProvision&&orig(terminal())===expected.terminals&&orig(row.ctx.fiber)===expected.terminalFiber)
 observeDrain(observe,'grouped-terminal-backend')
 const backend=expected.terminalBackends
 demand(Array.isArray(backend)&&backend.length===1&&backend[0][0]==='shell'&&expected.terminals.backends.size===1&&expected.terminals.backends.get('shell')===backend[0][1])
 const nativeBackend=backend[0][1],backendFiber=orig(nativeBackend?.ctx?.fiber)
 // The isolated preset's actual Entry is owned by the native fiber,
 // not necessarily enumerated in the global loader tree.
 const backendEntry=backendFiber?.entry
 observeDrain(observe,'grouped-terminal-entry')
 const dialect=platform==='win32'?'pwsh':platform==='darwin'?'bash':undefined
 demand(dialect&&backendEntry?.id==='include:agent-preset-registry:terminal-'+dialect&&backendEntry.options?.name==='@deepseek-ai/dsh-terminal-bash'
    &&backendFiber===expected.terminalBackendFiber&&backendFiber.uid!==null&&backendFiber.state===2&&orig(backendEntry.fiber?.ctx.fiber)===backendFiber)
 observeDrain(observe,'grouped-terminal-dialect')
 const declared=backendEntry.options?.config?.shellDialect
 demand(nativeBackend.type==='shell'&&nativeBackend.config?.backendType==='shell'&&nativeBackend.config?.shellDialect===dialect&&
    (dialect==='pwsh'?declared==='pwsh':declared===undefined||declared==='bash'))
 observeDrain(observe,'grouped-terminal-dependencies')
 demand([...row.dependents].map(orig).includes(backendFiber)&&[...subprocessRows[0].dependents].map(orig).includes(backendFiber)
    &&orig(nativeBackend.ctx.get('terminals'))===expected.terminals&&orig(nativeBackend.ctx.get('subprocess'))===expected.subprocess
    &&orig(controllerRows[0].value)===expected.terminalController&&orig(subprocessRows[0].value)===expected.subprocess)
 return Object.freeze({terminal,backend})
}

/** Capture the same mounted owner/loader identities at the actual owner arm,
 * not a new registry or lock. The existing native group rechecks every row. */
export function capturePlannedNativeBusinessQualification(ctx,originalSymbol,productOwners,omittedObservers=[]){
 const orig=x=>x?.[originalSymbol]??x
 const names=['webServer','typertGateway','deviceHub','workspaceRegistry','workspaceController','storageDomain','pluginManager','hmr','loader','schedule','sessionProjectionCache','jobs','agents','agentLoop','sessions','sessionPersistence','approval','userQuestions','goals','llm','deepseekAccount','credentials','terminalController','subprocess','authorization','deepseekAuth','configEditor','sessionQuery','settings','commands','web','fileUploads']
 if(process.env.PAIR_M20_FINAL_QUALIFICATION==='1')names.push('actionCards','pluginRecommendations')
 if(process.env.PAIR_M25_NATIVE_ROOT_QUALIFICATION==='1')names.push('connection')
 const expected=Object.fromEntries(names.map(n=>[n,orig(ctx.get(n))]))
 demand(Object.values(expected).every(Boolean))
 const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k])
 const one=name=>{const found=rows.filter(row=>row.name===name)
  if(name==='mcpClientHost'&&productOwners&&found.length===2){
   const companion=found.find(row=>productOwners.ownsSkillMcpProvision(row)===true),main=found.find(row=>row!==companion&&orig(row.value)===orig(ctx.get(name)))
   const managers=rows.filter(row=>row.name==='mcpManager'&&orig(row.value)===orig(ctx.get('mcpManager')));demand(companion&&main&&main!==companion&&managers.length===1&&orig(main.ctx.fiber)===orig(managers[0].ctx.fiber));expected.skillMcpProvision=companion;return main
  }
  demand(found.length===1);return found[0]}
 // Missing client presentation is never a missing domain. Bind the actual
 // job projection to its original native registry; terminal and job business
 // fences below remain mandatory even without a client-side watcher.
 if(omittedObservers.includes('job/list')){const job=one('jobController'),registry=one('jobs');demand(orig(job.value)===orig(ctx.get('jobController'))&&orig(job.ctx.get('jobs'))===expected.jobs&&orig(registry.value)===expected.jobs)}
 if(omittedObservers.includes('terminal/watch')){const controller=one('terminalController');demand(orig(controller.value)===expected.terminalController)}
 const bind=(prefix,names)=>{expected[prefix+'Provisions']={};expected[prefix+'Fibers']={};for(const name of names){const row=one(name);expected[name]=orig(ctx.get(name));demand(expected[name]&&orig(row.value)===expected[name]);expected[prefix+'Provisions'][name]=row;expected[prefix+'Fibers'][name]=orig(row.ctx.fiber)}}
 bind('commandWeb',['fileUploads','commands','web']);bind('sessionController',['sessionController','sessionSkillCatalog']);bind('model',['auxiliaryModel','sessionTitle','settingsController','credentialsController','modelController','agentDefaultModel','permissionPresets']);bind('connector',['dynamicCordisRunner','cordisInspect','connectorAccounts','cliAccounts','mcpAccounts','mcpManager','mcpClientHost'])
 if(process.env.PAIR_M24_AUTONOMOUS_QUALIFICATION==='1')bind('autonomous',['spillStore','workspaceChanges','otel','clientModules'])
 if(process.env.PAIR_M26_FINAL_BUSINESS_QUALIFICATION==='1')bind('residual',['officeKit','messageFeedback','fileReferences','ptcRuntime','workspaceFiles','subagents','workingDirectory','pluginPackages'])
 const preset=one('agentPresets');expected.agentPresets=orig(ctx.get('agentPresets'));expected.presetProvision=preset;expected.presetFiber=orig(preset.ctx.fiber)
 const canonical=one('piAiProviders');expected.piAiProviders=orig(ctx.get('piAiProviders'));expected.canonicalProviderProvision=canonical;expected.canonicalProviderFiber=orig(canonical.ctx.fiber)
 const goal=[...ctx.loader.entries()].filter(row=>row.options?.id==='goal-round-driver'&&row.fiber);demand(goal.length===1);expected.goalDriverFiber=orig(goal[0].fiber.ctx.fiber)
 const terminal=one('terminals');expected.terminals=orig(terminal.ctx.get('terminals'));expected.terminalProvision=terminal;expected.terminalFiber=orig(terminal.ctx.fiber);expected.terminalBackends=[...expected.terminals.backends];demand(expected.terminalBackends.length===1);expected.terminalBackendFiber=orig(expected.terminalBackends[0][1].ctx.fiber)
 const coreExpected=['agents','agentLoop','sessions','sessionPersistence'].map(name=>({name,instance:expected[name]}))
 return {ctx,expected,coreExpected,originalSymbol,qualificationOnly:true,timeoutMs:20000,observePresetOwners:true,observeModelOwners:true,observeAccountRetirement:true,observeCommandWebOwners:true,observeSessionController:true,observeHumanOwners:true,observeGoalOwner:true,observeAccountOwners:true,observeTerminalOwners:true,observeAuthorizationOwners:true,observeCanonicalProvider:true,observeConnectorOwners:true,observeConfigurationOwner:true,retireJoinedSelection:true,retireJoinedPublishers:true,retireJoinedRegistrations:true,retireJoinedSessionController:true,retireFinalPublishers:process.env.PAIR_M20_FINAL_QUALIFICATION==='1',observeAutonomousOwners:process.env.PAIR_M24_AUTONOMOUS_QUALIFICATION==='1'}
}

/** Actual owner-armed planned source terminal, no restart authority. The
 * grant object and original native socket binding come from the existing
 * owner-only updater controller. A cancellation admits NEW sources only. */
export function beginNativePlannedSessionUiHandoff({ctx,expected,originalSymbol,qualificationOnly,timeoutMs,planned,jointBusiness,deadlineAt,productOwners,observe}){
 const omitted=planned?.omittedObservers??[],observers=planned?.observers??[],finalStreams=planned?.finalStreams??[]
 const optional=['terminal/watch','job/list'],required=['sessionStatus/follow','remoteAccess/follow','pluginEvents/follow','account/watch','connectorAccounts/watch']
 const exactEndpoints=(rows,endpoints)=>rows.length===endpoints.length&&new Set(rows.map(x=>x.endpoint)).size===rows.length&&endpoints.every(endpoint=>rows.some(row=>row.endpoint===endpoint))
 const carrier=planned?.carrierFinal===true
 demand(planned&&planned.valid()===true&&Array.isArray(omitted)&&new Set(omitted).size===omitted.length&&omitted.every(x=>optional.includes(x))&&
  (carrier?exactEndpoints(observers,[...required,...optional.filter(x=>!omitted.includes(x))])&&exactEndpoints(finalStreams,['workspace/follow','deviceHub/presence','$events'])&&jointBusiness?.retireFinalPublishers===true:
   omitted.length===0&&finalStreams.length===0&&(observers.length===0||exactEndpoints(observers,[...required,...optional])))&&
  exactEndpoints(planned.grant.streams,['session/control','session/follow',...observers.map(row=>row.endpoint),...finalStreams.map(row=>row.endpoint)]))
 const observeInitialOwnerInput=process.platform==='win32'&&carrier&&!!productOwners&&windowsNativeUpdateRootMatches(ctx)
 const ui=acquireNativeUiProducerScope({ctx,expected,originalSymbol,qualificationOnly,timeoutMs,
   observeLifecycleOwners:true,observeConfigurationOwner:true,joinedSelected:true,joinedPublishers:!!jointBusiness,joinedRegistrationRetirement:!!jointBusiness,joinedSessionRetirement:!!jointBusiness,finalPublishers:jointBusiness?.retireFinalPublishers===true,observeAutonomousOwners:jointBusiness?.observeAutonomousOwners===true,observeSessionUiFollowers:true,plannedUiBinding:planned,deadlineAt,productOwners,observe,observeInitialOwnerInput},true)
 if(ui.kind!=='held-native-ui-business-qualification')return {prepare:async()=>({receipt:ui})}
 let entered=false
 return {prepare:async({deferBusiness=false,signal}={})=>{
 demand(!entered);entered=true
 let receipt,productDrain
 if(ui.drainProduct){try{signal?.throwIfAborted();productDrain=await ui.drainProduct(signal??new AbortController().signal);signal?.throwIfAborted();observeDrain(observe,'product-post-drain');demand(ui.valid()&&ui.quiet())}catch{return {receipt:ui.refuse('native-product-owner-drain-unconfirmed')}}}
 try{receipt=await ui.retireSessionUi(planned)}catch{return {receipt:ui.refuse('native-session-ui-source-changed')}}
 if(receipt.kind!=='retired-native-session-ui-followers-qualification')return {receipt}
 if(jointBusiness){
  const held=await runNativeGroupedBusinessQualification({...jointBusiness,observe},ui,true)
  observeDrain(observe,'grouped-prepared',undefined,held)
  const complete=async()=>{
   observeDrain(observe,'grouped-commit');const result=held.kind==='prepared-native-grouped-business-commit-qualification'?await held.commit():held
   observeDrain(observe,'grouped-commit',undefined,result)
   receipt=Object.freeze({...receipt,jointBusiness:result,...(planned.carrierFinal===true?result.actualSelectedForwardedSourceTerminal===true?{remoteSourceStillOpen:false,nativePhysicalFinalEnds:3}:{remoteSourceStillOpen:null}: {})})
   if(result.healthySourceReopenEligible!==true)return {receipt,...(result.actualEmptyMuxClosed===true&&process.env.PAIR_M23_FINAL_AUTH_QUALIFICATION==='1'?{sealFinalReadControl:ui.sealFinalReadControl}:{})}
   return reopenable()
  }
  if(deferBusiness&&held.kind==='prepared-native-grouped-business-commit-qualification'){
   demand(planned.carrierFinal===true&&held.valid());let consumed=false
   const summary=Object.freeze({kind:held.kind,businessPrepared:held.businessPrepared,coreWriterCount:held.coreWriterCount,...(held.scheduleStorage==='unmaterialized'?{scheduleStorage:'unmaterialized',scheduleEvidenceSha256:held.scheduleEvidenceSha256}:{scheduleSha256:held.scheduleSha256}),workspaceSha256:held.workspaceSha256,projectionReceiptSha256:held.projectionReceiptSha256,deadline:held.deadline,stopAuthorized:false,installAuthorized:false,...(productDrain?{productDrain}: {})})
   return {receipt:Object.freeze({...receipt,jointBusiness:summary}),ownedPreparation:Object.freeze({deadline:held.deadline,valid:()=>!consumed&&held.valid(),
    prepareRootWitness(confirmAdmission){demand(!consumed&&held.valid()&&ui.productGate);return ui.prepareOwnedRootWitness(()=>held.valid()&&confirmAdmission()===true)},
    async commit(signal){demand(!consumed&&held.valid());consumed=true;observeDrain(observe,'product-retire');const productRetired=await ui.retireProductOwners(signal??new AbortController().signal);const completed=await complete();return {...completed,...(productRetired.length?{productRetired}: {})}},
    reopen(){demand(!consumed&&planned.reopenedScope()===true);consumed=true;const refused=held.reopen();demand(refused.healthySourceReopenEligible===true);return reopenable().reopen()}})}
  }
  return complete()
 }
 return reopenable()
 function reopenable(){let used=false
 return {receipt,reopen:()=>{
  if(used||planned.reopenedScope()!==true)throw Error('PAIR_PLANNED_UPDATE_REOPEN_UNCONFIRMED')
  if(!ui.reopenSessionUi())throw Error('PAIR_PLANNED_UPDATE_REOPEN_UNCONFIRMED')
  used=true;return true
 }}}
 }}
}

export async function prepareNativePlannedSessionUiHandoff(options){return beginNativePlannedSessionUiHandoff(options).prepare()}

/** Same actual source profile, one reversible UI+business preparation. The
 * real unknown publisher/PTY/interaction/account groups forbid commit. The
 * exact UI-held Workspace publisher is consumed by the original business
 * prepare, NEVER acquired again. No asynchronous Loader gate or source
 * retirement is attempted. */
export async function probeNativeGroupedBusinessQualification(options){return runNativeGroupedBusinessQualification(options)}
// A held same-owner qualification scope; deliberately not a whole-profile participant.
export async function prepareNativeGroupedBusinessCommitQualification(options){return runNativeGroupedBusinessQualification(options,undefined,true)}
async function runNativeGroupedBusinessQualification({ctx,expected,coreExpected,originalSymbol,qualificationOnly,timeoutMs,observeHumanOwners=false,observeGoalOwner=false,observeAccountOwners=false,observeTerminalOwners=false,observeAuthorizationOwners=false,observeCanonicalProvider=false,observeConnectorOwners=false,observeConfigurationOwner=false,retireJoinedSelection=false,retireJoinedPublishers=false,observeCommandWebOwners=false,retireJoinedRegistrations=false,observeSessionController=false,retireJoinedSessionController=false,observePresetOwners=false,observeModelOwners=false,observeAccountRetirement=false,retireFinalPublishers=false,observeAutonomousOwners=false,observe},heldUi,holdCommit=false){
 const joined=retireJoinedSelection===true
 if(holdCommit)demand(joined)
 if(retireJoinedPublishers===true)demand(joined)
 if(retireJoinedRegistrations===true)demand(joined&&retireJoinedPublishers===true&&observeCommandWebOwners===true)
 if(retireJoinedSessionController===true)demand(retireJoinedRegistrations===true&&observeSessionController===true)
 if(joined)demand(observeHumanOwners===true&&observeGoalOwner===true&&observeAccountOwners===true&&observeTerminalOwners===true&&observeAuthorizationOwners===true&&observeCanonicalProvider===true&&observeConnectorOwners===true&&observeConfigurationOwner===true)
 const ui=heldUi??acquireNativeUiProducerScope({ctx,expected,originalSymbol,qualificationOnly,timeoutMs,observeConfigurationOwner,observeLifecycleOwners:joined,joinedSelected:joined,joinedPublishers:retireJoinedPublishers===true,joinedRegistrationRetirement:retireJoinedRegistrations===true,joinedSessionRetirement:retireJoinedSessionController===true,finalPublishers:retireFinalPublishers===true,observeAutonomousOwners},true)
 if(ui.kind!=='held-native-ui-business-qualification')return ui
 let jobs,business,commandWebScope,checkpoint='initial'
 let query,queryClosed=false,autonomous
 const admitted=[]
 const orig=x=>x?.[originalSymbol]??x
 // One exact reversible owner list, shared by native business scopes. Each
 // permit belongs to the existing mounted actor, not a new authority.
 const admit=(name,group,args=[],resolve=()=>ctx.get(name))=>{
  observeDrain(observe,'grouped-owner',name);const owner=resolve()
  demand(owner&&orig(owner)===expected[name]&&typeof owner.fenceForUpdate==='function')
  const borrowed=heldUi&&name==='sessionController'
  const permit=borrowed?ui.sessionBusinessPermit():owner.fenceForUpdate(...args)
  admitted.push({name,group,permit,resolve,borrowed})
  return permit
 }
 const validOwner=({name,permit,resolve})=>orig(resolve())===expected[name]&&permit.valid()===true
 const validGroup=group=>admitted.filter(x=>x.group===group).every(validOwner)
 const quietGroup=group=>validGroup(group)&&admitted.filter(x=>x.group===group).every(x=>x.permit.quiet()===true)
 const allQuiet=()=>admitted.every(x=>validOwner(x)&&x.permit.quiet()===true)&&(!autonomous||autonomous.quiet())
 const unknown=reason=>Object.freeze({kind:'unknown-grouped-native-business',reason,reopened:false,stopAuthorized:false,installAuthorized:false})
 const release=(reason,extra={})=>{
  try{
   if(!ui.valid()||autonomous&&!autonomous.current())return unknown('native-ui-owner-unconfirmed')
   for(const group of ['model','preset','session-controller','command-web','human','goal','connector','provider','authorization','account','terminal'])if(!validGroup(group))return unknown('native-'+group+'-owner-unconfirmed')
   if(business?.kind==='prepared-joint-business-qualification'){
    const r=business.reopen()
    if(r.reopened!==true)return unknown(r.reason)
   }else if(business&&business.reopened!==true)return unknown(business.reason)
   for(const {permit} of [...admitted].reverse().filter(x=>x.group==='terminal'))permit.reopen()
   if(jobs?.kind==='fenced-jobs-qualification')jobs.reopen()
   else if(jobs&&jobs.reopened!==true)return unknown('native-jobs-owner-unconfirmed')
   for(const {permit} of [...admitted].reverse().filter(x=>x.group!=='terminal'&&!x.borrowed))permit.reopen()
   if(heldUi)return Object.freeze({kind:'blocked-grouped-business-after-planned-terminal',reason,reopened:false,healthySourceReopenEligible:true,stopAuthorized:false,installAuthorized:false,...extra})
   return ui.refuse(reason,{...ui.observed,...extra})
  }catch{return unknown('native-business-reopen-unconfirmed')}
 }
 try{
  checkpoint='autonomous';observeDrain(observe,'grouped-autonomous');if(observeAutonomousOwners===true){
   const names=['spillStore','workspaceChanges','otel','clientModules']
   const profile=orig(ctx.get('profileContext')),use=Reflect.getOwnPropertyDescriptor(profile,Symbol.for('@pair/native-profile-credential-request-use/v1'))?.value
   const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k])
   const bound=names.map(name=>{const actual=rows.filter(row=>row.name===name);demand(actual.length===1&&actual[0]===expected.autonomousProvisions?.[name]&&orig(actual[0].value)===expected[name]&&orig(actual[0].ctx.fiber)===expected.autonomousFibers?.[name]);return {name,row:actual[0],owner:orig(actual[0].ctx.fiber),instance:orig(actual[0].value)}})
   demand(use&&typeof use.quiet==='function'&&typeof ctx.get('clientModules')?.updateArtifactsQuiet==='function')
   const current=()=>orig(ctx.get('profileContext'))===profile&&bound.every(x=>orig(ctx.get(x.name))===x.instance&&orig(x.row.ctx.fiber)===x.owner&&x.owner.uid!==null)
   const residual=[]
   if(process.env.PAIR_M26_FINAL_BUSINESS_QUALIFICATION==='1')for(const name of ['officeKit','messageFeedback','fileReferences','ptcRuntime','workspaceFiles','subagents','workingDirectory','pluginPackages']){
    const row=rows.filter(x=>x.name===name);demand(row.length===1&&row[0]===expected.residualProvisions?.[name]&&orig(row[0].value)===expected[name]&&orig(row[0].ctx.fiber)===expected.residualFibers?.[name]&&(name==='pluginPackages'||typeof expected[name].updateResidualQuiet==='function'));residual.push({name,row:row[0],owner:orig(row[0].ctx.fiber),instance:expected[name]})
   }
   const residualCurrent=()=>residual.every(x=>orig(ctx.get(x.name))===x.instance&&orig(x.row.ctx.fiber)===x.owner&&x.owner.uid!==null)
   const residualQuiet=()=>residualCurrent()&&residual.every(x=>x.name==='pluginPackages'||x.instance.updateResidualQuiet()===true)
   const quiet=()=>current()&&use.quiet()===true&&ctx.get('clientModules').updateArtifactsQuiet()===true&&residualQuiet()
   autonomous={current:()=>current()&&residualCurrent(),quiet,async settle(){while(!quiet()){demand(current()&&ui.valid()&&performance.now()<ui.deadline);await new Promise(resolve=>setTimeout(resolve,5))}demand(performance.now()<ui.deadline)}}
   if(!quiet())return release(!residualQuiet()?'native-residual-business-owner-busy':'native-autonomous-owner-busy')
  }
  checkpoint='model';observeDrain(observe,'grouped-model');if(observeModelOwners===true){
   const names=['auxiliaryModel','sessionTitle','settingsController','credentialsController','modelController','agentDefaultModel','permissionPresets']
   const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k])
   for(const name of names){
    const actual=rows.filter(row=>row.name===name)
    demand(actual.length===1&&actual[0]===expected.modelProvisions[name]&&orig(actual[0].value)===expected[name]&&orig(actual[0].ctx.fiber)===expected.modelFibers[name])
    const permit=admit(name,'model')
    if(!permit.localQuiet()||!permit.quiet())return release('native-model-owner-busy:'+name)
    if(performance.now()>=ui.deadline)return release('deadline')
   }
  }
  checkpoint='preset';observeDrain(observe,'grouped-preset');if(observePresetOwners===true){
   const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k]).filter(row=>row.name==='agentPresets')
   demand(rows.length===1&&rows[0]===expected.presetProvision&&orig(rows[0].value)===expected.agentPresets&&orig(rows[0].ctx.fiber)===expected.presetFiber)
   const permit=admit('agentPresets','preset')
   if(!permit.quiet())return release('native-preset-owner-busy')
   const sources=permit.sources()
   demand(sources.length>0&&sources.every(row=>row.definition&&row.generation)&&new Set(sources.map(row=>row.generation)).size===sources.length)
   demand(sources.length===rows[0].dependents.size&&sources.every(row=>[...rows[0].dependents].map(orig).includes(row.definition)))
   if(performance.now()>=ui.deadline)return release('deadline')
  }
  checkpoint='session-controller';observeDrain(observe,'grouped-session-controller');if(observeSessionController===true){
   const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k])
   for(const name of ['sessionController','sessionSkillCatalog']){
    const found=rows.filter(row=>row.name===name)
    demand(found.length===1&&found[0]===expected.sessionControllerProvisions[name]&&orig(found[0].ctx.fiber)===expected.sessionControllerFibers[name]&&orig(found[0].value)===expected[name])
    const permit=admit(name,'session-controller')
    if(!permit.localQuiet())return release('native-session-controller-owner-busy:'+name)
    if(performance.now()>=ui.deadline)return release('deadline')
   }
   if(!observeCommandWebOwners&&!quietGroup('session-controller'))return release('native-session-controller-profile-use-busy')
  }
  checkpoint='command-web';observeDrain(observe,'grouped-command-web');if(observeCommandWebOwners===true){
   const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k])
   const roots=['fileUploads','commands','web']
   commandWebScope={}
   for(const name of roots){
    const found=rows.filter(row=>row.name===name)
    demand(found.length===1&&found[0]===expected.commandWebProvisions[name]&&orig(found[0].ctx.fiber)===expected.commandWebFibers[name]&&orig(found[0].value)===expected[name])
    const permit=admit(name,'command-web')
    if(name==='fileUploads'){
     if(permit.localQuiet()!==true)return release('native-file-upload-retained-receipt',{retainedReceipts:ctx.get(name).retainedUpdateReceiptCount()})
     commandWebScope[name]={retainedReceipts:ctx.get(name).retainedUpdateReceiptCount(),dependents:found[0].dependents.size}
     if(performance.now()>=ui.deadline)return release('deadline')
     continue
    }
    if(!permit.quiet())return release('native-command-web-owner-busy:'+name)
    const registered=ctx.get(name).updateSources().map(orig),dependents=[...found[0].dependents].map(orig)
    if(new Set(registered).size!==registered.length||!registered.every(source=>dependents.includes(source)))return release('native-command-web-registration-source-unqualified:'+name)
    commandWebScope[name]={registrations:registered.length,dependents:dependents.length,exactRegistrationSources:true}
    if(performance.now()>=ui.deadline)return release('deadline')
   }
   if(!quietGroup('command-web'))return release('native-command-web-profile-use-busy')
  }
  checkpoint='human';observeDrain(observe,'grouped-human');if(observeHumanOwners===true){
   for(const name of ['approval','userQuestions'])admit(name,'human')
   if(!quietGroup('human'))return release('native-human-interaction-busy')
   if(performance.now()>=ui.deadline)return release('deadline')
  }
  checkpoint='goal';observeDrain(observe,'grouped-goal');if(observeGoalOwner===true){
   const owner=ctx.get('goals'),driver=Array.from(ctx.get('loader').entries()).filter(x=>x.options?.id==='goal-round-driver'&&x.options?.name==='@deepseek-ai/dsh-goal-round-driver'&&x.fiber)
   demand(observeHumanOwners===true&&owner&&orig(owner)===expected.goals&&driver.length===1&&orig(driver[0].fiber.ctx.fiber)===expected.goalDriverFiber)
   demand(typeof owner.fenceForUpdate==='function')
   admit('goals','goal',[expected.goalDriverFiber])
   if(!quietGroup('goal'))return release('native-goal-busy')
   if(performance.now()>=ui.deadline)return release('deadline')
  }
  checkpoint='connector';observeDrain(observe,'grouped-connector');if(observeConnectorOwners===true){
   demand(observeCanonicalProvider===true&&observeAuthorizationOwners===true&&observeAccountOwners===true)
   const names=['dynamicCordisRunner','cordisInspect','connectorAccounts','cliAccounts','mcpAccounts','mcpManager','mcpClientHost']
   const provision=name=>Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k]).filter(x=>x.name===name)
   const rows=Object.fromEntries(names.map(name=>[name,provision(name)]))
   demand(names.every(name=>{
    const prior=expected.connectorProvisions[name],actual=rows[name]
    if(name==='mcpClientHost'&&expected.skillMcpProvision){
     demand(ui.productGate?.ownsSkillMcpProvision(expected.skillMcpProvision)===true&&actual.length===2&&actual.includes(expected.skillMcpProvision)&&actual.includes(prior))
    }else demand(actual.length===1&&actual[0]===prior)
    return orig(prior.value)===expected[name]&&orig(prior.ctx.fiber)===expected.connectorFibers[name]
   }))
   demand(expected.connectorFibers.dynamicCordisRunner===expected.connectorFibers.cordisInspect&&expected.connectorFibers.mcpManager===expected.connectorFibers.mcpClientHost)
   for(const name of names){
    const permit=admit(name,'connector')
    if(typeof permit.localQuiet!=='function'||!permit.localQuiet())return release('native-connector-owner-busy:'+name)
    if(performance.now()>=ui.deadline)return release('deadline')
   }
   const surface=ctx.get('connectorAccounts').updateSources().map(orig)
   const owned=[...ctx.get('cliAccounts').updateSources(),...ctx.get('mcpAccounts').updateSources()].map(orig)
   if(surface.length!==owned.length||new Set(surface).size!==surface.length||new Set(owned).size!==owned.length||!surface.every(x=>owned.includes(x)))return release('native-connector-source-roster-unqualified')
   if(!quietGroup('connector'))return release('native-connector-profile-use-busy')
  }
  checkpoint='provider';observeDrain(observe,'grouped-provider');if(observeCanonicalProvider===true){
   demand(observeAuthorizationOwners===true&&observeAccountOwners===true)
   const rows=Reflect.ownKeys(orig(ctx.reflect).store).map(k=>orig(ctx.reflect).store[k]).filter(x=>x.name==='piAiProviders')
   const entries=[...ctx.get('loader').entries()].filter(x=>x.options?.id==='llm-pi-ai'&&x.options?.name==='@pair/llm-provider-canonical/native-dsh'&&x.fiber)
   demand(rows.length===1&&entries.length===1&&rows[0]===expected.canonicalProviderProvision
    &&orig(rows[0].ctx.fiber)===expected.canonicalProviderFiber&&orig(entries[0].fiber.ctx.fiber)===expected.canonicalProviderFiber
    &&orig(rows[0].value)===expected.piAiProviders&&orig(ctx.get('piAiProviders'))===expected.piAiProviders)
   const permit=admit('piAiProviders','provider')
   if(!permit.quiet())return release('native-canonical-provider-busy')
   if(performance.now()>=ui.deadline)return release('deadline')
  }
  checkpoint='authorization';observeDrain(observe,'grouped-authorization');if(observeAuthorizationOwners===true){
   demand(observeAccountOwners===true)
   // An accepted native authorization flow may still commit credentials
   // after the UI has cancelled. Seal these original upstream owners first.
   for(const name of ['authorization','deepseekAuth']){
    const permit=admit(name,'authorization')
    if(!permit.quiet())return release('native-authorization-owner-busy:'+name)
    if(performance.now()>=ui.deadline)return release('deadline')
   }
  }
  checkpoint='account';observeDrain(observe,'grouped-account');if(observeAccountOwners===true){
   demand(observeGoalOwner===true)
   // Downstream credentials are not sealed while an already accepted
   // LLM/account operation may still use them to settle normally.
   for(const name of ['llm','deepseekAccount','credentials']){
    const permit=admit(name,'account')
    if(!permit.quiet())return release('native-account-owner-busy:'+name)
    if(performance.now()>=ui.deadline)return release('deadline')
   }
  }
  checkpoint='jobs';observeDrain(observe,'grouped-jobs');jobs=fenceJobsAdmissionQualification({ctx,expected:expected.jobs,originalSymbol,qualificationOnly})
  if(jobs.kind==='blocked')return release(jobs.reason)
  demand(jobs.kind==='fenced-jobs-qualification')
  checkpoint='terminal';observeDrain(observe,'grouped-terminal');if(observeTerminalOwners===true){
   demand(observeAccountOwners===true)
   const {terminal,backend}=inspectNativeTerminalOwners({ctx,expected,originalSymbol,platform:process.platform,observe})
   for(const [name,args,resolve] of [['terminalController',[],()=>ctx.get('terminalController')],['terminals',[backend],terminal],['subprocess',[],()=>ctx.get('subprocess')]]){
    const permit=admit(name,'terminal',args,resolve)
    if(!permit.quiet())return release('native-terminal-owner-busy:'+name)
    if(performance.now()>=ui.deadline)return release('deadline')
   }
  }
  checkpoint='query';observeDrain(observe,'grouped-query');if(joined){
   query=ctx.get('sessionQuery')
   demand(query&&orig(query)===expected.sessionQuery&&query.config?.openAt==='never'&&query._ready===undefined&&query._db===undefined&&query._closed===false&&query._closePromise===undefined&&typeof query.close==='function')
  }
  const queryCurrent=()=>!joined||orig(ctx.get('sessionQuery'))===expected.sessionQuery&&query.config.openAt==='never'&&query._ready===undefined&&query._db===undefined&&(queryClosed?query._closed===true&&query._closePromise!==undefined:query._closed===false&&query._closePromise===undefined)
  const joinedHooks=joined?{authority:joinedSelectionAuthority,
   beforeSchedule:async(begin,check)=>{demand(queryCurrent()&&ui.valid());check();begin();await query.close();queryClosed=true;demand(queryCurrent()&&ui.valid());check()},
   aroundOwnerClose:async(id,close)=>{const goal=admitted.find(x=>x.name==='goals')?.permit,agent=ctx.get('agents').get(id);demand(agent&&goal?.canRetire(agent)===true);const expectedGoal=goal.armNamedRetirement(agent);await ui.aroundOwnerClose(id,close);if(autonomous)await autonomous.settle();demand(expectedGoal.finish()===true)},aroundScheduleClose:ui.aroundScheduleClose,beforeWorkspaceClose:ui.beforeWorkspaceClose,workspaceClosed:ui.markWorkspaceClosed}: {}
  checkpoint='joint-core';observeDrain(observe,'grouped-joint-core');business=await prepareJointScheduleCoreProjectionQualification({ctx,expected,coreExpected,originalSymbol,qualificationOnly,timeoutMs,closeWorkspaceDomain:true},
   {workspace:ui.workspace,deadline:ui.deadline,observe,valid:()=>ui.valid()&&queryCurrent()&&allQuiet()&&jobs.kind==='fenced-jobs-qualification',...joinedHooks,...(joined&&ui.productGate?{productGate:ui.productGate}:{})})
  if(business.kind!=='prepared-joint-business-qualification')return release(business.reason)
  if(!business.valid()||!ui.quiet()||!allQuiet()||performance.now()>=ui.deadline)return release(performance.now()>=ui.deadline?'deadline':'native-grouped-business-changed')
  const scope={businessPrepared:true,coreWriterCount:business.ids.length,...(business.schedule.kind==='unmaterialized'?{scheduleStorage:'unmaterialized',scheduleEvidenceSha256:business.schedule.sha256}:{scheduleSha256:business.schedule.sha256}),workspaceSha256:business.workspace.sha256,
   projectionReceiptSha256:hash(business.projection),businessOwnerGroupsObserved:['schedule','workspace','projection','native-core','native-jobs'],...(observePresetOwners===true?{presetAdmissionPrepared:true}: {}),...(observeModelOwners===true?{modelAdmissionPrepared:true}:{}),...(observeSessionController===true?{sessionControllerAdmissionPrepared:true}:{}),...(observeCommandWebOwners===true?{commandWebAdmissionPrepared:true,commandWebScope}:{}),
   stillUnqualified:['native-hmr-loader-terminal','isolated-pty','human-interaction-goal','account-provider','other-native-publishers'],...(observeHumanOwners===true?{humanAdmissionPrepared:['approval','userQuestions']}: {}),...(observeGoalOwner===true?{goalAdmissionPrepared:true}: {}),...(observeAccountOwners===true?{accountAdmissionPrepared:['llm','deepseekAccount','credentials']}: {}),...(observeTerminalOwners===true?{terminalIdlePrepared:['terminalController','terminals','subprocess'],activeOrPriorPtyQualified:false}: {}),...(observeAuthorizationOwners===true?{authorizationAdmissionPrepared:['authorization','deepseekAuth'],issuedCredentialCarrierQualified:false}: {}),...(observeCanonicalProvider===true?{canonicalProviderAdmissionPrepared:true,canonicalExternalAccountQualified:false}: {}),...(observeConnectorOwners===true?{connectorAdmissionPrepared:true,externalConnectorAndDynamicRetentionQualified:false}: {})}
  if(performance.now()>=ui.deadline)return release('deadline')
  if(joined){
   try{observeDrain(observe,'grouped-bind');ui.bindJoinedScopes(business.ids,retireJoinedRegistrations===true?Object.fromEntries(admitted.filter(x=>['command-web','session-controller','preset','model'].includes(x.group)||(observeModelOwners&&['llm','authorization','piAiProviders'].includes(x.name))||(observeAccountRetirement&&['connector','authorization','account'].includes(x.group))||(retireFinalPublishers&&['human','goal'].includes(x.group))).map(x=>[x.name,x.permit])):undefined,typeof business.lifecycleWitnesses==='function'?business.lifecycleWitnesses():undefined);const goal=admitted.find(x=>x.name==='goals')?.permit;demand(business.ids.every(id=>goal?.canRetire(ctx.get('agents').get(id))===true)&&business.valid()&&ui.quiet()&&allQuiet())}catch(error){return release(typeof error?.message==='string'&&/^native-(?:model|selected)-bind:[a-z-]+$/.test(error.message)?error.message:'native-selected-core-fiber-roster-unqualified')}
   let consumed=false
   const commit=async()=>{
    if(consumed)return unknown('native-grouped-business-scope-consumed')
    consumed=true
    if(!business.valid()||!ui.quiet()||!allQuiet()||performance.now()>=ui.deadline)return release(performance.now()>=ui.deadline?'deadline':'native-grouped-business-changed')
    const result=await business.commit();observeDrain(observe,'joint-commit-result',undefined,result)
    if(result.kind==='blocked'&&result.reopened===true){business=undefined;return release(result.reason)}
    if(result.kind!=='closed-joint-schedule-core-projection-workspace-qualification')return unknown(result.reason??'native-selected-retirement')
    try{
     observeDrain(observe,'presence-retire');const terminal=await ui.retirePresence()
     observeDrain(observe,'lifecycle-retire');const lifecycle=retireJoinedPublishers===true?await ui.retireHeldLifecycle():{}
     observeDrain(observe,'transport-retire');const transport=heldUi&&process.env.PAIR_M21_TRANSPORT_QUALIFICATION==='1'?await ui.retireSelectedTransport(lifecycle):{}
     return Object.freeze({kind:'retired-joined-native-selection-qualification',selected:result,...terminal,...lifecycle,...transport,
      sessionQueryDisabledClosed:queryClosed,...(observeCommandWebOwners===true?{commandWebAdmissionPrepared:true,commandWebScope}:{}),stopAuthorized:false,installAuthorized:false,wholeHostUnqualified:true})
    }catch(error){return unknown(typeof error?.message==='string'&&/^native-(?:preset|model)-retirement:[a-z-]+$/.test(error.message)?error.message:'native-selected-presence-retirement-unconfirmed')}
   }
   if(holdCommit){
    return Object.freeze({kind:'prepared-native-grouped-business-commit-qualification',...scope,autonomousAdmissionPrepared:!!autonomous,...(process.env.PAIR_M26_FINAL_BUSINESS_QUALIFICATION==='1'?{residualBusinessAdmissionPrepared:true}:{}),deadline:ui.deadline,stopAuthorized:false,installAuthorized:false,
     valid:()=>!consumed&&business.valid()&&ui.quiet()&&allQuiet()&&performance.now()<ui.deadline,
     reopen:()=>{if(consumed)return unknown('native-grouped-business-scope-consumed');consumed=true;return release('native-grouped-business-preparation-reopened')},commit})
   }
   return commit()
  }
  return release('native-publisher-closure-unqualified',scope)
 }catch{return release(performance.now()>=ui.deadline?'deadline':heldUi?'native-grouped-business-unqualified:'+checkpoint:'native-grouped-business-unqualified')}
}
