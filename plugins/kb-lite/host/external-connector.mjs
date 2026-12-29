// Optional local POSIX adapter for a normal stdio MCP client which owns its
// child process. A trusted PAIR Host must issue the existing explicit scoped
// grant before offering this one-use, short-lived transport invitation.
import { createServer } from 'node:net'
import { mkdtemp,realpath,lstat,chmod,writeFile,unlink,rmdir } from 'node:fs/promises'
import { join,isAbsolute } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes,timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Fault } from './bridge.mjs'
import { spawnScopedExternalMcp } from './external-mcp.mjs'

const connector=fileURLToPath(new URL('../scripts/lite-mcp-connect.mjs',import.meta.url))
const reject=code=>{throw new Fault(code)}
const descriptorName='pair-kb-mcp.json',socketName='mcp.sock',offeredGrants=new WeakSet()
const mode=x=>Number(x.mode&0o777n)
const pin=x=>[String(x.dev),String(x.ino)]
const same=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1]
const privateDir=async path=>{
  const s=await lstat(path,{bigint:true})
  if(await realpath(path)!==path||!s.isDirectory()||s.isSymbolicLink()||Number(s.uid)!==process.getuid()||mode(s)!==0o700||s.ino<=0n)reject('LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED')
  return pin(s)
}
const removeFile=async path=>{try{await unlink(path)}catch(e){if(e?.code!=='ENOENT')throw e}}
export async function offerExternalMcpConnection(config,options={}){
  const {tempRoot=tmpdir(),ttlMs=60000}=options
  // Windows named-pipe peer/ACL behavior is a separate native qualification.
  if(!['linux','darwin'].includes(process.platform)||typeof process.getuid!=='function')reject('LOCAL_CONNECTOR_PLATFORM_UNVERIFIED')
  const actualGrant=config?.grant,gs=actualGrant?.signal,expiresAt=actualGrant?.expiresAt
  if(!actualGrant||typeof actualGrant!=='object'||offeredGrants.has(actualGrant)||!(gs instanceof AbortSignal)||gs.aborted||!Number.isSafeInteger(expiresAt)||expiresAt<=Date.now()||typeof config?.validateGrant!=='function'||!isAbsolute(tempRoot)||!Number.isSafeInteger(ttlMs)||ttlMs<100||ttlMs>60000)reject('EXTERNAL_GRANT_REQUIRED')
  // Require the actual native authority even for offering a private receipt.
  // No scope is manufactured by this connector; no data is read here.
  const admission=AbortSignal.any([gs,AbortSignal.timeout(5000)])
  const authorized=await new Promise((resolve,rejectPromise)=>{
    const stop=()=>{admission.removeEventListener('abort',stop);rejectPromise(new Fault('EXTERNAL_GRANT_REQUIRED'))}
    if(admission.aborted){stop();return}
    admission.addEventListener('abort',stop,{once:true})
    Promise.resolve().then(()=>admission.aborted?false:config.validateGrant({
      peer:config.peer,agent:config.agent,grantId:actualGrant.grantId,principal:actualGrant.principal,scope:actualGrant.scope,
      docVersions:actualGrant.docVersions,vaultId:actualGrant.vaultId,snapshotId:actualGrant.snapshotId,
      rights:actualGrant.rights,expiresAt,toolName:'initialize',phase:'before',signal:admission
    })).then(x=>{admission.removeEventListener('abort',stop);resolve(x)},()=>{admission.removeEventListener('abort',stop);resolve(false)})
  })
  if(authorized!==true||gs.aborted||offeredGrants.has(actualGrant))reject('EXTERNAL_GRANT_REQUIRED')
  offeredGrants.add(actualGrant)
  const claimBy=Math.min(expiresAt,Date.now()+ttlMs)
  let root=await realpath(tempRoot)
  // macOS AF_UNIX has a short pathname limit. If the normal default TMPDIR
  // cannot hold our random socket name, only use the standard OS sticky temp
  // directory. Never fall back after permission/policy errors or override a
  // caller's explicitly supplied path.
  if(process.platform==='darwin'&&!Object.hasOwn(options,'tempRoot')&&Buffer.byteLength(join(root,'pair-kc-mcp-XXXXXX',socketName),'utf8')>97){
    const standard='/private/tmp',st=await lstat(standard,{bigint:true})
    if(await realpath(standard)!==standard||!st.isDirectory()||st.isSymbolicLink()||st.uid!==0n||(st.mode&0o1000n)===0n)reject('LOCAL_CONNECTOR_PATH_TOO_LONG')
    root=standard
  }
  if(Buffer.byteLength(join(root,'pair-kc-mcp-XXXXXX',socketName),'utf8')>97)reject('LOCAL_CONNECTOR_PATH_TOO_LONG')
  const dir=await mkdtemp(join(root,'pair-kc-mcp-'))
  let stage='private-directory',identity,server,deadline,transport,socket,closing=null,accepted=false,attempts=0,drainTimer
  const descriptorPath=join(dir,descriptorName),socketPath=join(dir,socketName)
  let token=randomBytes(32).toString('hex')
  let finish
  const exited=new Promise(resolve=>{finish=resolve})
  async function cleanup(){
    if(!identity||!same(identity,await privateDir(dir).catch(()=>null)))return false
    await removeFile(descriptorPath);await removeFile(socketPath)
    await rmdir(dir);return true
  }
  function stopListening(){
    if(!server?.listening)return Promise.resolve()
    return new Promise(resolve=>server.close(()=>resolve()))
  }
  async function close(){
    if(closing)return closing
    // Stop offers immediately. Existing approved native writes retain their
    // true receipts; this transport may be gone, requiring native review.
    closing=(async()=>{
      clearTimeout(deadline);clearTimeout(drainTimer);gs.removeEventListener('abort',onAbort)
      token=null;config=null
      const stopped=stopListening()
      socket?.destroy()
      await Promise.allSettled([stopped,transport?.close()])
      let cleanupOk=true
      try{cleanupOk=await cleanup()}catch{cleanupOk=false}
      finish({cleanupOk,accepted})
    })()
    return closing
  }
  function onAbort(){void close()}
  function attach(s){
    if(closing||accepted||gs.aborted||Date.now()>=claimBy||attempts++>=4){s.destroy();if(!accepted)void close();return}
    socket=s
    let parts=[],bytes=0,settled=false
    const timer=setTimeout(()=>s.destroy(),5000);timer.unref()
    const closed=()=>{clearTimeout(timer);if(socket===s)socket=null;if(accepted)void close()}
    s.once('close',closed);s.on('error',()=>s.destroy())
    const data=async chunk=>{
      if(settled)return
      const at=chunk.indexOf(10)
      if(at<0){bytes+=chunk.length;if(bytes>64){settled=true;s.destroy();return}parts.push(chunk);return}
      const count=bytes+at
      if(count!==64){settled=true;s.destroy();return}
      const entered=Buffer.concat([...parts,chunk.subarray(0,at)],count)
      if(!token||!timingSafeEqual(entered,Buffer.from(token,'ascii'))){settled=true;s.destroy();return}
      settled=true;accepted=true;token=null;clearTimeout(timer);clearTimeout(deadline)
      s.pause();s.off('data',data)
      if(at+1<chunk.length)s.unshift(chunk.subarray(at+1))
      // Consume invitation before handing any protocol data to the child.
      void stopListening()
      try{
        if(closing||gs.aborted||Date.now()>=claimBy||!same(identity,await privateDir(dir)))reject('SCOPE_REVOKED')
        await removeFile(descriptorPath)
        if(closing||gs.aborted)reject('SCOPE_REVOKED')
        transport=spawnScopedExternalMcp(config);config=null
        transport.stdin.on('error',()=>s.destroy());transport.stdout.on('error',()=>s.destroy())
        s.pipe(transport.stdin);transport.stdout.pipe(s)
        void transport.exited.then(()=>{
          // Allow the last real receipt already flushed by the stdio child
          // to drain over the single accepted connection before closing.
          drainTimer=setTimeout(()=>{void close()},2000);drainTimer.unref()
        })
      }catch{void close()}
    }
    s.on('data',data)
  }
  try{
    await chmod(dir,0o700);identity=await privateDir(dir)
    if(Buffer.byteLength(socketPath,'utf8')>97)reject('LOCAL_CONNECTOR_PATH_TOO_LONG')
    stage='local-listen'
    server=createServer({allowHalfOpen:false},attach);server.maxConnections=1
    await new Promise((resolve,fail)=>{server.once('error',fail);server.listen(socketPath,()=>{server.off('error',fail);resolve()})})
    server.on('error',()=>{void close()})
    stage='socket-permissions'
    await chmod(socketPath,0o600)
    const s=await lstat(socketPath,{bigint:true})
    if(!s.isSocket()||Number(s.uid)!==process.getuid()||mode(s)!==0o600)reject('LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED')
    // Credential never appears in argv, stdout, environment or HTTP. This
    // owner-readable receipt is deliberately short-lived and single-use.
    stage='descriptor'
    await writeFile(descriptorPath,JSON.stringify({version:1,socket:socketName,token,expiresAt:claimBy})+'\n',{flag:'wx',mode:0o600})
    await chmod(descriptorPath,0o600)
    const d=await lstat(descriptorPath,{bigint:true})
    if(!d.isFile()||d.isSymbolicLink()||d.nlink!==1n||Number(d.uid)!==process.getuid()||mode(d)!==0o600)reject('LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED')
    gs.addEventListener('abort',onAbort,{once:true})
    deadline=setTimeout(()=>{void close()},Math.max(0,claimBy-Date.now()));deadline.unref()
    if(gs.aborted||Date.now()>=claimBy){await close();reject('EXTERNAL_GRANT_EXPIRED')}
    return Object.freeze({descriptorPath,commandConfig:Object.freeze({command:process.execPath,args:Object.freeze([connector,descriptorPath])}),claimBy,close,exited})
  }catch(e){
    await close()
    if(e instanceof Fault)throw e
    const error=new Fault('LOCAL_CONNECTOR_FAILED');error.stage=stage;error.systemCode=typeof e?.code==='string'&&/^[A-Z0-9_]{1,32}$/.test(e.code)?e.code:'UNAVAILABLE';throw error
  }
}
