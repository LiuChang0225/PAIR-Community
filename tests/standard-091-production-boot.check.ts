import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chmod,lstat,mkdir,mkdtemp,readdir,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {afterEach,beforeEach,mock,test} from 'node:test';

const upstream='71c32af9273482e0dad013d0e3bea2f4d719516c';
const sourceRevision='3b254e031f04407d9b95c29c4defaffb3beac28e';
const native='native-knowledge/darwin-arm64/', standard=native+'standard-091/';
const reader=native+'docreader/', server=standard+'WeKnora';
const hash=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');
const expectedCDHash='a'.repeat(40);
const originalPlatform=Object.getOwnPropertyDescriptor(process,'platform')!;
const originalArch=Object.getOwnPropertyDescriptor(process,'arch')!;
const codesignCalls:{file:string;args:string[]}[]=[];
let afterCodesign:(()=>void)|undefined;

// Isolated seam tests: real resource verification runs, but OS signature
// acceptance is controlled by a test worker double (never a production option).
const signatureFixture=mock.module('node:child_process',{namedExports:{
  execFile(file:string,args:string[],_opts:unknown,done:(error:Error|null,stdout?:string)=>void){
    codesignCalls.push({file,args});
    const valid=file==='/usr/bin/codesign'&&args[0]==='--verify'&&args[1]==='--strict'&&
      (args.length===3||args.length===5&&args[2]==='-R'&&args[3]==='=cdhash H"'+expectedCDHash+'"');
    afterCodesign?.();
    queueMicrotask(()=>done(valid?null:Error('wrong fixture CodeDirectory'), ''));
  },
}});
const {bootReviewedStandard091Production}=await import('../src/host/standard-091-production-boot.ts');

beforeEach(()=>{
  codesignCalls.length=0;
  Object.defineProperty(process,'platform',{...originalPlatform,value:'darwin'});
  Object.defineProperty(process,'arch',{...originalArch,value:'arm64'});
});
afterEach(()=>{
  afterCodesign=undefined;
  Object.defineProperty(process,'platform',originalPlatform);
  Object.defineProperty(process,'arch',originalArch);
});
test.after(()=>signatureFixture.restore());

async function dirMode(root:string,mode:number){
  if(mode&0o200)await chmod(root,mode);
  for(const child of await readdir(root,{withFileTypes:true})){
    if(child.isDirectory())await dirMode(join(root,child.name),mode);
  }
  if(!(mode&0o200))await chmod(root,mode);
}

async function testApp(temp:string){
  const app=join(temp,'Standard Boot Fixture.app'),resourcesRoot=join(app,'Contents/Resources/PAIRNEW');
  const put=async(path:string,body:string|Buffer,mode=0o444)=>{
    const out=join(resourcesRoot,path);
    await mkdir(dirname(out),{recursive:true,mode:0o755});
    await writeFile(out,body,{mode});
    await chmod(out,mode);
  };
  const execs=[native+'graph/java/bin/java',native+'graph/neo4j/bin/neo4j',native+'graph/neo4j/bin/neo4j-admin'];
  const files:Record<string,string>={};
  for(const p of [...execs,native+'graph/apoc.jar',native+'graph/neo4j/conf/user-logs.xml',
    native+'graph/neo4j/conf/server-logs.xml',standard+'LICENSE',standard+'config/config.yaml',
    standard+'jieba-dict/example.utf8',standard+'migrations/sqlite/0001.sql',
    'dist/workbench/pair/knowledge-native/index.html','dist/workbench/pair/knowledge-native/LICENSE-WeKnora.txt',
    'dist/workbench/pair/wiki-native/workspace.json']){
    await put(p,p,execs.includes(p)?0o555:0o444);
    files[p]=hash(p);
  }
  const readerFiles:Record<string,{mode:number;sha256:string;size:number}>={};
  for(const p of ['runtime/bin/python','docreader-loopback.py','source/docreader/main.py','license/WeKnora-LICENSE','layout_reader.py']){
    const mode=p==='runtime/bin/python'?0o555:0o444;
    readerFiles[p]={mode,sha256:hash(p),size:Buffer.byteLength(p)};
    await put(reader+p,p,mode);
  }
  const index=JSON.stringify({v:1,upstream,files:readerFiles});
  await put(reader+'reader-resources.json',index);
  files[reader+'reader-resources.json']=hash(index);
  const nativeFixture=Buffer.alloc(16);
  nativeFixture.writeUInt32LE(0xfeedfacf,0);
  nativeFixture.writeUInt32LE(0x0100000c,4);
  nativeFixture.writeUInt32LE(2,12);
  const engineSha256=hash(nativeFixture);
  await put(server,nativeFixture,0o555);
  const manifest=JSON.stringify({
    schema:1,layout:'standard-091-production-owned',version:'0.9.1',edition:'standard',upstream,
    engine:{sha256:engineSha256,vcsRevision:sourceRevision,vcsModified:false,goVersion:'go1.26.0',
      goOS:'darwin',goArch:'arm64',buildTags:'sqlite_fts5'},files,
  });
  await put('pairkb-standard-091-production.json',manifest);
  await dirMode(app,0o555);
  return {app,resourcesRoot,review:{appCDHash:expectedCDHash,descriptorSha256:hash(manifest),engineSha256,sourceRevision}};
}

async function isolated(run:(temp:string, app:Awaited<ReturnType<typeof testApp>>)=>Promise<void>){
  const temp=await realpath(await mkdtemp(join(tmpdir(),'pair-standard091-boot-')));
  try{
    const app=await testApp(temp);
    await run(temp,app);
  }finally{
    await dirMode(temp,0o700);
    await rm(temp,{recursive:true,force:true});
  }
}

test('missing or different outside-app approval never reaches state/launch',async()=>{
  await isolated(async(temp,f)=>{
    const state=join(temp,'state-that-must-not-open');
    const activate=async()=>{await mkdir(state);return 'must not run';};
    const hostLifetime=new AbortController().signal;
    await assert.rejects(bootReviewedStandard091Production(
      {resourcesRoot:join(temp,'never-opened'),externalReview:undefined,hostLifetime},activate),
    /KNOWLEDGE_STANDARD_091_PRODUCTION_REVIEW_REQUIRED/);
    assert.equal(codesignCalls.length,0);
    await assert.rejects(bootReviewedStandard091Production(
      {resourcesRoot:f.resourcesRoot,externalReview:{...f.review,appCDHash:'b'.repeat(40)},hostLifetime},activate),
    /KNOWLEDGE_STANDARD_091_PRODUCTION_INVALID/);
    assert.equal(codesignCalls.length,1);
    assert.deepEqual(codesignCalls[0]?.args,['--verify','--strict','-R','=cdhash H"'+'b'.repeat(40)+'"',f.app]);
    await assert.rejects(lstat(state),{code:'ENOENT'});
  });
});

test('verified composition alone reaches the owned continuation; abort before activation stays closed',async()=>{
  await isolated(async(temp,f)=>{
    const lifetime=new AbortController(),state=join(temp,'opened-only-after-review');
    const request={resourcesRoot:f.resourcesRoot,externalReview:f.review,hostLifetime:lifetime.signal};
    assert.equal(await bootReviewedStandard091Production(request,async({composition,hostLifetime})=>{
      assert.deepEqual(codesignCalls.map(c=>c.args.at(-1)),[f.app,join(f.resourcesRoot,server)]);
      assert.equal(composition.kind,'reviewed-standard-091-production');
      assert.equal(composition.server,join(f.resourcesRoot,server));
      assert.equal(hostLifetime,lifetime.signal);
      await mkdir(state);return 'owned started';
    }),'owned started');
    assert.equal((await lstat(state)).isDirectory(),true);
    const shutdown=new AbortController();
    codesignCalls.length=0;
    afterCodesign=()=>{if(codesignCalls.length===2)shutdown.abort(Error('owner withdrawn'));};
    await assert.rejects(bootReviewedStandard091Production({...request,hostLifetime:shutdown.signal},async()=>{
      assert.fail('abort must not reach activation');
    }),/owner withdrawn/);
  });
});

test('native profile entry rejects missing outside-app review before preparing or importing runtime', async()=>{
  const {startReviewedStandard091NativeProfile}=await import('../src/host/standard-091-production-native-profile.ts');
  await assert.rejects(startReviewedStandard091NativeProfile({
    resourcesRoot:'/not-inspected/PAIR.app/Contents/Resources/PAIRNEW',externalReview:undefined,
    hostLifetime:new AbortController().signal,installAnchor:'/not-inspected/runtime/package.json',
    prepareProfile:()=>assert.fail('must not open/select a profile'),startOwned:()=>assert.fail('must not start Standard'),
  }),/KNOWLEDGE_STANDARD_091_PRODUCTION_REVIEW_REQUIRED/);
  assert.equal(codesignCalls.length,0);
});

test('first-run production bridge cannot prepare storage without outside-app review',async()=>{
  const {startReviewedStandard091FreshNativeProfile}=await import('../src/host/standard-091-production-native-profile.ts');
  await assert.rejects(startReviewedStandard091FreshNativeProfile({
    resourcesRoot:'/never-opened/PAIR.app/Contents/Resources/PAIRNEW',
    externalReview:undefined,hostLifetime:new AbortController().signal,installAnchor:'/never-opened/product/package.json',
    firstRun:{mode:'initialize-new-store',emptyDirectory:'/never-opened/state'},
    prepareProfile:()=>assert.fail('must not choose a profile before production admission'),
  }),/KNOWLEDGE_STANDARD_091_PRODUCTION_REVIEW_REQUIRED/);
  assert.equal(codesignCalls.length,0);
});
