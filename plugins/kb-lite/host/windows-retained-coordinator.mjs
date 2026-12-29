// Trusted PAIR native composition only. The existing linked/shared transaction
// coordinators retain actor/lease, human approval, unchanged candidate, and
// CURRENT/result authority. This adapter is not a route or an enable switch.
import * as fs from 'node:fs/promises'
import {join,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {prepareWindowsPrivateStorage} from './windows-private-storage.mjs'
import {createWindowsPrivatePublication} from './windows-private-publication.mjs'
import {nativeExistingWritebackUnavailableReason} from './native-qualification.mjs'
import {canonicalDir,confirmDir,ensureAuthorized,fail,sha256,jsonBytes,objectId,MAX_META,syncDir,pythonSystemEnvironment} from '../core/common.mjs'
import {nativeCopyProcessReceipt} from '../core/kc-parity-vault.mjs'

const worker=fileURLToPath(new URL('../runtime/kc-writeback.py',import.meta.url))
const pending='KC_WRITEBACK_RECOVERY_REQUIRED'
const invalid='KC_WRITEBACK_JOURNAL_INVALID'
const unavailable='KC_BOUND_OPERATION_UNQUALIFIED'
const same=(a,b)=>jsonBytes(a).equals(jsonBytes(b))
const warning='COMMIT_DURABILITY_UNCONFIRMED'
const hostCoordinators=new WeakSet()
export function isWindowsRetainedCoordinator(value){return !!value&&hostCoordinators.has(value)}
const prefix=k=>{if(!objectId(k))fail(invalid);return 'kc-native-'+k}
const names=k=>({prepared:prefix(k)+'-prepared.json',result:prefix(k)+'-result.json'})
function parse(bytes){try{return JSON.parse(bytes.toString('utf8'))}catch{fail(invalid)}}

// This is the actual normal-process publication receipt. Never relabel the
// directory warning as fsync/power-loss evidence or accept an arbitrary success.
async function publish(publication,leaf,data,opts){
  const bytes=jsonBytes(data)
  const receipt=await publication.publishNewRecord(publication.root,leaf,bytes,opts)
  if(receipt?.committed!==true||!same(receipt.warnings,[warning]))fail(pending)
  if(!(await publication.readPrivate(publication.root,leaf,MAX_META,opts)).equals(bytes))fail(invalid)
}
async function read(publication,leaf,opts,optional=false){
  try{return await publication.readPrivate(publication.root,leaf,MAX_META,opts)}
  catch(e){if(optional&&e?.code==='ENOENT')return null;throw e}
}
async function run(python,job,request,opts){
  await ensureAuthorized(opts)
  const bytes=jsonBytes(request)
  if(bytes.length>MAX_META)fail(invalid)
  const signal=opts.signal
  return new Promise((resolve,reject)=>{
    let child,reason,checking=false,seen=0
    const chunks=[]
    try{child=spawn(python,['-I','-B','-X','utf8',worker],{cwd:job,env:{...pythonSystemEnvironment(),HOME:job,USERPROFILE:job,TMP:job,TEMP:job,PYTHONUTF8:'1'},shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']})}
    catch{return reject(new Error(pending))}
    function stop(code){reason=code;child.kill('SIGKILL')}
    const abort=()=>stop('OPERATION_CANCELLED')
    const timer=setInterval(async()=>{
      if(checking)return
      checking=true
      try{await ensureAuthorized(opts)}catch{abort()}finally{checking=false}
    },100)
    const cleanup=()=>{clearInterval(timer);signal?.removeEventListener('abort',abort)}
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort()
    child.stdout.on('data',b=>{seen+=b.length;if(seen<=MAX_META)chunks.push(b);else stop(pending)})
    child.stderr.resume();child.stdin.on('error',()=>{})
    child.on('error',()=>{cleanup();reject(new Error(pending))})
    child.on('close',(code,termination)=>{
      cleanup()
      if(reason)return reject(new Error(reason))
      const receipt=nativeCopyProcessReceipt(code,termination,Buffer.concat(chunks).toString('utf8'))
      // Real successful normal close. Stable business errors only.
      if(!receipt?.ok||!same(receipt.warnings,['DIRECTORY_SYNC_UNCONFIRMED'])){
        const error=receipt?.error
        return reject(Object.assign(new Error(pending),{code:typeof error==='string'&&/^[A-Z0-9_]{1,100}$/.test(error)?error:pending}))
      }
      resolve(receipt)
    })
    child.stdin.end(bytes)
  }).then(async receipt=>{await ensureAuthorized(opts);return receipt},error=>fail(error?.code==='KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED'?error.code:pending))
}

/** Actual trusted native boot may instantiate this only after its existing
 * external-write admission is independently qualified. This factory does not
 * turn on that admission. The observer verifies ordinary owner/access on the
 * real private journal root and every published/read entry, without changing it.
 */
export function createWindowsRetainedCoordinator({dataRoot,nativeModuleRoot,python,windowsAdmission,signal}={}){
  if(process.platform!=='win32'||nativeExistingWritebackUnavailableReason(windowsAdmission)||![dataRoot,nativeModuleRoot,python].every(x=>typeof x==='string'&&isAbsolute(x))||!(signal instanceof AbortSignal))fail(unavailable)
  function active(){if(nativeExistingWritebackUnavailableReason(windowsAdmission)||signal.aborted)fail(unavailable)}
  async function publication(transactionRoot){
    active()
    const privateStorage=await prepareWindowsPrivateStorage({dataRoot,transactionRoot,python,signal})
    active();return createWindowsPrivatePublication({transactionRoot,nativeModuleRoot,privateStorage})
  }
  async function checkRoot(root,opts){const pub=await publication(root);await pub.checkDir(pub.root,opts);return true}
  async function privateOptions(root,opts){
    active()
    const storage=await prepareWindowsPrivateStorage({dataRoot,transactionRoot:root,python,signal})
    await ensureAuthorized(opts);active()
    // Extra actual-entry checks before copying any approved private bytes.
    // They do not provide an actor grant or make an unqualified writer available.
    return {verifyPrivateEntry:async input=>{active();const observed=await storage.verifyPrivateEntry(input);active();return observed}}
  }
  async function publishRecord(root,leaf,value,opts){
    const pub=await publication(root)
    await publish(pub,leaf,value,opts)
    return {committed:true,warnings:[warning]}
  }
  async function readRecord(root,leaf,opts){
    const pub=await publication(root),bytes=await read(pub,leaf,opts,true)
    return bytes===null?null:parse(bytes)
  }
  async function open({journalRoot,journal,afterRoot},opts){
    if(typeof opts?.guard!=='function'||!journal?.windowsPlan)fail(invalid)
    const linked=journal.kind==='kc-native'
    if(!linked&&journal.type!=='kc-shared-writeback-v1')fail(invalid)
    const key=linked?journal.draftId:journal.transactionId,recordNames=names(key)
    const activeLeaf=linked?'kc-writeback.json':'active.json',purpose=linked?'open-vault':'share-input'
    const binding=linked?journal.binding:journal.target
    const pub=await publication(journalRoot),afterTarget=await canonicalDir(afterRoot)
    const bytes=jsonBytes(journal),intentSha256=sha256(bytes)
    await ensureAuthorized(opts)
    async function intent(){
      const actual=await read(pub,activeLeaf,opts)
      if(!actual.equals(bytes))fail(invalid)
    }
    async function published(leaf,type){
      await intent()
      const raw=await read(pub,leaf,opts,true)
      if(raw===null)return null
      const record=parse(raw)
      if(record?.kind!==type||record.intentSha256!==intentSha256)fail(invalid)
      return record
    }
    async function phase(choice,action,prepared,resolved=false){
      active();await intent();await ensureAuthorized(opts);await confirmDir(binding);await confirmDir(afterTarget)
      const r=await run(python,pub.root.path,{binding,afterTarget,changes:journal.changes,windowsPlan:journal.windowsPlan,purpose,choice,phase:action,prepared,resolved},opts)
      active();await intent()
      return r
    }
    async function prepared(){
      return published(recordNames.prepared,'kc-native-prepared-record/v1')
    }
    async function prepare(choice){
      let record=await prepared()
      if(record)return record.prepared
      const receipt=await phase(choice,'prepare',undefined)
      if(receipt.prepared?.kind!=='kc-windows-retained-prepared/v1'||receipt.prepared.planId!==journal.windowsPlan.id)fail(invalid)
      record={kind:'kc-native-prepared-record/v1',intentSha256,prepared:receipt.prepared}
      await publish(pub,recordNames.prepared,record,opts)
      if(!same(await prepared(),record))fail(invalid)
      return record.prepared
    }
    async function result(){
      return published(recordNames.result,'kc-native-observed-result/v1')
    }
    return Object.freeze({
      async publishIntent(){
        if(await read(pub,activeLeaf,opts,true)!==null)fail(pending)
        await publish(pub,activeLeaf,journal,opts);await intent()
      },
      async prepared(){return (await prepared())?.prepared??null},
      async apply(choice){
        if(await result())fail(pending)
        const own=await prepare(choice)
        return phase(choice,'apply',own)
      },
      async observe(choice,resolved=false){
        const own=(await prepared())?.prepared
        if(!own)fail(pending)
        return phase(choice,'observe',own,resolved)
      },
      result,
      async recordResult(outcome){
        const prior=await result()
        const record={kind:'kc-native-observed-result/v1',intentSha256,outcome}
        if(prior){if(!same(prior,record))fail(invalid);return prior}
        await publish(pub,recordNames.result,record,opts)
        return result()
      },
      async cleanup(outcome){
        const final=await result()
        if(!final||!same(final.outcome,outcome))fail(invalid)
        const own=(await prepared())?.prepared
        if(own)await phase(outcome.choice,'cleanup',own,true)
      },
      async clear(outcome){
        const final=await result()
        if(!final||!same(final.outcome,outcome))fail(invalid)
        // The caller has independently reread the actual final live tree and
        // its authoritative CURRENT/result. Remove only this exact private
        // active marker, not its immutable preparation/outcome receipts.
        await intent();await ensureAuthorized(opts);await pub.checkDir(pub.root,opts);await intent()
        await fs.unlink(join(pub.root.path,activeLeaf));await syncDir(pub.root.path)
      }
    })
  }
  const service=Object.freeze({open,checkRoot,privateOptions,publishRecord,readRecord,resultName:key=>names(key).result})
  hostCoordinators.add(service);return service
}
