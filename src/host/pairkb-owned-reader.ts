import {execFile,spawn,type ChildProcess} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {chmod,lstat,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {connect} from 'node:http2';
import {createServer} from 'node:net';
import {isAbsolute,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {preparePairKBLayoutSnapshotRoot,pairKBLayoutSnapshotWriter} from './pairkb-azure-snapshot.ts';
import {verifyPairKBReaderBundle} from './pairkb-reader-bundle.ts';

const exec=promisify(execFile);
const loopback='127.0.0.1', hostname='pairkb-reader.local';
const systemEnv={PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'};
const unavailable=()=>Error('PAIRKB_OWNED_READER_UNAVAILABLE');
const config=`[req]
prompt=no
distinguished_name=dn
x509_extensions=server
[dn]
CN=${hostname}
[server]
subjectAltName=DNS:${hostname}
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign
extendedKeyUsage=serverAuth
`;

async function choosePort(signal:AbortSignal) {
  signal.throwIfAborted();
  const probe=createServer();
  try{
    await new Promise<void>((resolve,reject)=>{
      probe.once('error',reject);
      probe.listen(0,loopback,()=>resolve());
    });
    const addr=probe.address();
    if(!addr||typeof addr==='string')throw unavailable();
    return addr.port;
  }finally{if(probe.listening)await new Promise<void>(resolve=>probe.close(()=>resolve()));}
}

function health(port:number,ca:Buffer,signal:AbortSignal) {
  signal.throwIfAborted();
  const session=connect('https://'+loopback+':'+port,{
    ca,servername:hostname, rejectUnauthorized:true,minVersion:'TLSv1.2',
  });
  return new Promise<boolean>(resolve=>{
    let done=false, size=0, ok=false, rpcStatus:string|string[]|undefined;
    const parts:Buffer[]=[];
    const finish=(served=false)=>{
      if(done)return;
      done=true;
      clearTimeout(timeout);
      signal.removeEventListener('abort',abort);
      session.destroy();
      resolve(served);
    };
    const abort=()=>finish();
    const timeout=setTimeout(abort,850);
    signal.addEventListener('abort',abort,{once:true});
    session.on('error',abort);
    const call=session.request({
      ':method':'POST',':path':'/grpc.health.v1.Health/Check',
      'content-type':'application/grpc','te':'trailers',
    });
    call.on('error',abort);
    call.on('response',headers=>{
      ok=headers[':status']===200&&headers['content-type']==='application/grpc';
      rpcStatus=headers['grpc-status'];
    });
    call.on('trailers',headers=>{rpcStatus=headers['grpc-status'];});
    call.on('data',(piece:Buffer)=>{
      size+=piece.length;
      if(size>16)return finish();
      parts.push(piece);
    });
    call.on('end',()=>finish(ok&&rpcStatus==='0'&&
      Buffer.concat(parts,size).equals(Buffer.from([0,0,0,0,2,8,1]))));
    call.end(Buffer.alloc(5)); // gRPC envelope for the empty HealthCheckRequest.
  });
}
function exited(child:ChildProcess) {return child.exitCode!==null||child.signalCode!==null;}
async function stop(child:ChildProcess|undefined) {
  if(!child?.pid||exited(child))return;
  await new Promise<void>((resolve,reject)=>{
    const finish=()=>{clearTimeout(stopAlarm);clearTimeout(ending);child.removeListener('exit',finish);resolve();};
    const stopAlarm=setTimeout(()=>{child.kill('SIGKILL');},3000);
    const ending=setTimeout(()=>{child.removeListener('exit',finish);reject(unavailable());},5000);
    child.once('exit',finish);
    child.kill('SIGTERM');
  });
}

/** Owns one exact sealed worker; callers may deliberately start it in the background.
 * A read or write connection must use the returned pin + token together, never an
 * opportunistic plaintext fallback or any listener found on the same port. */
export async function launchPairKBOwnedReader(bundle:string,pin:string,privateState:string,caller:AbortSignal,layoutLibrary?:string,hasPinnedLayout=false) {
  const startup=AbortSignal.any([caller,AbortSignal.timeout(110_000)]);
  let tmp:string|undefined,child:ChildProcess|undefined,failed=false;
  let closeJob:Promise<void>|undefined;
  const close=()=>closeJob??=(async()=>{
    caller.removeEventListener('abort',abortOwned);
    await stop(child);
    if(tmp)await rm(tmp,{recursive:true,force:true});
  })();
  const abortOwned=()=>{void close().catch(()=>{});};
  try{
    if(!isAbsolute(privateState)||await realpath(privateState)!==privateState)throw unavailable();
    const state=await lstat(privateState);
    if(!state.isDirectory()||state.uid!==process.getuid?.()||(state.mode&0o077)!==0)throw unavailable();
    if(layoutLibrary&&!hasPinnedLayout)throw unavailable();
    const resolved=await verifyPairKBReaderBundle(bundle,pin,startup,hasPinnedLayout);
    const snapshotRoot=layoutLibrary?await preparePairKBLayoutSnapshotRoot(privateState,layoutLibrary):undefined;
    startup.throwIfAborted();
    tmp=await mkdtemp(join(privateState,'pairkb-reader-'));
    const configuration=join(tmp,'certificate.cnf'),certificate=join(tmp,'certificate.pem'),key=join(tmp,'key.pem');
    await writeFile(configuration,config,{mode:0o600,flag:'wx'});
    await exec('/usr/bin/openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','30',
      '-config',configuration,'-keyout',key,'-out',certificate],
      {env:systemEnv,cwd:tmp,signal:startup,timeout:5000,maxBuffer:8192});
    await Promise.all([chmod(certificate,0o600),chmod(key,0o600)]);
    const ca=await readFile(certificate);
    const port=await choosePort(startup),token=randomBytes(32).toString('hex');
    startup.throwIfAborted();
    const policy=join(tmp,'network.sb');
    const root=JSON.stringify(tmp),assets=JSON.stringify(bundle),socket=JSON.stringify('localhost:'+port);
    // The worker may read only its own offline snapshots, never write to
    // persistent Profile storage or contact the cloud.
    const snapshotRead=snapshotRoot?' (subpath '+JSON.stringify(snapshotRoot)+')':'';
    await writeFile(policy,'(version 1)\n(allow default)\n(deny network*)\n'+
      '(allow network-bind (local ip '+socket+'))\n(allow network-inbound (local ip '+socket+'))\n'+
      '(deny file-read-data (subpath "/Users") (subpath "/System/Volumes/Data/Users"))\n'+
      '(allow file-read-data (subpath '+root+') (subpath '+assets+')'+snapshotRead+')\n'+
      '(deny file-write*)\n(allow file-write* (subpath '+root+') (literal "/dev/null"))\n',{mode:0o600,flag:'wx'});
    startup.throwIfAborted();
    child=spawn('/usr/bin/sandbox-exec',['-f',policy,resolved.python,'-I','-B',resolved.launcher,resolved.source],{
      cwd:tmp,stdio:'ignore', env:{...systemEnv,HOME:tmp,TMPDIR:tmp,
        GRPC_TLS_ENABLED:'true',GRPC_TLS_CERT:certificate,GRPC_TLS_KEY:key,
        GRPC_AUTH_TOKEN:token,DOCREADER_GRPC_PORT:String(port),HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',
        HF_HUB_DISABLE_TELEMETRY:'1',DO_NOT_TRACK:'1',OTEL_SDK_DISABLED:'true',
        ...(snapshotRoot&&layoutLibrary&&{PAIRKB_AZURE_LAYOUT_ROOT:snapshotRoot,PAIRKB_AZURE_LAYOUT_KB_ID:layoutLibrary})},
    });
    child.on('error',()=>{failed=true;});
    const launched=child;
    caller.addEventListener('abort',abortOwned,{once:true});
    if(caller.aborted)throw caller.reason;
    const ready=(async()=>{
      try{
        for(;;){
          startup.throwIfAborted();
          if(failed||exited(launched))throw unavailable();
          if(await health(port,ca,startup)){
            startup.throwIfAborted();
            if(failed||exited(launched))throw unavailable();
            return;
          }
          await delay(180,undefined,{signal:startup});
        }
      }catch(error){
        await close().catch(()=>{});
        if(caller.aborted)throw caller.reason;
        throw unavailable();
      }
    })();
    // A consumer can wire the pinned port while this promise is still pending.
    void ready.catch(()=>{});
    return {address:loopback+':'+port,hostname,certificate,token,ready,close,
      current:()=>!caller.aborted&&!closeJob&&!failed&&!exited(launched),
      ...(snapshotRoot&&layoutLibrary&&{layoutSnapshot:pairKBLayoutSnapshotWriter(snapshotRoot,layoutLibrary),layoutKnowledgeBaseId:layoutLibrary})};
  }catch(error){
    await close().catch(()=>{});
    if(caller.aborted)throw caller.reason;
    if(error instanceof Error&&error.message==='PAIRKB_READER_BUNDLE_INVALID')throw error;
    throw unavailable();
  }
}

export async function startPairKBOwnedReader(bundle:string,pin:string,privateState:string,caller:AbortSignal) {
  const owner=await launchPairKBOwnedReader(bundle,pin,privateState,caller);
  await owner.ready;
  return owner;
}
