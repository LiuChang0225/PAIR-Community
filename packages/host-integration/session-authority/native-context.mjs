import {isGeneralProviderText} from './text-policy.mjs'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)
const shape=(v,required,optional=[])=>plain(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k))
const text=v=>typeof v==='string'&&v.isWellFormed()&&!v.includes('\0')
export function isNativeContextMessage(m,system=false){
 if(!shape(m,['id','role','source','content'])||!uuid.test(m.id??'')||m.role!=='user'||!Array.isArray(m.content)||m.content.length!==1||!shape(m.content[0],['type','text'])||m.content[0].type!=='text'||!isGeneralProviderText(m.content[0].text))return false
 const s=m.source
 if(s?.kind==='skill-catalog')return shape(s,['kind','form','entries'],['update','incomplete'])&&s.form==='catalog'&&(!Object.hasOwn(s,'update')||s.update===true)&&(!Object.hasOwn(s,'incomplete')||s.incomplete===true)&&Array.isArray(s.entries)&&s.entries.every(e=>shape(e,['name','description'])&&text(e.name)&&e.name.length>0&&text(e.description))
 if(s?.kind==='skill-invocation')return shape(s,['kind','form','name'])&&s.form==='instructions'&&text(s.name)&&s.name.length>0
 if(s?.kind==='latest-reminder'||s?.kind==='time-context')return shape(s,['kind','form','sections'])&&s.form==='snapshot'&&Array.isArray(s.sections)&&s.sections.length===1&&shape(s.sections[0],['name','text'])&&s.sections[0].name===s.kind&&text(s.sections[0].text)&&m.content[0].text===`<system-reminder>\n${s.sections[0].text}\n</system-reminder>`
 if(system&&s?.kind==='agent-instructions'){
  return shape(s,['kind','form','changes'],['baseline','baselineIdentity'])&&s.form==='instructions'&&(!Object.hasOwn(s,'baseline')||s.baseline===true)&&Object.hasOwn(s,'baseline')===Object.hasOwn(s,'baselineIdentity')&&(!s.baseline||text(s.baselineIdentity)&&s.baselineIdentity.length>0)&&Array.isArray(s.changes)&&s.changes.every(c=>shape(c,['action','scope','path'],['digest'])&&['set','replace','remove'].includes(c.action)&&typeof c.scope==='string'&&c.scope.isWellFormed()&&text(c.path)&&c.path.length>0&&(c.action==='remove'?!Object.hasOwn(c,'digest'):typeof c.digest==='string'&&/^[0-9a-f]{40}$/u.test(c.digest)))
 }
 if(system&&s?.kind==='runtime-context'){
  if(!shape(s,['kind','form','sections'])||s.form!=='snapshot'||!Array.isArray(s.sections)||!s.sections.every(v=>shape(v,['name','text'])&&text(v.name)&&v.name.length>0&&text(v.text))||new Set(s.sections.map(v=>v.name)).size!==s.sections.length)return false
  const body=s.sections.map(v=>v.text).join('\n\n').replace(/<\/system-reminder\s*>/gi,tag=>`<\\${tag.slice(1)}`),t=m.content[0].text
  if(!s.sections.length)return t==='<system-reminder>\nCurrent runtime context: none. Earlier runtime-context snapshots no longer apply.\n</system-reminder>'
  return ['The following information describes your current session:','The following information describes your current session. It replaces earlier versions of this context, including any retained in conversation summaries.'].some(intro=>t===`<system-reminder>\n${intro}\n\n${body}\n</system-reminder>`)
 }
 return false
}
/** The caller must provide actual native waterfall output, not RPC arguments. */
export function captureNativeContext(proposed,decision,system=false){
 if(decision?.kind!=='enter'||decision.startsRequestSeries===true||!Array.isArray(decision.messages)||decision.messages[0]!==proposed||decision.messages.length>65)throw Error('PAIR_TEXT_NATIVE_PRESTEP_REFUSED')
 const seen=new Set([proposed.id]),messages=[]
 for(const message of decision.messages.slice(1)){
  if(!Object.isFrozen(message)||!isNativeContextMessage(message,system)||seen.has(message.id))throw Error('PAIR_TEXT_NATIVE_CONTEXT_UNQUALIFIED')
  seen.add(message.id);messages.push(message)
 }
 return Object.freeze(messages)
}
export function nativeAdditionalContext(messages,system=false){
 if(!Array.isArray(messages)||messages.length>64||!messages.every(m=>isNativeContextMessage(m,system))||new Set(messages.map(m=>m.id)).size!==messages.length)throw Error('PAIR_TEXT_NATIVE_CONTEXT_UNQUALIFIED')
 const result=messages.map(m=>m.content[0].text).join('\n\n')
 if(result&&!isGeneralProviderText(result))throw Error('PAIR_TEXT_NATIVE_CONTEXT_UNQUALIFIED')
 return result
}
/** Pinned SDK 2.0.16 wraps hook context after the raw human content, with its
 * own generated clock prefix. Require the exact suffix, not substring search. */
export function matchesNativeTransformedContext(prompt,context,transformed){
 if(typeof transformed!=='string'||!isGeneralProviderText(prompt)||typeof context!=='string')return false
 const suffix=prompt+(context?'\n\n<system_reminder>\n'+context+'\n</system_reminder>':'')
 if(!transformed.endsWith(suffix))return false
 const prefix=transformed.slice(0,-suffix.length)
 return prefix===''||/^<current_datetime>[^<>\r\n]+<\/current_datetime>\n\n$/u.test(prefix)
}

/** Exact pinned SDK postToolUse transport mapping; native result remains raw. */
export function nativeToolResultWithContext(raw,name,context){
 if(typeof raw!=='string'||!raw||typeof name!=='string'||!(/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/u.test(name))||typeof context!=='string')throw Error('PAIR_NATIVE_TOOL_CONTEXT_UNQUALIFIED')
 return raw+(context?'\n\nTool "'+name+'" succeeded. Additional guidance from postToolUse hooks:\n'+context:'')
}

/** Actual host pre-step continuation, never accepts a new human or tool result. */
export function captureNativeContinuation(decision){
 if(decision?.kind!=='enter'||decision.startsRequestSeries===true||!Array.isArray(decision.messages)||decision.messages.length>64)throw Error('PAIR_TEXT_NATIVE_PRESTEP_REFUSED')
 const seen=new Set(),list=[]
 for(const message of decision.messages){if(!Object.isFrozen(message)||!isNativeContextMessage(message,true)||seen.has(message.id))throw Error('PAIR_TEXT_NATIVE_CONTEXT_UNQUALIFIED');seen.add(message.id);list.push(message)}
 return Object.freeze(list)
}
