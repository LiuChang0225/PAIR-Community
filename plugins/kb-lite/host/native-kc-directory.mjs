import {randomUUID} from 'node:crypto'
import {basename,parse} from 'node:path'
import {homedir} from 'node:os'
import {canonicalDir,confirmDir} from '../core/common.mjs'
import {Fault,observePickedWindowsKcImport,observePickedWindowsKcDirectory,observeWindowsFederationRoot} from './bridge.mjs'

const kinds=new Set(['open-vault','import-vault','export-vault','ingest-directory','pattern-pull','share-input','share-output','recover-vault','federation-shared'])
const bad=code=>{throw new Fault(code)}
/** A real native picker is the only source of these grants. The browser receives
 * a short-lived opaque token and a confirmation label, never power to choose a
 * filesystem path by posting JSON. The selected root is identity-pinned. */
export function createNativeKcDirectoryGrants({getPicker,signal,importRuntime}){
 if(typeof getPicker!=='function')bad('NATIVE_KC_DIRECTORY_UNAVAILABLE')
 const grants=new Map(),byScope=new Map()
 const grantKey=(scope,kind)=>scope+'|'+(['share-input','share-output'].includes(kind)?kind:'directory')
 const remove=id=>{const row=grants.get(id);if(!row)return;grants.delete(id);const key=grantKey(row.scope,row.kind);if(byScope.get(key)===id)byScope.delete(key)}
 function available(){try{return !signal?.aborted&&getPicker()?.kind==='native'&&typeof getPicker()?.pick==='function'}catch{return false}}
 async function pick({scope,kind,taskSignal,requestSignal,guard}){
   if(!available())bad('NATIVE_KC_DIRECTORY_UNAVAILABLE')
   if(!kinds.has(kind)||typeof scope!=='string'||!scope||!taskSignal||taskSignal.aborted||!await guard())bad('SCOPE_REVOKED')
   const picker=getPicker(),cancel=AbortSignal.any([taskSignal,...(requestSignal?[requestSignal]:[]),...(signal?[signal]:[])])
   const chosen=await picker.pick(cancel)
   if(cancel.aborted||!await guard())bad('SCOPE_REVOKED')
   if(chosen===null)return {cancelled:true}
   const pin=await canonicalDir(chosen).catch(()=>bad('NATIVE_KC_DIRECTORY_UNAVAILABLE'))
   if(pin.path===parse(pin.path).root||pin.path===homedir())bad('KC_DIRECTORY_ROOT_NOT_ALLOWED')
   if(process.platform==='win32'&&(kind==='open-vault'||kind==='import-vault'||kind==='export-vault'||kind==='ingest-directory'||kind==='federation-shared'||kind==='pattern-pull'||kind==='share-input'||kind==='share-output'||kind==='recover-vault')){
     if(!importRuntime?.python||!importRuntime?.tempRoot)bad('NATIVE_KC_DIRECTORY_UNAVAILABLE')
     const observe=(kind==='open-vault'||kind==='import-vault')?observePickedWindowsKcImport:(kind==='federation-shared'||kind==='recover-vault')?observeWindowsFederationRoot:observePickedWindowsKcDirectory
     const observed=await observe({...importRuntime,path:pin.path,signal:cancel})
     if(observed.base.dev!==pin.identity[0]||observed.base.ino!==pin.identity[1])bad('KC_DIRECTORY_CHANGED')
     if(kind==='open-vault')pin.kcBoundSelection=observed
     else if(kind==='import-vault')pin.kcImportSelection=observed
     else if(kind==='recover-vault')pin.kcRecoverySelection=observed
     else if(kind==='federation-shared')pin.kcFederationSelection=observed
     else if(kind==='pattern-pull')pin.kcPatternSelection=observed
     else if(kind==='share-input')pin.kcShareInputSelection=observed
     else if(kind==='share-output')pin.kcShareOutputSelection=observed
     else if(kind==='ingest-directory')pin.kcDocumentSelection=observed
     else pin.kcExportSelection=observed
   }
   if(cancel.aborted||!await guard())bad('SCOPE_REVOKED')
   for(const [id,row] of grants)if(row.deadline<=Date.now())remove(id)
   const key=grantKey(scope,kind),prev=byScope.get(key);if(prev)remove(prev)
   const id=randomUUID(),deadline=Date.now()+120_000;grants.set(id,{pin,scope,kind,deadline,signal:taskSignal});byScope.set(key,id)
   taskSignal.addEventListener('abort',()=>remove(id),{once:true})
   // The actual owner sees the location before explicit confirm, not through
   // background discovery or an arbitrary path supplied by the front end.
   return {directoryReceiptId:id,directoryLabel:basename(pin.path),displayPath:pin.path,kind,expiresAt:deadline}
 }
 async function take({scope,kind,directoryReceiptId,guard}){
   const row=grants.get(directoryReceiptId)
   if(!row||row.scope!==scope||row.kind!==kind||row.deadline<=Date.now()||row.signal.aborted||signal?.aborted||!await guard())bad('KC_DIRECTORY_GRANT_REQUIRED')
   // consume before handing it to the authorized mutation/export. Failed
   // identity checks cannot be retried against a different/new path.
   remove(directoryReceiptId)
   await confirmDir(row.pin).catch(()=>bad('KC_DIRECTORY_CHANGED'))
   if(!await guard()||row.signal.aborted||signal?.aborted)bad('SCOPE_REVOKED')
   return row.pin
 }
 function cancel({scope,directoryReceiptId}){const row=grants.get(directoryReceiptId);if(!row||row.scope!==scope)return {cancelled:false};remove(directoryReceiptId);return {cancelled:true}}
 function close(){grants.clear();byScope.clear()}
 signal?.addEventListener('abort',close,{once:true})
 return {available,pick,take,cancel,close,updateIdle:()=>grants.size===0&&byScope.size===0}
}
