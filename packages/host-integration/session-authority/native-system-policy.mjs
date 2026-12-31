/** Host-owned canonical static prompt mapping for the documented SDK customize
 * mode. Runtime context and workspace instructions are not static policy. */
import {createHash} from 'node:crypto'
import {isGeneralProviderText} from './text-policy.mjs'
const fail=()=>{throw Error('PAIR_NATIVE_SYSTEM_POLICY_UNQUALIFIED')}
const identityNames=new Set(['harness:identity','deployment:persona-prefix'])
const order=(a,b)=>a.order-b.order||(a.name<b.name?-1:a.name>b.name?1:0)
export function nativeSystemPolicy(sections){
 if(!Array.isArray(sections)||sections.some(s=>!s||typeof s.name!=='string'||!s.name.length||!Number.isFinite(s.order)||typeof s.text!=='string')||new Set(sections.map(s=>s.name)).size!==sections.length)fail()
 const sorted=sections.slice().sort(order).filter(s=>s.text.length>0)
 const identity=sorted.filter(s=>identityNames.has(s.name)).map(s=>s.text).join('\n\n'),content=sorted.filter(s=>!identityNames.has(s.name)).map(s=>s.text).join('\n\n')
 if(!isGeneralProviderText(identity)||content&&!isGeneralProviderText(content))fail()
 const sha256=createHash('sha256').update(JSON.stringify({identity,content})).digest('hex')
 return Object.freeze({identity,content,sha256})
}
export function sdkNativeSystemConfig(policy){
 if(!policy||!Object.isFrozen(policy)||!isGeneralProviderText(policy.identity)||typeof policy.content!=='string'||policy.content&&!isGeneralProviderText(policy.content)||policy.sha256!==createHash('sha256').update(JSON.stringify({identity:policy.identity,content:policy.content})).digest('hex'))fail()
 return Object.freeze({mode:'customize',sections:Object.freeze({identity:Object.freeze({action:'replace',content:policy.identity})}),content:policy.content})
}
/** Pure readback of the native system-prompt source rows. The original
 * native SystemPrompt service owns their generation and state; this only
 * verifies a closed text receipt against those exact persisted facts. */
export function nativeSystemPolicyFromEvents(events){
 const sections=new Map()
 for(const event of events){
  if(event.type!=='system/message')continue
  const m=event.data?.message,s=m?.source
  if(!isNativeSystemEvent(event))fail()
  if(s.reset)sections.clear()
  for(const v of s.sections){if(v.state==='retired')sections.delete(v.name);else sections.set(v.name,{name:v.name,order:v.order,text:m.content[v.contentIndex].text})}
 }
 return nativeSystemPolicy([...sections.values()])
}
export function isNativeSystemEvent(e){
 if(e?.type!=='system/message')return false
 const m=e.data?.message,s=m?.source
 return m?.role==='system'&&s?.kind==='system-prompt'&&Array.isArray(s.sections)&&Array.isArray(m.content)&&m.content.every(c=>c?.type==='text'&&typeof c.text==='string'&&c.text.isWellFormed()&&!c.text.includes('\0'))&&s.sections.every(v=>v&&typeof v.name==='string'&&v.name.length>0&&(v.state==='retired'||v.state==='active'&&Number.isFinite(v.order)&&Number.isInteger(v.contentIndex)&&m.content[v.contentIndex]?.type==='text'))
}
