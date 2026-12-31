import {createElement as h,useSyncExternalStore} from 'react'
import {Button,Modal} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {createUpdateClientSource,nativeKbReadiness,type Data,type Action,type UpdateClientSource} from './update-source.ts'
import css from './panel.module.css'

const prefix='/api/pair-enterprise-update-qualification',NS='pair-enterprise-update'
const zh={
 title:'PAIR 更新',view:'查看更新',source:'SharePoint 同步来源 · 独立插件更新',close:'关闭',currentVersion:'当前版本',installed:'已安装组件',lastReady:'上次更新已完成',lastRollback:'上次更新已回退',discovered:'PAIR 有新版本',plugin:'独立插件',releaseVerified:'发布信息已验证，更新包待校验',details:'详情',prepare:'准备更新包',later:'稍后',syncSource:'同步来源',packageVerified:'更新包已校验',metadataVerified:'发布信息已验证',awaitCheck:'等待检查',checking:'正在检查发布信息…',preparing:'正在校验并准备更新包…',rechecking:'正在重新校验准备记录…',qualification:'隔离验收环境；准备成功不代表已经安装。',changes:'变更组件',oldVersion:'原版本',notes:'更新说明',check:'检查更新',recheck:'重新校验',restart:'重启并更新（验收）',elapsed:'本次检查/准备耗时',pending:'上次校验已通过，当前版本未改变；仍须等待安全更新。',pendingUnverified:'尚未重新校验准备记录，当前版本未改变；不会自动安装。',preparationOnly:'更新包已准备，尚未具备安装资格。',
 idle:'尚未检查',detected:'发现新版，更新包待校验',available:'已检查，可准备（准备时重新校验）',staged:'已准备，等待安全更新','staged-unverified':'发现准备记录，打开详情重新校验',current:'已确认当前安装版本','rolled-back':'已确认恢复原版本','no-feed':'尚未发现发布信息，请先确认 SharePoint 目录已同步。','sync-incomplete':'更新文件尚未同步完整，请等待同步完成后重试。','verification-failed':'更新文件签名或内容校验未通过，请联系维护者。','stale-feed':'发布信息已过期或版本不一致，请等待最新发布信息。','stale-plan':'更新计划已经变化，请重新检查。',unavailable:'暂时无法读取更新来源，请确认目录可用后重试。',blocked:'更新准备已中断或状态不一致，请联系维护者。',unsupported:'当前发布内容需要主程序更新，本验收版本不支持。',
 waitingServices:'更新包已准备，等待组件服务就绪。',kbInitializing:'知识库正在初始化。',kbUnavailable:'知识库当前不可用，请在恢复后重新校验。',
 arming:'正在准备安全重启',waiting:'等待原有工作安全结束','waiting-restart':'正在重启并更新，等待服务恢复',reopened:'已恢复原有会话连接',reconnecting:'新版已就绪，正在恢复会话','restoring-prior':'原版本已恢复，正在恢复会话',refused:'本次更新未执行',unknown:'恢复状态尚未确认',
 '@pair/meeting-notes':'会议记录','@pair/kb-lite':'知识库','@pair/llm-provider-canonical':'模型接入','@pair/document-processing':'文档处理','@pair/skill-center':'研发技能','@pair/llm-provider-models-ui':'模型设置',
}
const en:Record<keyof typeof zh,string>={
 title:'PAIR Update',view:'View updates',source:'SharePoint sync source · Independent plugin updates',close:'Close',currentVersion:'Current version',installed:'Installed components',lastReady:'Last update completed',lastRollback:'Last update rolled back',discovered:'A PAIR update is available',plugin:'Independent plugins',releaseVerified:'Release verified; update package pending verification',details:'Details',prepare:'Prepare update',later:'Later',syncSource:'Sync source',packageVerified:'Package verified',metadataVerified:'Release information verified',awaitCheck:'Waiting to check',checking:'Checking release information…',preparing:'Verifying and preparing the update…',rechecking:'Rechecking the prepared update…',qualification:'Isolated qualification only. Prepared does not mean installed.',changes:'Changed components',oldVersion:'Previous version',notes:'Release notes',check:'Check for updates',recheck:'Recheck',restart:'Restart and update (qualification)',elapsed:'Last check / preparation time',pending:'The package was verified, but the installed version has not changed. A safe update is still required.',pendingUnverified:'Preparation has not been reverified. No installation will start automatically.',preparationOnly:'Update prepared. Installation is not authorized.',
 idle:'Not checked',detected:'Update found; package pending verification',available:'Checked; ready to prepare (reverified on preparation)',staged:'Prepared; waiting for a safe update','staged-unverified':'Prepared record found; open details to reverify',current:'Installed version confirmed','rolled-back':'Restored version confirmed','no-feed':'No release information found. Check that the SharePoint folder has synced.','sync-incomplete':'Update files have not finished syncing. Try again after synchronization.','verification-failed':'Signature or content verification failed. Contact the maintainer.','stale-feed':'Release information expired or changed. Wait for the latest release.','stale-plan':'The update plan changed. Check again.',unavailable:'Update source unavailable. Check the folder and try again.',blocked:'Update preparation was interrupted or state is inconsistent. Contact the maintainer.',unsupported:'This release needs a host update, not supported by this qualification.',
 waitingServices:'Update prepared; waiting for component services.',kbInitializing:'Knowledge Base is initializing.',kbUnavailable:'Knowledge Base is unavailable. Recheck after recovery.',
 arming:'Preparing a safe restart',waiting:'Waiting for existing work to finish safely','waiting-restart':'Restarting and updating; waiting for recovery',reopened:'Original session connection restored',reconnecting:'New version ready; restoring the session','restoring-prior':'Previous version ready; restoring the session',refused:'Update not executed',unknown:'Recovery not yet confirmed',
 '@pair/meeting-notes':'Meeting Notes','@pair/kb-lite':'Knowledge Base','@pair/llm-provider-canonical':'Model Providers','@pair/document-processing':'Document Processing','@pair/skill-center':'Engineering Skills','@pair/llm-provider-models-ui':'Model Settings',
}
type Translate=(key:keyof typeof zh)=>string
const size=(n:number)=>n>=1048576?`${(n/1048576).toFixed(2)} MiB`:`${Math.round(n/1024)} KiB`
const known=(key:string):key is keyof typeof zh=>Object.hasOwn(zh,key)
const label=(t:Translate,key:string,fallback:string)=>known(key)?t(key):fallback
async function request(action:Action,binding?:string|Record<string,unknown>,signal?:AbortSignal):Promise<Data>{
 const body=action==='prepare'?{planId:binding}:action==='prepare-detected'?{releaseIdentity:binding}:action.startsWith('handoff-')?binding:{}
 const res=await fetch(prefix+'/'+action,action==='status'?{credentials:'same-origin',cache:'no-store',...(signal?{signal}:{})}:{method:'POST',credentials:'same-origin',cache:'no-store',...(signal?{signal}:{}),headers:{'content-type':'application/json','x-pair-update':'1'},body:JSON.stringify(body)})
 if(!res.ok){
  if(action==='handoff-arm'&&(res.status===400||res.status===403)){
   const reason=await res.json()
   if(reason&&!reason.grant&&['invalid-request','owner-required','same-origin-required'].includes(reason.error))return {phase:'refused'}
  }
  throw Error('unavailable')
 }
 const data:Data=await res.json()
 if(data.nativeOwnerRosterReady===false&&data.nativeKbOwnerMissing===true){
  try{
   const kb=await fetch('/api/pair-kc/standard/status',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{accept:'application/json'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)})
   data.nativeKbReadiness=nativeKbReadiness(kb.status,kb.status===404?await kb.text():kb.ok?await kb.json():null)
  }catch{data.nativeKbReadiness='unknown'}
 }
 return data
}
const stateOf=(source:UpdateClientSource)=>useSyncExternalStore(source.subscribe,source.getSnapshot,source.getSnapshot)
type Props={source:UpdateClientSource,t:Translate}
const installedSummary=(data:Data,t:Translate)=>data.lastChanged?`${label(t,data.lastChanged.id,data.lastChanged.id)} ${data.lastChanged.version} · ${t(data.lastResult==='rolled-back'?'lastRollback':'lastReady')}`:undefined
export function UpdateRow({source,t}:Props){
 const {data}=stateOf(source),status=data.preparationOnly&&data.phase==='staged'?t('preparationOnly'):label(t,data.phase,t('unavailable')),installed=installedSummary(data,t)
 return h('div',{className:css.row},h('div',{className:css.intro},h('strong',null,t('title')),h('span',{className:css.sub},installed?`${installed} · ${status}`:(data.currentVersion?`${t('currentVersion')} ${data.currentVersion} · ${status}`:status))),h(Button,{variant:'outline',onClick:source.open},t('view')))
}
export function UpdateOverlay({source,t}:Props){
 const {data,open,busy,notice,planned}=stateOf(source),status=data.preparationOnly&&data.phase==='staged'?t('preparationOnly'):label(t,data.phase,t('unavailable')),installed=installedSummary(data,t)
 const eligible=['detected','available'].includes(data.phase),pending=['staged','staged-unverified'].includes(data.phase)
 const prepare=()=>{source.open();void source.prepare(data)}
 return h('div',null,notice&&!open?h('div',{className:css.toast,role:'status'},h('div',{className:css.intro},h('strong',null,t('discovered')),h('span',{className:css.sub},`${data.totalBytes===undefined?t('plugin'):size(data.totalBytes)} · ${t('releaseVerified')}`)),h(Button,{variant:'outline',onClick:source.open},t('details')),h(Button,{variant:'primary',disabled:!!busy,onClick:prepare},t('prepare')),h(Button,{variant:'ghost',onClick:source.dismiss},t('later'))):null,
 h(Modal,{open,onClose:source.close,title:t('title'),description:t('source'),closeLabel:t('close'),...css.modal===undefined?{}:{className:css.modal},footer:h(Button,{variant:'outline',onClick:source.close},t('close'))},h('div',{className:css.content},
 h('div',{className:css.source},h('div',null,h('span',{className:css.label},t('currentVersion')),h('strong',null,data.currentVersion??'—'),installed?h('span',{className:css.sub},installed):null),h('div',null,h('span',{className:css.label},t('syncSource')),h('strong',null,data.sourceReady?t('packageVerified'):data.metadataVerified?t('metadataVerified'):t('awaitCheck')))),
 data.installedComponents?.length?h('details',null,h('summary',null,t('installed')),...data.installedComponents.map(x=>h('div',{key:x.id,className:css.item},h('span',null,label(t,x.id,x.id)),h('span',null,x.version)))):null,
 h('div',{role:'status',className:css.status},h('strong',null,busy==='check'?t('checking'):busy==='prepare'||busy==='prepare-detected'?t('preparing'):busy==='status'?t('rechecking'):status),h('span',{className:css.sub},t('qualification')),typeof data.readMetrics?.elapsedMs==='number'?h('span',{className:css.sub},`${t('elapsed')} · ${(data.readMetrics.elapsedMs/1000).toFixed(2)} s`):null),
 data.changed?.length?h('div',{className:css.changes},h('div',{className:css.heading},h('strong',null,t('changes')),h('span',null,size(data.totalBytes??data.changed.reduce((n,x)=>n+x.bytes,0)))),...data.changed.map(x=>h('div',{key:x.id,className:css.item},h('div',null,h('strong',null,label(t,x.id,x.id)),h('div',{className:css.sub},`${x.oldVersion??t('oldVersion')} → ${x.version}`)),h('span',null,size(x.bytes))))):null,
 data.notes?h('div',{className:css.notes},h('strong',null,t('notes')),h('p',null,data.notes)):null,
 h('div',{className:css.actions},h(Button,{variant:'outline',disabled:!!busy,onClick:()=>void source.action(pending?'status':'check')},pending?t('recheck'):t('check')),eligible?h(Button,{variant:'primary',disabled:!!busy,onClick:prepare},t('prepare')):null),
 data.plannedHandoffQualification&&data.stageVerified?h('div',{className:css.actions},h(Button,{variant:'outline',disabled:!!busy||data.nativeOwnerRosterReady===false||planned==='waiting-restart',onClick:()=>void source.beginHandoff(data)},t('restart')),planned?h('span',{role:'status'},label(t,planned,t('unknown'))):null):null,
 data.nativeOwnerRosterReady===false?h('div',{role:'status',className:css.sub},t(data.nativeKbReadiness==='unavailable'?'kbUnavailable':data.nativeKbReadiness==='pending'?'kbInitializing':'waitingServices')):null,
 pending?h('div',{className:css.sub},data.stageVerified?(data.preparationOnly?t('preparationOnly'):t('pending')):t('pendingUnverified')):null)))
}
export const inject=['slots','remote','locale']
export function apply(ctx:any){
 const source=createUpdateClientSource(request,60000,()=>ctx.remote.$plannedUpdateClient(),()=>window.location.reload())
 ctx.effect(()=>ctx.locale.register(NS,{zh,en}),'PAIR update dictionaries')
 ctx.effect(()=>{source.start();return()=>source.dispose()},'PAIR staged update observation')
 ctx.slots.inject('settings.general.group.updates.item',()=>ctx.slots.register({name:'settings.general.group.updates.item',id:'pair-enterprise-update',order:102,locale:NS},({t}:{t:Translate})=>h(UpdateRow,{source,t})))
 ctx.slots.inject('shell.overlay',()=>ctx.slots.register({name:'shell.overlay',id:'pair-enterprise-update-notice',locale:NS},({t}:{t:Translate})=>h(UpdateOverlay,{source,t})))
}
