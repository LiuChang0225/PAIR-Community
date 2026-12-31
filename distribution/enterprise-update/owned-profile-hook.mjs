import assert from 'node:assert/strict'
import {windowsNativeUpdateRootMatches} from './native-admission.mjs'
// Explicit M2e qualification seam on the existing inherited owner channel.
// No default runCli / Windows production invocation. A trusted launcher
// supplies an actual native admission participant, never UI-supplied idle.
export function ownedUpdateProfileHook(target,{binding,resolveParticipant,releaseInheritedSupervisor,deadlineMs=5000,qualificationOnly=false,windowsScope}){
 assert(qualificationOnly===true&&(process.platform==='darwin'&&process.arch==='arm64'&&windowsScope===undefined||process.platform==='win32'&&process.arch==='x64'&&windowsScope?.kind==='pair-canonical-windows-root-qualification')&&target.connected,'Owned update fixture hook unavailable')
 const keys=['runNonce','manifestSha256','generation','releaseSha256','priorProfileStamp'],hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x)
 const exact=(x,k)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===[...k].sort().join('|')
 assert(exact(binding,keys)&&uuid(binding.runNonce)&&uuid(binding.generation)&&hex(binding.manifestSha256)&&hex(binding.releaseSha256)&&hex(binding.priorProfileStamp)&&typeof resolveParticipant==='function'&&typeof releaseInheritedSupervisor==='function','Invalid update qualification binding')
 binding=Object.freeze({...binding});let attached=false,used=false
 return (ctx,shutdown)=>{
   assert(!attached&&target.connected&&(windowsScope===undefined||windowsNativeUpdateRootMatches(ctx,windowsScope))&&typeof shutdown?.shutdownForUpdate==='function','Native profile lifecycle hook missing');attached=true
   target.on('message',message=>{
     if(message?.type!=='pair-runtime-update-stop-request')return
     if(used||!exact(message,['type','binding'])||!exact(message.binding,keys)||!keys.every(k=>message.binding[k]===binding[k]))return
     used=true
     void (async()=>{
       let closure
       try{if(windowsScope!==undefined&&!windowsNativeUpdateRootMatches(ctx,windowsScope))throw Error('PAIR_UPDATE_WIN_OWNER_REQUIRED');closure=await shutdown.shutdownForUpdate(resolveParticipant(ctx,binding),deadlineMs)}catch{closure={kind:'unknown',reason:'native-dispose-unconfirmed',irreversible:true}}
       if(!target.connected)return
       const type=closure?.kind==='disposed'?'pair-runtime-update-stop-proof':'pair-runtime-update-stop-refused'
       await new Promise(resolve=>target.send({type,binding,closure},()=>resolve()))
       // Successful cooperative dispose has set the native exit code. Release
       // only inherited IPC; parent still requires observed full child close.
       // A failed/unsupported stop never closes or claims the live host stopped.
       if(closure?.kind==='disposed'&&target.connected){releaseInheritedSupervisor();target.disconnect()}
     })()
   })
 }
}
