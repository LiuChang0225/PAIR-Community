// Source preparation only. Do not call this while nativeStorageUnavailableReason()
// denies Windows. A physical profile observation is not a local-owner Peer,
// workspace/session lease, a product storage qualification or a write grant.
import {win32,isAbsolute} from 'node:path'
import {canonicalDir,confirmDir} from '../core/common.mjs'
import {Fault,observePickedWindowsKcDirectory} from './bridge.mjs'
import {NATIVE_WINDOWS_UNQUALIFIED} from './native-qualification.mjs'

const unavailable='WINDOWS_PROFILE_STORAGE_UNAVAILABLE'
function deny(code=unavailable){throw new Fault(code)}

// Pure composition check, not permission/identity proof. Both current PAIR
// launchers assign DSH_HOME = <owned work>/profile and the Lite root below it.
// Only the existing trusted launcher configuration can furnish these values.
export function isExpectedWindowsProfileStorage(profile,configured,requested){
  return [profile,configured,requested].every(x=>typeof x==='string'&&win32.isAbsolute(x)&&win32.normalize(x)===x)
    && /^[A-Za-z]:\\$/.test(win32.parse(profile).root)
    && win32.basename(profile)==='profile'
    && requested===configured&&requested===win32.join(profile,'pair-kb-lite')
}
function alive(signal){
  if(!(signal instanceof AbortSignal)||signal.aborted)deny('SCOPE_REVOKED')
}
function observedProfileMatches(profile,base,receipt){
  return receipt?.parent?.dev===profile.identity[0]&&receipt?.parent?.ino===profile.identity[1]
    && receipt?.base?.dev===base.identity[0]&&receipt?.base?.ino===base.identity[1]
}
function sameObservation(a,b){
  // The fixed observer returned independent legacy and full file IDs. Preserve
  // both views; a legacy file index is never shortened from a native 128-bit ID.
  return ['parent','base'].every(k=>
    ['dev','ino','birth'].every(f=>a[k][f]===b[k][f])
    && ['volume','id'].every(f=>a.windows[k][f]===b.windows[k][f]))
}

/** Internal preflight for the already approved host's physical data root.
 * This does not choose/create a profile, grant filesystem access, mutate ACLs,
 * create a registry or change the platform gate. Python must be furnished by
 * the same verified document runtime that native bootstrap already resolves.
 * Keep the resulting check private in the trusted composition, never HTTP/UI.
 */
export async function prepareWindowsProfileStorage({dataRoot,python,signal}={}){
  if(process.platform!=='win32')deny(NATIVE_WINDOWS_UNQUALIFIED)
  alive(signal)
  const profilePath=process.env.DSH_HOME,configured=process.env.PAIR_KB_LITE_DATA_ROOT
  if(!isExpectedWindowsProfileStorage(profilePath,configured,dataRoot)||typeof python!=='string'||!isAbsolute(python))deny()
  try{
    // Use the actual physical canonical path expected by existing registry
    // code. Do not 'fix' unfamiliar paths by silently moving to some other root.
    const profile=await canonicalDir(profilePath),base=await canonicalDir(dataRoot)
    const confirm=async()=>{
      alive(signal)
      if(process.env.DSH_HOME!==profilePath||process.env.PAIR_KB_LITE_DATA_ROOT!==configured)deny()
      await confirmDir(profile);await confirmDir(base);alive(signal)
      return true
    }
    const check=async()=>{
      await confirm()
      // Reuse the fixed metadata-only native observer, not its picked-folder
      // authorization. It has no content access or write disposition and
      // compares actual opened parent/base identities; its IPC scratch is
      // private to the already approved profile. No ancestor owner-equality rule.
      const receipt=await observePickedWindowsKcDirectory({python,tempRoot:profile.path,path:base.path,signal})
      await confirm()
      if(!observedProfileMatches(profile,base,receipt))deny()
      return receipt
    }
    const initial=await check()
    return Object.freeze({async confirm(){
      try{return await confirm()}catch(error){if(signal.aborted||error?.code==='SCOPE_REVOKED')deny('SCOPE_REVOKED');deny()}
    },async recheck(){
      try{if(!sameObservation(initial,await check()))deny();return true}
      catch(error){if(signal.aborted||error?.code==='SCOPE_REVOKED')deny('SCOPE_REVOKED');deny()}
    }})
  }catch(error){
    // Stable classifications only; no raw host paths, security configuration
    // or retry against another profile.
    if(signal.aborted||error?.code==='SCOPE_REVOKED')deny('SCOPE_REVOKED')
    deny()
  }
}
