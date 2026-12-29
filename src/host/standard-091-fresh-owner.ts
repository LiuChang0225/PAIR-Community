import {execFile,spawn,type ChildProcess} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {constants} from 'node:fs';
import {copyFile,lstat,mkdir,mkdtemp,open,readFile,readdir,realpath,rmdir,unlink,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {isAbsolute,join,relative,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {z} from 'zod';
import {acquireOwnerLease,acquirePackagedOwnerLease} from './owner-lease.mjs';
import {launchPairKBOwnedReader} from './pairkb-owned-reader.ts';
import {assertStandard091ProductionAdmission,inspectStandard091ResourceBytes,
  type AdmittedStandard091Production,type ReviewedStandard091ResourceBytes} from './standard-091-production.ts';
import {exchangeWithStandardChild} from './standard-091-owned-http.ts';

const source='3b254e031f04407d9b95c29c4defaffb3beac28e';
const invalid=()=>Error('KNOWLEDGE_STANDARD_091_FIRST_RUN_INVALID');
const exec=promisify(execFile);
const base={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',DO_NOT_TRACK:'1',OTEL_SDK_DISABLED:'true'};
const env=(root:string)=>({...base,HOME:root,TMPDIR:root});
const http=(port:number)=>'http://127.0.0.1:'+port;
const put=(p:string,bytes:string|Buffer)=>writeFile(p,bytes,{mode:0o600,flag:'wx',flush:true});
const secret=()=>randomBytes(32).toString('hex');
const emptyList=z.object({success:z.literal(true),data:z.tuple([])});
const standardInfo=z.object({code:z.literal(0),data:z.object({
  version:z.literal('0.9.1'),edition:z.literal('standard'),commit_id:z.literal(source),
  go_version:z.literal('go1.26.0'),keyword_index_engine:z.literal('sqlite'),
  graph_database_engine:z.literal('Neo4j'),db_migration_failed:z.literal(false),
  db_version:z.literal('53').optional(),docreader_version:z.string().min(1),
})});
const localOwner=z.object({token:z.string().regex(/^[\w-]+\.[\w-]+\.[\w-]+$/u),
  active_tenant:z.object({id:z.number().int().positive()})});
const beneath=(p:string,root:string)=>{
  const sub=relative(root,p);
  return sub===''||sub!=='..'&&!sub.startsWith('..'+sep)&&!isAbsolute(sub);
};

/** Caller selected and created the directory. Do not mkdir missing roots. */
async function emptyRoot(root:string) {
  if(!isAbsolute(root)||/[\r\n\0]/u.test(root)||await realpath(root)!==root)throw invalid();
  const stat=await lstat(root);
  if(!stat.isDirectory()||stat.uid!==process.getuid?.()||(stat.mode&0o7077)!==0||(await readdir(root)).length!==0)
    throw invalid();
  return stat;
}
const mkdirPrivate=(p:string)=>mkdir(p,{mode:0o700});

const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
const hex=z.string().regex(/^[a-f0-9]{64}$/u);
const decimal=z.string().regex(/^[0-9]+$/u);
const installationIdentity=z.object({owner:hex,jwt:hex,encryption:hex,bolt:hex}).strict();
const ownedStoreRecord=z.object({
  kind:z.literal('pairkb-standard-091-empty-store-v1'),source:z.literal(source),schema:z.literal(53),
  storeId:hex,identitySha256:hex,rootDev:decimal,rootIno:decimal,dbDev:decimal,dbIno:decimal,
}).strict();
const ownedMarker='owned-store.v1.json',cleanMarker='owned-clean.v1.json';
const reopenedState=()=>Error('KNOWLEDGE_STANDARD_091_OWNED_STORE_REOPEN_INVALID');

async function ownedPath(path:string, directory:boolean, privateFile=false){
  if(!isAbsolute(path)||/[\r\n\0]/u.test(path)||await realpath(path)!==path)throw reopenedState();
  const st=await lstat(path,{bigint:true});
  if(st.uid!==BigInt(process.getuid?.()??-1)||!(directory?st.isDirectory():st.isFile())||
     (!directory&&st.nlink!==1n)||(st.mode&(privateFile?0o7077n:0o7022n))!==0n)throw reopenedState();
  return st;
}
const sameInode=(a:{dev:bigint;ino:bigint},b:{dev:bigint;ino:bigint})=>a.dev===b.dev&&a.ino===b.ino;
async function ownedMetadata(path:string){
  const before=await ownedPath(path,false,true);
  if(before.size<1n||before.size>4096n)throw reopenedState();
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const current=await handle.stat({bigint:true});
    if(!sameInode(before,current)||current.size!==before.size||current.mtimeNs!==before.mtimeNs||
       current.ctimeNs!==before.ctimeNs)throw reopenedState();
    const body=Buffer.alloc(Number(before.size)+1);
    const {bytesRead}=await handle.read(body,0,body.length,0);
    const after=await ownedPath(path,false,true);
    if(bytesRead!==Number(before.size)||!sameInode(before,after)||after.size!==before.size||
       after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs)throw reopenedState();
    return {body:body.subarray(0,bytesRead),info:before};
  }finally{await handle.close();}
}

async function reopenRecord(root:string,storeId:string){
  try{
    const rootInfo=await ownedPath(root,true,true);
    const raw=await ownedMetadata(join(root,ownedMarker));
    const record=ownedStoreRecord.parse(JSON.parse(raw.body.toString('utf8')));
    if(!hex.safeParse(storeId).success||record.storeId!==storeId||record.rootDev!==String(rootInfo.dev)||
       record.rootIno!==String(rootInfo.ino))throw reopenedState();
    const stopped=await ownedMetadata(join(root,cleanMarker));
    if(stopped.body.toString('utf8')!==record.storeId+'\n')throw reopenedState();
    await ownedPath(join(root,'standard'),true,true);
    await ownedPath(join(root,'standard/config'),true,true);
    await ownedPath(join(root,'graph'),true,true);
    const db=await ownedPath(join(root,'standard/pair.sqlite'),false);
    if(record.dbDev!==String(db.dev)||record.dbIno!==String(db.ino)||db.size===0n)throw reopenedState();
    const {body}=await ownedMetadata(join(root,'identity.json'));
    if(record.identitySha256!==digest(body))throw reopenedState();
    const identity=installationIdentity.parse(JSON.parse(body.toString('utf8')));
    const initialized=await ownedMetadata(join(root,'graph/initialized'));
    if(initialized.body.toString('utf8')!=='1')throw reopenedState();
    await Promise.all(['data','import','transactions'].map(dir=>ownedPath(join(root,'graph',dir),true)));
    return {rootInfo,record,identity,db,clean:stopped.info,marker:raw.info};
  }catch{throw reopenedState();}
}


async function ports(count:number,signal:AbortSignal){
  const listeners=Array.from({length:count},()=>createServer());
  try{
    await Promise.all(listeners.map(server=>new Promise<void>((done,reject)=>{
      server.once('error',reject).listen(0,'127.0.0.1',done);
    })));
    signal.throwIfAborted();
    return listeners.map(server=>{
      const a=server.address();
      if(!a||typeof a==='string')throw invalid();
      return a.port;
    });
  }finally{
    await Promise.all(listeners.map(server=>new Promise<void>(done=>server.close(()=>done()))));
  }
}

class OwnedChild {
  readonly process:ChildProcess;
  readonly exit:Promise<number|null>;
  #failed=false;
  forcedStop=false;
  #closing:Promise<void>|undefined;
  constructor(command:string,args:string[],dir:string,environment:NodeJS.ProcessEnv) {
    this.process=spawn(command,args,{cwd:dir,env:environment,stdio:'ignore',detached:true});
    this.exit=new Promise((done,fail)=>{
      this.process.once('exit',done);
      this.process.once('error',error=>{this.#failed=true;fail(error);});
    });
    void this.exit.catch(()=>{});
  }
  current(){return !this.#failed&&!!this.process.pid&&this.process.exitCode===null&&this.process.signalCode===null;}
  async #group(){
    const pid=this.process.pid;
    if(!pid)return [];
    const {stdout}=await exec('/bin/ps',['-A','-o','pid=,pgid='],{env:base,timeout:2000,maxBuffer:1024*1024});
    return stdout.trim().split('\n').map(l=>l.trim().split(/\s+/u).map(Number))
      .filter(([,pgid])=>pgid===pid).map(([member])=>member!);
  }
  async listeners(expected:number[],signal:AbortSignal){
    if(!this.current())return false;
    const members=await this.#group();
    if(!members.length)return false;
    const {stdout}=await exec('/usr/sbin/lsof',['-nP','-a','-p',members.join(','),'-iTCP','-sTCP:LISTEN','-Fn'],
      {env:base,signal,timeout:2000,maxBuffer:16_384});
    const actual=stdout.split('\n').filter(l=>l.startsWith('n')).sort();
    const want=expected.map(p=>'n127.0.0.1:'+p).sort();
    return this.current()&&actual.length===want.length&&actual.every((a,i)=>a===want[i]);
  }
  close(){
    return this.#closing??=(async()=>{
      const pid=this.process.pid;
      if(!pid||!(await this.#group()).length)return;
      const wait=async(ms:number)=>{
        const end=Date.now()+ms;
        do{
          if(!(await this.#group()).length)return true;
          await delay(125);
        }while(Date.now()<end);
        return false;
      };
      const stop=(signal:NodeJS.Signals)=>{
        // The original detached leader must still be live; a port or a bare
        // number must never identify an unrelated successor group.
        if(!this.current())throw Error('KNOWLEDGE_STANDARD_091_OWNER_STOP_UNVERIFIED');
        try{process.kill(-pid,signal);}catch(e){if((e as NodeJS.ErrnoException).code!=='ESRCH')throw e;}
      };
      if(!this.current()){if(await wait(5000))return;throw Error('KNOWLEDGE_STANDARD_091_OWNER_STOP_UNVERIFIED');}
      stop('SIGTERM');
      if(await wait(30_000))return;
      this.forcedStop=true;
      stop('SIGKILL');
      if(!await wait(5000))throw Error('KNOWLEDGE_STANDARD_091_OWNER_STOP_UNVERIFIED');
    })();
  }
}

async function networkPolicy(dir:string,policyDir:string,assets:string,listen:number[],dial:number[]=[]){
  const rows=(kind:string,scope:string,values:number[])=>values.length
    ? '(allow network-'+kind+' '+values.map(p=>'('+scope+' ip "localhost:'+p+'")').join(' ')+')\n':'';
  const path=join(policyDir,'network.sb');
  const q=JSON.stringify(dir);
  await put(path,'(version 1)\n(allow default)\n(deny network*)\n'+
    rows('bind','local',listen)+rows('inbound','local',listen)+rows('outbound','remote',dial)+
    '(deny file-read-data (subpath "/Users") (subpath "/System/Volumes/Data/Users"))\n'+
    '(allow file-read-data (subpath '+q+') (subpath '+JSON.stringify(assets)+'))\n'+
    '(deny file-write*)\n(allow file-write* (subpath '+q+') (literal "/dev/null"))\n');
  return ['-f',path];
}
async function untilReady(child:OwnedChild,caller:AbortSignal,windowMs:number,probe:(s:AbortSignal)=>Promise<boolean>){
  const signal=AbortSignal.any([caller,AbortSignal.timeout(windowMs)]);
  while(child.current()){
    signal.throwIfAborted();
    try{if(await probe(signal)&&child.current()){signal.throwIfAborted();return;}}catch{signal.throwIfAborted();}
    await delay(150,undefined,{signal});
  }
  throw Error('KNOWLEDGE_STANDARD_091_FIRST_RUN_NOT_READY');
}

type FreshStore=Readonly<{
  mode:'initialize-new-store';
  emptyDirectory:string;
  lifetime:AbortSignal;
}>;
type Request=FreshStore & Readonly<{resourcesRoot:string;reviewedBytes:ReviewedStandard091ResourceBytes}>;
type CheckedResources=Awaited<ReturnType<typeof inspectStandard091ResourceBytes>>;
const freshRuns=new WeakSet<object>();
const recentlyCreatedEmpty=new WeakMap<object,Readonly<{directory:string;storeId:string;resourcesRoot:string;reviewedBytes:ReviewedStandard091ResourceBytes}>>();
type ResumeStore=Readonly<{mode:'resume-owned-empty-store';ownedDirectory:string;expectedStoreId:string;lifetime:AbortSignal}>;

/**
 * Explicit one-time boot of the exact Standard engine in caller-created empty
 * storage. A checked resource snapshot is not an outer review or Web grant.
 * No existing store, model configuration, library, or external credential is
 * accepted. This byte-only entry does not activate PAIR or a release.
 */
async function reviewedInner(resourcesRoot:string,reviewedBytes:ReviewedStandard091ResourceBytes,lifetime:AbortSignal){
  const inputs=await inspectStandard091ResourceBytes(resourcesRoot,reviewedBytes,lifetime);
  await exec('/usr/bin/codesign',['--verify','--strict',inputs.server],
    {env:base,signal:lifetime,timeout:30_000,maxBuffer:8192});
  return inputs;
}

export async function bootFreshStandard091(request:Request){
  if(request.mode!=='initialize-new-store')throw invalid();
  const {resourcesRoot,lifetime,emptyDirectory:directory}=request;
  const reviewedBytes=Object.freeze({...request.reviewedBytes});
  const run=await bootOwnedStore(request,resourcesRoot,()=>reviewedInner(resourcesRoot,reviewedBytes,lifetime));
  recentlyCreatedEmpty.set(run,Object.freeze({directory,storeId:run.storeId,resourcesRoot,reviewedBytes}));
  return run;
}

/** Byte-only QA handoff is bound to the same freshly created and cleanly
 * closed store in this process. A copied handle or supplied path cannot enter. */
export async function reopenRecentlyCreatedEmptyStandard091(run:Awaited<ReturnType<typeof bootFreshStandard091>>,
    lifetime:AbortSignal){
  const owned=recentlyCreatedEmpty.get(run);
  if(!owned||run.current())throw reopenedState();
  recentlyCreatedEmpty.delete(run);
  lifetime.throwIfAborted();
  await run.close();
  return await bootOwnedStore({mode:'resume-owned-empty-store',ownedDirectory:owned.directory,
    expectedStoreId:owned.storeId,lifetime},owned.resourcesRoot,
  ()=>reviewedInner(owned.resourcesRoot,owned.reviewedBytes,lifetime));
}

async function packagedLease(path:string){
  const lease=await acquirePackagedOwnerLease(path);
  if(!lease)throw Error('KNOWLEDGE_STANDARD_091_PACKAGED_LEASE_REQUIRED');
  return lease;
}

/** Same trusted app admission for owned standalone first-run and exact clean restart. */
export async function bootReviewedFreshStandard091(admitted:AdmittedStandard091Production,request:FreshStore){
  assertStandard091ProductionAdmission(admitted);
  if(request.mode!=='initialize-new-store')throw invalid();
  return await bootOwnedStore(request,join(admitted.app,'Contents','Resources','PAIRNEW'),async()=>admitted,packagedLease);
}
export async function bootReviewedResumeStandard091(admitted:AdmittedStandard091Production,request:ResumeStore){
  assertStandard091ProductionAdmission(admitted);
  if(request.mode!=='resume-owned-empty-store')throw reopenedState();
  return await bootOwnedStore(request,join(admitted.app,'Contents','Resources','PAIRNEW'),async()=>admitted,packagedLease);
}

async function bootOwnedStore(request:FreshStore|ResumeStore,resourcesRoot:string,getInputs:()=>Promise<CheckedResources>,
    acquire:typeof acquireOwnerLease=acquireOwnerLease){
  const {lifetime}=request;
  const resume=request.mode==='resume-owned-empty-store'?request:undefined;
  const root=request.mode==='initialize-new-store'?request.emptyDirectory:request.ownedDirectory;
  if(beneath(root,resourcesRoot)||beneath(resourcesRoot,root))throw invalid();
  lifetime.throwIfAborted();
  const prior=resume?await reopenRecord(root,resume.expectedStoreId):undefined;
  const original=prior?.rootInfo??await emptyRoot(root);
  if(process.platform!=='darwin'||process.arch!=='arm64')throw invalid();
  const inputs=await getInputs();
  const again=prior?await ownedPath(root,true,true):await emptyRoot(root);
  if(String(original.dev)!==String(again.dev)||String(original.ino)!==String(again.ino))throw invalid();
  const lease=await acquire(join(root,'runtime.lock'));
  const retired=new AbortController();
  const live=AbortSignal.any([lifetime,retired.signal]);
  let reader:Awaited<ReturnType<typeof launchPairKBOwnedReader>>|undefined;
  let graph:OwnedChild|undefined,engine:OwnedChild|undefined,closing:Promise<void>|undefined;
  let started=false,cleanStoreId:string|undefined;
  const cleanupDirs:{path:string;dev:bigint;ino:bigint}[]=[];
  const privateRunDirectory=async(root:string)=>{
    const path=await mkdtemp(join(root,'.pair-session-'));
    const info=await ownedPath(path,true,true);
    cleanupDirs.push({path,dev:info.dev,ino:info.ino});
    return path;
  };
  const current=()=>started&&!live.aborted&&engine?.current()===true&&graph?.current()===true&&reader?.current()===true;
  const close=()=>closing??=(async()=>{
    const hadLiveStorage=engine?.current()===true&&graph?.current()===true;
    retired.abort();
    lifetime.removeEventListener('abort',onAbort);
    const matters:unknown[]=[];
    try{await engine?.close();}catch(err){matters.push(err);}
    const results=await Promise.allSettled([reader?.close(),graph?.close()]);
    for(const result of results)if(result.status==='rejected')matters.push(result.reason);
    if(matters.length)throw new AggregateError(matters,'KNOWLEDGE_STANDARD_091_FIRST_RUN_STOP_FAILED');
    for(const dir of cleanupDirs){
      if(!sameInode(await ownedPath(dir.path,true,true),dir))throw reopenedState();
      // Directories are created solely for this generation. Remove only the
      // named private policy/config entries we wrote, not a profile/data tree.
      for(const name of await readdir(dir.path)){
        if(!['network.sb','neo4j.conf','user-logs.xml','server-logs.xml','apoc.jar'].includes(name))throw reopenedState();
        await ownedPath(join(dir.path,name),false);
        await unlink(join(dir.path,name));
      }
      await rmdir(dir.path);
    }
    await lease.assert();
    if(cleanStoreId&&hadLiveStorage&&!engine?.forcedStop&&!graph?.forcedStop)
      await put(join(root,cleanMarker),cleanStoreId+'\n');
    await lease.release();
  })();
  const onAbort=()=>{void close().catch(()=>{});};
  try{
    await lease.assert();
    const locked=await lstat(root,{bigint:true});
    if(String(locked.dev)!==String(again.dev)||String(locked.ino)!==String(again.ino))throw invalid();
    live.throwIfAborted();
    const app=join(root,'standard'),graphDir=join(root,'graph');
    const nativeConfig=await readFile(join(inputs.assets,'standard-091/config/config.yaml'),'utf8');
    if(!nativeConfig.includes('host: "0.0.0.0"'))throw invalid();
    const config=nativeConfig.replace('host: "0.0.0.0"','host: "127.0.0.1"');
    let identity:z.infer<typeof installationIdentity>,identitySha256:string;
    const storeId=prior?.record.storeId??secret();
    if(prior&&resume){
      const pinned=await reopenRecord(root,resume.expectedStoreId);
      if(!sameInode(pinned.rootInfo,prior.rootInfo)||!sameInode(pinned.clean,prior.clean)||
         !sameInode(pinned.marker,prior.marker)||!sameInode(pinned.db,prior.db)||
         JSON.stringify(pinned.record)!==JSON.stringify(prior.record))throw reopenedState();
      const localConfig=join(app,'config/config.yaml');
      await ownedPath(localConfig,false,true);
      if(await readFile(localConfig,'utf8')!==config)throw reopenedState();
      identity=pinned.identity;identitySha256=pinned.record.identitySha256;
      // The same owner lease holds across consuming the prior clean stop and
      // starting new children. Abnormal/failed starts don't auto-recover.
      await unlink(join(root,cleanMarker));
    }else{
      const names=await readdir(root);
      if(names.length!==1||names[0]!=='runtime.lock')throw invalid();
      await Promise.all([mkdirPrivate(app),mkdirPrivate(graphDir)]);
      await mkdirPrivate(join(app,'config'));
      await put(join(app,'config/config.yaml'),config);
      const sql=join(app,'migrations','sqlite'),donor=join(inputs.assets,'standard-091/migrations/sqlite');
      await mkdirPrivate(join(app,'migrations'));
      await mkdirPrivate(sql);
      for(const entry of await readdir(donor,{withFileTypes:true})){
        live.throwIfAborted();
        if(!entry.isFile()||!entry.name.endsWith('.sql'))throw invalid();
        await put(join(sql,entry.name),await readFile(join(donor,entry.name)));
      }
      identity={owner:secret(),jwt:secret(),encryption:secret(),bolt:secret()};
      const body=Buffer.from(JSON.stringify(identity));
      await put(join(root,'identity.json'),body);
      identitySha256=digest(body);
      await Promise.all([join(graphDir,'import'),join(graphDir,'transactions')].map(mkdirPrivate));
    }
    const appPolicy=await privateRunDirectory(app),graphConfig=await privateRunDirectory(graphDir),
      graphPlugins=await privateRunDirectory(graphDir);

    reader=await launchPairKBOwnedReader(inputs.reader,inputs.readerPin,app,live,undefined,true);
    await reader.ready;
    const [api,bolt,graphHttp,unusedOllama]=await ports(4,live) as [number,number,number,number];
    const readerPort=Number(reader.address.split(':').at(-1));
    if(!Number.isSafeInteger(readerPort)||readerPort<1024||readerPort>65535||
       new Set([api,bolt,graphHttp,unusedOllama,readerPort]).size!==5)throw invalid();

    const neo=join(inputs.assets,'graph/neo4j'), conf=graphConfig,plugins=graphPlugins;
    for(const file of ['user-logs.xml','server-logs.xml'])await copyFile(join(neo,'conf',file),join(conf,file));
    await copyFile(join(inputs.assets,'graph/apoc.jar'),join(plugins,'apoc.jar'));
    const graphConf={
      'server.default_listen_address':'127.0.0.1','server.default_advertised_address':'127.0.0.1',
      'server.bolt.listen_address':'127.0.0.1:'+bolt,'server.bolt.advertised_address':'127.0.0.1:'+bolt,
      'server.http.listen_address':'127.0.0.1:'+graphHttp,'server.http.advertised_address':'127.0.0.1:'+graphHttp,
      'server.https.enabled':'false','dbms.security.auth_enabled':'true','dbms.usage_report.enabled':'false',
      'server.directories.data':join(graphDir,'data'),'server.directories.logs':join(graphDir,'logs'),
      'server.directories.plugins':plugins,'server.directories.run':join(graphDir,'run'),
      'server.directories.import':join(graphDir,'import'),'server.directories.transaction.logs.root':join(graphDir,'transactions'),
      'server.memory.heap.initial_size':'256m','server.memory.heap.max_size':'512m','server.memory.pagecache.size':'128m',
      'dbms.security.procedures.allowlist':'apoc.version,apoc.merge.node,apoc.merge.relationship,apoc.coll.union',
    };
    await put(join(conf,'neo4j.conf'),Object.entries(graphConf).map(([k,v])=>k+'='+v+'\n').join(''));
    const graphEnv={...env(graphDir),NEO4J_HOME:neo,NEO4J_CONF:conf,JAVA_HOME:join(inputs.assets,'graph/java'),
      JAVA_TOOL_OPTIONS:'-Djava.io.tmpdir="'+graphDir+'" -Djna.tmpdir="'+graphDir+'"'};
    const graphPolicy=await networkPolicy(graphDir,graphConfig,inputs.assets,[bolt,graphHttp]);
    live.throwIfAborted();
    if(!resume){
      graph=new OwnedChild('/usr/bin/sandbox-exec',[...graphPolicy,join(neo,'bin/neo4j-admin'),
        'dbms','set-initial-password',identity.bolt],graphDir,graphEnv);
      const initialized=await Promise.race([graph.exit,delay(35_000,null,{signal:live,ref:false})]);
      if(initialized!==0)throw Error('KNOWLEDGE_STANDARD_091_FIRST_RUN_GRAPH_INIT');
      await graph.close();
      await put(join(graphDir,'initialized'),'1');
    }
    live.throwIfAborted();
    const graphServer=graph=new OwnedChild('/usr/bin/sandbox-exec',[...graphPolicy,join(neo,'bin/neo4j'),'console'],graphDir,graphEnv);
    const graphVersion=z.object({errors:z.tuple([]),results:z.tuple([z.object({
      data:z.tuple([z.object({row:z.tuple([z.literal('2025.10.1')])})]),
    })])});
    await untilReady(graphServer,live,42_000,async signal=>{
      if(!await graphServer.listeners([bolt,graphHttp],signal))return false;
      const res=await fetch(http(graphHttp)+'/db/neo4j/tx/commit',{method:'POST',redirect:'error',
        signal:AbortSignal.any([signal,AbortSignal.timeout(2000)]),
        headers:{Authorization:'Basic '+Buffer.from('neo4j:'+identity.bolt).toString('base64'),'Content-Type':'application/json'},
        body:JSON.stringify({statements:[{statement:'RETURN apoc.version() AS version'}]})});
      return res.ok&&graphVersion.safeParse(await res.json()).success;
    });

    const engineEnv={...env(app),DB_DRIVER:'sqlite',DB_PATH:join(app,'pair.sqlite'),RETRIEVE_DRIVER:'sqlite',
      STREAM_MANAGER_TYPE:'memory',ENV_FILE:'/dev/null',SERVER_HOST:'127.0.0.1',SERVER_PORT:String(api),
      GIN_MODE:'release',LOG_LEVEL:'error',AUTO_RECOVER_DIRTY:'false',STORAGE_TYPE:'local',
      LOCAL_STORAGE_BASE_DIR:join(app,'files'),OLLAMA_OPTIONAL:'true',OLLAMA_BASE_URL:http(unusedOllama),
      JWT_SECRET:identity.jwt,SYSTEM_AES_KEY:identity.encryption.slice(0,32),
      JIEBA_DICT_DIR:join(inputs.assets,'standard-091/jieba-dict'),DUCKDB_SKIP_EXTENSION_LOAD:'1',
      WEKNORA_SANDBOX_MODE:'disabled',NEO4J_ENABLE:'true',ENABLE_GRAPH_RAG:'true',
      NEO4J_URI:'bolt://127.0.0.1:'+bolt,NEO4J_USERNAME:'neo4j',NEO4J_PASSWORD:identity.bolt,
      GRPC_AUTH_TOKEN:reader.token,DOCREADER_ADDR:reader.address,DOCREADER_TRANSPORT:'grpc',
      GRPC_TLS_ENABLED:'true',GRPC_TLS_CA:reader.certificate,GRPC_TLS_SERVER_NAME:reader.hostname,
      WEKNORA_TENANT_ENABLE_RBAC:'true',WEKNORA_TENANT_ENABLE_CROSS_TENANT_ACCESS:'false',
      WEKNORA_AUTH_DEFAULT_TENANT_MODE:'create_personal',SSRF_WHITELIST:'127.0.0.1',SSRF_DNS_WHITELIST_ONLY:'true'};
    const policy=await networkPolicy(app,appPolicy,inputs.assets,[api],[readerPort,bolt]);
    const launch=async(first:boolean)=>{
      await lease.assert(); live.throwIfAborted();
      const child=engine=new OwnedChild('/usr/bin/sandbox-exec',[...policy,inputs.server],app,
        {...engineEnv,AUTO_MIGRATE:String(first),DISABLE_REGISTRATION:String(!first)});
      await untilReady(child,live,30_000,async signal=>{
        if(!await child.listeners([api],signal))return false;
        const res=await fetch(http(api)+'/health',{redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(2000)])});
        await res.arrayBuffer();
        return res.status===200;
      });
      return child;
    };

    // All authenticated exchanges use the exact accepted socket of the
    // current process, including the one synthetic-local installation owner.
    const request=async(child:OwnedChild,path:string,opts:RequestInit={})=>{
      const pid=child.process.pid;
      if(!pid||child!==engine||!child.current())throw invalid();
      const deadline=AbortSignal.timeout(8000);
      const res=await exchangeWithStandardChild({pid,port:api,signal:live,current:()=>child===engine&&child.current()},
        path,{...opts,signal:opts.signal?AbortSignal.any([deadline,opts.signal]):deadline});
      const value=await res.text();
      if(value.length>128*1024)throw invalid();
      return {status:res.status,body:JSON.parse(value) as unknown};
    };
    const auth={email:'pair-'+identity.owner.slice(0,16)+'@example.invalid',password:'Pair!7'+identity.owner.slice(0,26)};
    const authCall=(child:OwnedChild,path:string,body:object)=>request(child,'/api/v1/auth/'+path,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    });
    const ownerHeaders=async(child:OwnedChild)=>{
      const login=await authCall(child,'login',auth);
      if(login.status!==200)throw invalid();
      return {Authorization:'Bearer '+localOwner.parse(login.body).token};
    };
    const database=join(app,'pair.sqlite');
    let created=prior?.db;
    if(!resume){
      const first=await launch(true);
      if((await authCall(first,'register',{...auth,username:'PAIR local owner'})).status!==201)throw invalid();
      const initialInfo=await request(first,'/api/v1/system/info',{headers:await ownerHeaders(first)});
      if(initialInfo.status!==200||standardInfo.parse(initialInfo.body).data.db_version!=='53')throw invalid();
      created=await ownedPath(database,false);
      await first.close();
    }
    const child=await launch(false);
    const opened=await ownedPath(database,false);
    if(!created||!sameInode(opened,created))throw invalid();
    const headers=await ownerHeaders(child);
    const info=await request(child,'/api/v1/system/info',{headers});
    if(info.status!==200)throw invalid();
    // The engine exposes the migration process's cached version only if that
    // invocation ran migration. This restart used the very same schema file.
    standardInfo.parse(info.body);
    const models=await request(child,'/api/v1/models',{headers});
    if(models.status!==200)throw invalid();
    emptyList.parse(models.body);

    // This is not a generic proxy. It can only confirm an empty local
    // knowledge-base list over the accepted socket of the captured child.
    const verifyEmptyCatalog=async(signal:AbortSignal)=>{
      signal.throwIfAborted();
      if(!current())return false;
      const result=await request(child,'/api/v1/knowledge-bases',{headers,signal});
      return result.status===200&&emptyList.safeParse(result.body).success&&current()&&!signal.aborted;
    };
    await lease.assert(); live.throwIfAborted();
    started=true;
    if(!await verifyEmptyCatalog(live))throw invalid();
    if(!resume){
      await put(join(root,ownedMarker),JSON.stringify({kind:'pairkb-standard-091-empty-store-v1',source,schema:53,
        storeId,identitySha256,rootDev:String(locked.dev),rootIno:String(locked.ino),dbDev:String(opened.dev),dbIno:String(opened.ino)}));
    }
    // A clean marker is written only by the existing bounded close path after
    // all owned children are gone and the generation's temporary files retire.
    cleanStoreId=storeId;
    lifetime.addEventListener('abort',onAbort,{once:true});
    live.throwIfAborted();
    const run=Object.freeze({kind:'fresh-standard-091-only' as const,edition:'standard',version:'0.9.1',
      source,storeId,opened:resume?'resumed' as const:'initialized' as const,schema:53,readerReady:true,graphReady:true,configuredModels:0,lifetime:live,current,close,verifyEmptyCatalog});
    freshRuns.add(run);
    return run;
  }catch(error){
    try{await close();}catch(cleanup){throw new AggregateError([error,cleanup],'KNOWLEDGE_STANDARD_091_FIRST_RUN_FAILED');}
    throw error;
  }
}

/** Give Cordis only this real run's empty-catalog check and exact lifetime. */
export function takeFreshStandard091CordisRun(run:Awaited<ReturnType<typeof bootFreshStandard091>>){
  if(!freshRuns.delete(run)||!run.current())throw invalid();
  return Object.freeze({kind:'standard-091-owned' as const,lifetime:run.lifetime,current:run.current,
    close:run.close,documents:null,verifyEmptyCatalog:run.verifyEmptyCatalog});
}
