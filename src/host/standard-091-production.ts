import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath, type FileHandle } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { verifyPairKBReaderBundle } from './pairkb-reader-bundle.ts';

const exec=promisify(execFile);
const invalid=()=>Error('KNOWLEDGE_STANDARD_091_PRODUCTION_INVALID');
const sha256=z.string().regex(/^[a-f0-9]{64}$/u);
const revision=z.string().regex(/^[a-f0-9]{40}$/u);
const relative=z.string().max(512).regex(/^[A-Za-z0-9_.+@ -]+(?:\/[A-Za-z0-9_.+@ -]+)*$/u)
  .refine(path=>path.split('/').every(part=>part!=='.'&&part!=='..'));
const native='native-knowledge/darwin-arm64', standard=native+'/standard-091';
const server=standard+'/WeKnora', reader=native+'/docreader', readerIndex=reader+'/reader-resources.json';
const web='dist/workbench', knowledgeWeb=web+'/pair/knowledge-native', wikiWeb=web+'/pair/wiki-native';
const descriptor='pairkb-standard-091-production.json';
const proofSource='3b254e031f04407d9b95c29c4defaffb3beac28e';
const executable=[server,native+'/graph/java/bin/java',native+'/graph/neo4j/bin/neo4j',
  native+'/graph/neo4j/bin/neo4j-admin'];
const required=[...executable,standard+'/LICENSE',standard+'/config/config.yaml',readerIndex,
  native+'/graph/apoc.jar',native+'/graph/neo4j/conf/user-logs.xml',native+'/graph/neo4j/conf/server-logs.xml',
  knowledgeWeb+'/index.html',knowledgeWeb+'/LICENSE-WeKnora.txt',wikiWeb+'/workspace.json'];

// The existing trusted parent must attest these values OUTSIDE this .app.
// In particular, the post-signing CDHash cannot be compiled into that same
// executable, inferred from the package or selected by an environment setting.
const resourceReview=z.object({descriptorSha256:sha256,engineSha256:sha256,sourceRevision:revision}).strict();
const review=resourceReview.extend({appCDHash:revision});
export type ReviewedStandard091ResourceBytes = Readonly<z.input<typeof resourceReview>>;
export type ReviewedStandard091Production = Readonly<z.input<typeof review>>;
const manifest=z.object({
  schema:z.literal(1),layout:z.literal('standard-091-production-owned'),
  edition:z.literal('standard'),version:z.literal('0.9.1'),
  upstream:z.literal('71c32af9273482e0dad013d0e3bea2f4d719516c'),
  engine:z.object({
    sha256,vcsRevision:z.literal(proofSource),vcsModified:z.literal(false),goVersion:z.literal('go1.26.0'),
    goOS:z.literal('darwin'),goArch:z.literal('arm64'),buildTags:z.literal('sqlite_fts5'),
  }).strict(),
  files:z.record(relative,sha256),
}).strict();

const immutable=(mode:number)=>(mode&0o7222)===0;
async function directory(path:string) {
  const info=await lstat(path);
  if(!info.isDirectory()||!immutable(info.mode)||await realpath(path)!==path)throw invalid();
}
async function file<T>(path:string,max:number,signal:AbortSignal,read:(fd:FileHandle,size:number)=>Promise<T>,mustExecute=false) {
  signal.throwIfAborted();
  if(await realpath(path)!==path)throw invalid();
  const fd=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const a=await fd.stat();
    if(!a.isFile()||a.nlink!==1||!immutable(a.mode)||a.size>max||mustExecute&&!(a.mode&0o111))throw invalid();
    const result=await read(fd,a.size);
    const b=await lstat(path);
    if(a.dev!==b.dev||a.ino!==b.ino||a.size!==b.size||a.mode!==b.mode||
      a.mtimeMs!==b.mtimeMs||a.ctimeMs!==b.ctimeMs)throw invalid();
    signal.throwIfAborted();
    return result;
  }finally{await fd.close();}
}

function validResource(path:string) {
  if(path===readerIndex||path===standard+'/LICENSE'||path===standard+'/config/config.yaml'||
    path===native+'/graph/apoc.jar'||path.startsWith(standard+'/jieba-dict/')||
    path.startsWith(knowledgeWeb+'/')||path.startsWith(wikiWeb+'/'))return true;
  if(path.startsWith(standard+'/migrations/sqlite/'))return /^[A-Za-z0-9_.-]+\.sql$/u.test(path.slice((standard+'/migrations/sqlite/').length));
  if(path.startsWith(native+'/graph/java/'))return true;
  const neo=native+'/graph/neo4j/';
  return path.startsWith(neo)&&!['data','run','logs','transactions','import','tmp','backup','backups']
    .includes(path.slice(neo.length).split('/')[0]!.toLowerCase());
}

function appFor(root:string) {
  const app=dirname(dirname(dirname(root)));
  if(!isAbsolute(root)||normalize(root)!==root||!basename(app).endsWith('.app')||
    root!==join(app,'Contents','Resources','PAIRNEW'))throw invalid();
  return app;
}

// Checked bytes only. This deliberately never produces a trusted production
// composition or a library grant, even when the manifest is byte-identical.
export async function inspectStandard091ResourceBytes(root:string,expected:ReviewedStandard091ResourceBytes,signal:AbortSignal) {
  try {
    const pin=resourceReview.parse(expected),app=appFor(root);
    for(const path of [app,join(app,'Contents'),join(app,'Contents','Resources'),root])await directory(path);
    const raw=await file(join(root,descriptor),1024*1024,signal,async(fd,size)=>{
      const buf=Buffer.alloc(size+1);
      const {bytesRead}=await fd.read(buf,0,buf.length,0);
      if(!size||size!==bytesRead)throw invalid();
      return buf.subarray(0,size);
    });
    if(createHash('sha256').update(raw).digest('hex')!==pin.descriptorSha256)throw invalid();
    const m=manifest.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));
    if(m.engine.sha256!==pin.engineSha256||m.engine.vcsRevision!==pin.sourceRevision)throw invalid();
    const checkedPaths=Object.keys(m.files);
    if(checkedPaths.length>10000||new Set(checkedPaths.map(path=>path.toLowerCase())).size!==checkedPaths.length||
      !checkedPaths.every(validResource)||!checkedPaths.some(path=>path.startsWith(standard+'/migrations/sqlite/'))||
      !checkedPaths.some(path=>path.startsWith(standard+'/jieba-dict/')))throw invalid();
    const remaining=new Map(Object.entries(m.files).concat([[server,m.engine.sha256]]));
    if(!required.every(name=>remaining.has(name)))throw invalid();
    const allowedDirs=new Set<string>();
    const roots=[native,knowledgeWeb,wikiWeb];
    for(const name of remaining.keys()){
      for(let dir=dirname(name);dir!=='.';dir=dirname(dir))allowedDirs.add(dir);
    }
    const readerPin=remaining.get(readerIndex)!;
    const workspace=new Map<string,string>();
    const visit=async(prefix:string)=>{
      signal.throwIfAborted();
      const path=join(root,prefix);
      if(!allowedDirs.has(prefix))throw invalid();
      await directory(path);
      if(prefix===reader){
        // Same full (not just manifest) Reader verifier used before spawn.
        await verifyPairKBReaderBundle(path,readerPin,signal,true);
        remaining.delete(readerIndex);
        return;
      }
      for(const item of await readdir(path,{withFileTypes:true})){
        const name=prefix+'/'+item.name;
        if(item.isDirectory()){await visit(name);continue;}
        const hash=remaining.get(name);
        if(!item.isFile()||!hash)throw invalid();
        const actual=await file(join(root,name),512*1024*1024,signal,async fd=>{
          if(name===server){
            const header=Buffer.alloc(16);
            const {bytesRead}=await fd.read(header,0,header.length,0);
            if(bytesRead!==16||header.readUInt32LE(0)!==0xfeedfacf||
              header.readUInt32LE(4)!==0x0100000c||header.readUInt32LE(12)!==2)throw invalid();
          }
          const h=createHash('sha256');
          for await(const part of fd.createReadStream({autoClose:false})){signal.throwIfAborted();h.update(part);}
          return h.digest('hex');
        },executable.includes(name));
        if(actual!==hash)throw invalid();
        remaining.delete(name);
        if(name.startsWith(web+'/'))workspace.set(name.slice(web.length),hash);
      }
    };
    for(const base of roots)await visit(base);
    if(remaining.size)throw invalid();
    return Object.freeze({app,assets:join(root,native),server:join(root,server),
      reader:join(root,reader),readerPin,workspace:workspace as ReadonlyMap<string,string>});
  }catch{if(signal.aborted)throw signal.reason;throw invalid();}
}

// Keep the outer review requirement for the existing production inspector.
export async function inspectStandard091ProductionArtifacts(root:string,expected:ReviewedStandard091Production,signal:AbortSignal) {
  try{
    const {descriptorSha256,engineSha256,sourceRevision}=review.parse(expected);
    return await inspectStandard091ResourceBytes(root,{descriptorSha256,engineSha256,sourceRevision},signal);
  }catch{if(signal.aborted)throw signal.reason;throw invalid();}
}

const authenticatedCompositions=new WeakSet<object>();

/** A byte-inspection result, copied object, profile or serialized claim is not an admission. */
export function assertStandard091ProductionAdmission(value:unknown): asserts value is AdmittedStandard091Production {
  if(typeof value!=='object'||value===null||!authenticatedCompositions.has(value))throw invalid();
}

/** No state directory argument, writable boot or child start. Not notarization. */
export async function admitStandard091Production(root:string,expected:ReviewedStandard091Production,
  signal=AbortSignal.timeout(120_000)){
  if(process.platform!=='darwin'||process.arch!=='arm64')throw invalid();
  try{
    const pin=review.parse(expected);
    const composition=await inspectStandard091ProductionArtifacts(root,pin,signal);
    const options={timeout:90_000,maxBuffer:16_384,signal,env:{PATH:'/usr/bin:/bin',LANG:'C'}};
    // CodeDirectory requirement verifies one exact outside-app reviewed seal,
    // not just the existence of an ad-hoc signature or bundle identifier.
    await exec('/usr/bin/codesign',['--verify','--strict','-R','=cdhash H"'+pin.appCDHash+'"',composition.app],options);
    await exec('/usr/bin/codesign',['--verify','--strict',composition.server],options);
    signal.throwIfAborted();
    const admitted=Object.freeze({kind:'reviewed-standard-091-production' as const,...composition});
    authenticatedCompositions.add(admitted);
    return admitted;
  }catch{if(signal.aborted)throw signal.reason;throw invalid();}
}

export type AdmittedStandard091Production=Awaited<ReturnType<typeof admitStandard091Production>>;
