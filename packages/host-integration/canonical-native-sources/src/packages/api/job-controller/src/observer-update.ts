/** One existing native iterator owns its own finite update terminal.
 * No extra queue, abort controller, or profile-wide registry. The Gateway
 * uses the exact physical source signal and original mounted owner. */
import { symbols } from '@deepseek-ai/cordis'
export const observerUpdateKey=Symbol.for('@pair/native-observer-update/v1')
export function observerUpdate(signal:AbortSignal,owner:object,endpoint:string){
  const actual=Reflect.get(owner,symbols.original)??owner
  let phase:'live'|'retiring'|'closed'|'lost'='live'
  let pending:{ready:()=>boolean;wake:()=>void}|undefined
  const quiet=()=>phase==='live'&&!signal.aborted&&pending!==undefined&&pending.ready()
  const witness=Object.freeze({owner:actual,endpoint,signal,quiet,retire(check:()=>void,before:()=>void){
    if(!quiet()||!pending)throw Error('PAIR_NATIVE_OBSERVER_NOT_DRAINED')
    check();before();check();phase='retiring';pending.wake()
  },ended:()=>phase==='closed'&&!signal.aborted})
  if(Object.getOwnPropertyDescriptor(signal,Symbol.for('@pair/native-observer-source/v1'))?.value===endpoint){
    if(Object.getOwnPropertyDescriptor(signal,observerUpdateKey)!==undefined)throw Error('PAIR_NATIVE_OBSERVER_SIGNAL_REUSED')
    Object.defineProperty(signal,observerUpdateKey,{value:witness})
  }
  return {
    get retiring(){return phase==='retiring'},
    async wait(wait:Promise<void>,ready:()=>boolean,wake:()=>void){
      if(phase!=='live')return
      const row={ready,wake};pending=row
      try{await wait}finally{if(pending===row)pending=undefined}
    },
    close(){
      phase=phase==='retiring'&&!signal.aborted?'closed':'lost'
      pending=undefined
    },
  }
}
