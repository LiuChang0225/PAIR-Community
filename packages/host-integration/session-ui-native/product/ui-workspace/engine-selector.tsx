/** Optional alternate engine in the ordinary native workspace session action.
 * Discovery is authoritative; the original New Session button and shortcut remain Pi. */
import {useEffect,useState,useSyncExternalStore} from 'react'
import {IconChevronDownOutlineRegular,Menu} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {Context} from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {UiWorkspaceService} from './navigation.ts'
type Selection = Readonly<{provider:string;model:string;contractVersion:8}>
const ns='pair-engine-selection'
const en={choose:'Choose agent engine',pi:'Pi (default)',sdk:'Copilot SDK (text preview)'}
const zh={choose:'选择 Agent 内核',pi:'Pi（默认）',sdk:'Copilot SDK（文本预览）'}
declare module '@deepseek-ai/dsh-client-ui-slots/client' {interface LocaleNamespaceMap {'pair-engine-selection':keyof typeof en}}
export function registerNativeEngineSelection(ctx:Context,workspace:UiWorkspaceService):void {
 ctx.effect(()=>ctx.locale.register(ns,{en,zh}),'PAIR: engine selection locale')
 ctx.inject(['connection'],scope=>scope.slots.inject('sidebar.session.action',()=>scope.slots.register(
  {name:'sidebar.session.action',id:'pair-engine-selection',order:100,locale:ns},
  ({children,wide,t})=>{
   const generation=useSyncExternalStore(scope.connection.generation.subscribe,scope.connection.generation.getSnapshot)
   const [selections,setSelections]=useState<readonly Selection[]>([])
   const [open,setOpen]=useState(false)
   useEffect(()=>{
    let current=true
    setSelections([]);setOpen(false)
    if(generation)void scope.sessions.discoverProviderPreview?.(8).then(value=>{
     if(current&&value?.contractVersion===8)setSelections(value.kind==='host-product'?value.models.map(m=>Object.freeze({...m,contractVersion:8 as const})):[Object.freeze({provider:value.provider,model:value.model,contractVersion:8 as const})])
    }).catch(()=>{/* Optional route unavailable; preserve ordinary Pi. */})
    return ()=>{current=false}
   },[generation])
   if(!selections.length||!wide)return <>{children}</>
   return <div style={{display:'flex',alignItems:'center',gap:4,flex:'1 1 0%',minWidth:0,width:'100%'}}>
    <div style={{display:'flex',flex:'1 1 0%',minWidth:0}}>{children}</div>
    <Menu open={open} onClose={()=>setOpen(false)} align="end" dense portal
     items={[{id:'pi',label:t('pi')},...selections.map((m,i)=>({id:'sdk-'+i,label:t('sdk')+' · '+m.provider+'/'+m.model}))]}
     onSelect={id=>{setOpen(false);if(id==='pi')workspace.startSession();else {const selection=selections.find((_,i)=>id==='sdk-'+i);if(selection)workspace.startSession(undefined,{engineId:'copilot-sdk',previewSelection:selection})}}}
     anchor={<button type="button" aria-label={t('choose')} aria-haspopup="menu" aria-expanded={open} title={t('choose')}
      onClick={()=>setOpen(v=>!v)}
      style={{flex:'0 0 28px',height:38,display:'grid',placeItems:'center',border:'0.5px solid var(--dsw-alias-border-l3)',borderRadius:'var(--dsw-radius-md)',background:'var(--dsw-alias-button-elevated-fill)',color:'var(--dsw-alias-label-primary)',cursor:'pointer'}}><IconChevronDownOutlineRegular size={14}/></button>}/>
   </div>
  })))
}
