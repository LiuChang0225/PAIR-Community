/** Qualification-only native sidebar HOC; standard New Session remains unchanged. */
import {useEffect,useState,useSyncExternalStore} from 'react'
import type {Context} from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
export const inject=['sessions','uiWorkspace','slots','connection']
export function apply(ctx:Context):void{
 ctx.slots.inject('sidebar.session.action',()=>ctx.slots.register(
  {name:'sidebar.session.action',id:'pair-c212-engine-picker',order:100},
  ({children,wide})=>{
   const generation=useSyncExternalStore(ctx.connection.generation.subscribe,ctx.connection.generation.getSnapshot)
   const [available,setAvailable]=useState<'text'|'native-read-fixture'|Readonly<{provider:'opencode-go';model:string;contractVersion?:2|3|4|5|6|7|8}>|undefined>(undefined)
   useEffect(()=>{
    let current=true
    setAvailable(undefined)
    if(generation)void (async()=>{
      const errors=await ctx.sessions.discoverProviderPreview?.(8).catch((error:unknown)=>{if((error as {code?:string})?.code==='gateway/arguments-invalid')return undefined;throw error})
      const newest=errors??await ctx.sessions.discoverProviderPreview?.(7).catch((error:unknown)=>{if((error as {code?:string})?.code==='gateway/arguments-invalid')return undefined;throw error})
      const tools=newest??await ctx.sessions.discoverProviderPreview?.(4).catch((error:unknown)=>{
        if((error as {code?:string})?.code==='gateway/arguments-invalid')return undefined // older descriptor lacks V4
        throw error
      })
      const general=tools??await ctx.sessions.discoverProviderPreview?.(3).catch(()=>undefined)
      const preview=general??await ctx.sessions.discoverProviderPreview?.()
      if(!current)return
      if(preview?.kind==='host-product')return // ordinary product selector owns this capability
      if(preview)setAvailable(Object.freeze({provider:preview.provider,model:preview.model,...preview.contractVersion!==2?{contractVersion:preview.contractVersion}:{}}))
      else{const fixture=await ctx.sessions.discoverFixture?.();if(current)setAvailable(fixture)}
    })().catch(()=>{})
    return ()=>{current=false}
   },[generation])
   if(!available||!wide)return <>{children}</>
   const preview=typeof available==='object'?available:undefined
   return <div style={{display:'flex',alignItems:'center',gap:4,flex:'1 1 0%',minWidth:0,width:'100%'}}>
    <div style={{display:'flex',flex:'1 1 0%',minWidth:0}}>{children}</div>
    <button type="button" aria-label={(preview?.contractVersion===8||preview?.contractVersion===7||preview?.contractVersion===4)?'New Copilot SDK tool-enabled developer preview':preview?.contractVersion===3?'New Copilot SDK general text developer preview':preview?'New Copilot SDK developer preview':available==='native-read-fixture'?'New Copilot SDK read-only fixture':'New Copilot SDK test session'} title={(preview?.contractVersion===8||preview?.contractVersion===7||preview?.contractVersion===4)?'Copilot SDK · '+preview.model+' · native tools developer preview':preview?.contractVersion===3?'Copilot SDK · '+preview.model+' · general text developer preview':preview?'Copilot SDK · '+preview.model+' · fixed synthetic text preview':available==='native-read-fixture'?'Copilot SDK native read-only fixture':'Copilot SDK text fixture'}
      onClick={()=>ctx.uiWorkspace.startSession(undefined,{engineId:'copilot-sdk',...preview?{previewSelection:preview}:available==='native-read-fixture'?{qualification:available}:{}})}
      style={{flex:'0 0 auto',font:'inherit',fontSize:11,padding:'3px 5px',whiteSpace:'nowrap',border:'1px solid currentColor',borderRadius:5,background:'transparent',color:'inherit'}}>{(preview?.contractVersion===8||preview?.contractVersion===7||preview?.contractVersion===4)?'SDK tools':preview?.contractVersion===3?'SDK text':preview?'SDK preview':available==='native-read-fixture'?'SDK read':'SDK'}</button>
   </div>
  }))
}
