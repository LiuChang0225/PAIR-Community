// Private Windows transport for the existing native external authority.
// Product admission is independently gated and remains unavailable on Windows.
// options are supplied only by trusted composition after physical W0 checks.
// No discovery or authority issuance; the same Host dispatcher owns all data.
import { spawn } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { win32 as path } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnScopedExternalMcp } from './external-mcp.mjs'
import { Fault } from './bridge.mjs'

const shim=fileURLToPath(new URL('../runtime/win_external_stdio.py',import.meta.url))
const offered=new WeakSet(),boundOffers=new WeakSet()
export const isWindowsBoundExternalOffer=offer=>typeof offer==='function'&&boundOffers.has(offer)
const name=/^pair-kb-invite-[0-9a-f]{32}\.json$/
const fail=code=>{throw new Fault(code)}
const expire=()=>new Fault('EXTERNAL_GRANT_EXPIRED')
const validRoot=p=>typeof p==='string'&&/^[a-z]:\\/i.test(p)&&p===path.normalize(p)&&p!==path.parse(p).root
const missing=async p=>{try{await lstat(p);return false}catch(e){return e?.code==='ENOENT'}}

// Only native composition supplies a fresh, already verified shared runtime
// and the same checked registry profile. This check is additive, never an
// owner/lease/consent substitute, and does not issue or start an invitation.
function runtimeStamp(value){
  if(!value||!validRoot(value.root)||!validRoot(value.pythonPath)||
     value.pythonPath!==path.join(value.root,'dependencies','python','python.exe')||
     value.workspaceDependencies?.python!==value.pythonPath||
     value.workspaceDependencies.pythonPackages!==path.join(value.root,'dependencies','python','Lib','site-packages')||
     typeof value.pythonVersion!=='string'||!/^3\.\d+\.\d+$/.test(value.pythonVersion)||
     typeof value.manifestSha256!=='string'||!/^[a-f0-9]{64}$/.test(value.manifestSha256))fail('LOCAL_CONNECTOR_UNAVAILABLE')
  return JSON.stringify([value.root,value.pythonPath,value.pythonVersion,value.manifestSha256,value.workspaceDependencies.pythonPackages])
}
function boundedCheck(signal,check){
  return new Promise((resolve,reject)=>{
    const settle=(fn,value)=>{signal.removeEventListener('abort',cancel);fn(value)}
    const cancel=()=>settle(reject,new Fault('EXTERNAL_GRANT_REQUIRED'))
    if(signal.aborted){cancel();return}
    signal.addEventListener('abort',cancel,{once:true})
    Promise.resolve().then(()=>{if(signal.aborted)throw new Fault('EXTERNAL_GRANT_REQUIRED');return check()})
      .then(value=>settle(resolve,value),error=>settle(reject,error))
  })
}

/** Private native host binding, reachable only after product admission and
 * the existing native owner allocator's explicit offer choice. No path or
 * runtime may be supplied by the external caller. The separate existing
 * authority still validates the live task grant at offer and every tool call.
 */
export function bindWindowsExternalOffer({verifiedRuntime,resolveVerified,privateRoot,confirmProfile}={}){
  const stamp=runtimeStamp(verifiedRuntime)
  if(!validRoot(privateRoot)||typeof resolveVerified!=='function'||typeof confirmProfile!=='function')fail('LOCAL_CONNECTOR_UNAVAILABLE')
  const binding=Object.freeze({python:verifiedRuntime.pythonPath,privateRoot})
  async function confirm(signal){
    if(!(signal instanceof AbortSignal)||signal.aborted)fail('EXTERNAL_GRANT_REQUIRED')
    const bound=AbortSignal.any([signal,AbortSignal.timeout(15000)])
    try{
      const current=await boundedCheck(bound,resolveVerified)
      if(runtimeStamp(current)!==stamp)fail('LOCAL_CONNECTOR_UNAVAILABLE')
      if(await boundedCheck(bound,confirmProfile)!==true)fail('LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED')
      if(bound.aborted)fail('EXTERNAL_GRANT_REQUIRED')
      return true
    }catch(e){
      if(e?.code==='WINDOWS_PROFILE_STORAGE_UNAVAILABLE')fail('LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED')
      if(e instanceof Fault)throw e
      fail('LOCAL_CONNECTOR_UNAVAILABLE')
    }
  }
  const offer=async config=>{
    if(process.platform!=='win32')fail('LOCAL_CONNECTOR_PLATFORM_UNVERIFIED')
    await confirm(config?.grant?.signal)
    return offerWindowsExternalMcpConnection(config,binding)
  }
  boundOffers.add(offer)
  return Object.freeze({confirm,offer})
}

export async function offerWindowsExternalMcpConnection(config,{python,privateRoot,ttlMs=60000}={}){
  if(process.platform!=='win32')fail('LOCAL_CONNECTOR_PLATFORM_UNVERIFIED')
  if(!validRoot(python)||path.basename(python).toLowerCase()!=='python.exe'||!validRoot(privateRoot)||
     !Number.isSafeInteger(ttlMs)||ttlMs<100||ttlMs>60000)fail('LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED')
  const g=config?.grant,signal=g?.signal
  if(!g||typeof g!=='object'||!(signal instanceof AbortSignal)||signal.aborted||!Number.isSafeInteger(g.expiresAt)||
     g.expiresAt<=Date.now()||offered.has(g)||typeof config.validateGrant!=='function')fail('EXTERNAL_GRANT_REQUIRED')
  const bound=AbortSignal.any([signal,AbortSignal.timeout(5000)])
  const admit=await new Promise(resolve=>{
    const finish=x=>{bound.removeEventListener('abort',stop);resolve(x)}
    const stop=()=>finish(false)
    bound.addEventListener('abort',stop,{once:true})
    if(bound.aborted){stop();return}
    Promise.resolve().then(()=>config.validateGrant({peer:config.peer,agent:config.agent,grantId:g.grantId,
      principal:g.principal,scope:g.scope,docVersions:g.docVersions,vaultId:g.vaultId,snapshotId:g.snapshotId,
      rights:g.rights,expiresAt:g.expiresAt,toolName:'initialize',phase:'before',signal:bound})).then(finish,stop)
  })
  if(admit!==true||bound.aborted||offered.has(g))fail('EXTERNAL_GRANT_REQUIRED')
  offered.add(g)
  const claimBy=Math.min(g.expiresAt,Date.now()+ttlMs)
  if(claimBy<=Date.now())throw expire()
  // Only the approved bundled interpreter, one pinned script and isolated
  // interpreter flags. No process input from client/Agent becomes a command.
  const env=Object.fromEntries(['SystemRoot','WINDIR'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
  const helper=spawn(python,['-I','-S','-B','-u',shim,'--host-offer'],{
    cwd:path.dirname(shim),env,stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false})
  let descriptor=null,transport=null,closing=null,finished=false,accepted=false,pending='',deadline,helperDone=false
  let ready,unready,receipt
  const listening=new Promise((res,rej)=>{ready=res;unready=rej})
  const exited=new Promise(res=>{receipt=res})
  const stopped=new Promise(resolve=>{
    helper.once('close',()=>{helperDone=true;resolve()})
    helper.once('error',()=>{unready(new Fault('LOCAL_CONNECTOR_FAILED'))})
  })
  function close(){
    if(closing)return closing
    closing=(async()=>{
      clearTimeout(deadline);signal.removeEventListener('abort',abort)
      // Losing/revoking the invitation closes the existing dispatcher and its
      // approved child. A file is NEVER deleted by path; the private native
      // handle was created delete-on-close and the OS disposes it.
      unready(new Fault('LOCAL_CONNECTOR_FAILED'))
      config=null
      if(!helperDone){helper.stdin.destroy();helper.kill()}
      const down=await Promise.race([stopped.then(()=>true),
        new Promise(res=>{const t=setTimeout(()=>res(false),4000);t.unref()})])
      const cleaned=await Promise.allSettled([transport?.close()])
      const cleanupOk=down&&cleaned[0].status==='fulfilled'&&(!descriptor?false:await missing(descriptor))
      if(!finished){finished=true;receipt({accepted,cleanupOk})}
    })()
    return closing
  }
  function abort(){void close()}
  void stopped.then(close)
  helper.stdin.on('error',()=>{void close()})
  helper.stdout.on('error',()=>{void close()})
  helper.stderr.on('error',()=>{void close()})
  helper.stderr.setEncoding('utf8')
  helper.stderr.on('data',chunk=>{
    if(closing)return
    pending+=chunk
    if(Buffer.byteLength(pending)>8192){void close();return}
    let cut
    while(!closing&&(cut=pending.indexOf('\n'))>=0){
      const line=pending.slice(0,cut);pending=pending.slice(cut+1)
      try{
        const e=JSON.parse(line)
        if(!e||typeof e!=='object'||signal.aborted||Date.now()>=claimBy)throw expire()
        if(!descriptor&&e.stage==='offered'&&Object.keys(e).length===2&&typeof e.descriptorPath==='string'&&
           path.dirname(e.descriptorPath)===privateRoot&&name.test(path.basename(e.descriptorPath))){
          descriptor=e.descriptorPath;ready();continue
        }
        if(!descriptor||e.stage!=='claimed'||Object.keys(e).length!==1||accepted||!config)fail('LOCAL_CONNECTOR_FAILED')
        // The native helper verified current logon, peer endpoint, physical
        // descriptor and receipt, and closed its handle. The existing PAIR
        // dispatcher validates the real authority anew on every operation.
        accepted=true;clearTimeout(deadline)
        transport=spawnScopedExternalMcp(config);config=null
        transport.stdin.on('error',()=>{void close()})
        transport.stdout.on('error',()=>{void close()})
        helper.stdout.pipe(transport.stdin)
        transport.stdout.pipe(helper.stdin,{end:false})
        void transport.exited.then(()=>{const t=setTimeout(()=>{void close()},750);t.unref()})
      }catch{void close()}
    }
  })
  signal.addEventListener('abort',abort,{once:true})
  deadline=setTimeout(()=>{void close()},Math.max(0,claimBy-Date.now()));deadline.unref()
  if(signal.aborted)abort()
  else helper.stdin.write(JSON.stringify({root:privateRoot,expiresAt:claimBy})+'\n')
  try{
    await listening
    return Object.freeze({descriptorPath:descriptor,commandConfig:Object.freeze({command:python,
      args:Object.freeze([shim,descriptor])}),claimBy,close,exited})
  }catch(e){await close();throw e}
}
