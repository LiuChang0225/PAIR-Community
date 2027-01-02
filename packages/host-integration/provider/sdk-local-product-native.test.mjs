/** Actual isolated launcher/Provider/V5 owner qualification, local BYOK only.
 * No real models, credentials, user files, cloud endpoints or legacy migration.
 * The ordinary Controller/Factory execution is deliberately not claimed here. */
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdir,readFile,realpath,writeFile,symlink,readdir,copyFile} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {renderCanonicalLocalSdkProduct} from './canonical-local-sdk-runtime.mjs'

const root=await realpath(process.env.PAIR_LOCAL_SDK_TEST_ROOT), donor=await realpath(process.env.PAIR_NATIVE_HOST_DONOR), providerDonor=await realpath(process.env.PAIR_CANONICAL_PROVIDER_DONOR)
const here=dirname(fileURLToPath(import.meta.url)),src=await realpath(join(here,'../../..'))
const dsh=join(root,'dsh'),home=join(root,'home'),dir=join(dsh,'profiles/local-sdk')
const packageDir=join(root,'provider-candidate'),modules=join(dir,'node_modules')
assert.equal(process.versions.node,'24.22.3');assert.equal(process.env.HOME,home);assert.equal(process.env.DSH_HOME,dsh)
const anchor=join(donor,'apps/cli/package.json'), providerName='@pair/llm-provider-canonical', core='pair-local-sdk-product-owner'
const metadata=join(donor,'.pair-host-core/session-metadata')
const load=async p=>import(pathToFileURL(join(donor,p,'lib/index.js')).href)
const {symbols,Context}=await load('vendor/cordis')
const {runProfile}=await import(pathToFileURL(join(donor,'apps/cli/lib/profile-boot.js')).href)
const {loadProfileDirectory}=await load('packages/boot/app-boot')
const {createLaunchEnvironmentSnapshot}=await load('packages/util/launch-environment')
const {acquireMetadataLease,planMetadataActivation,stageMetadataActivation,commitMetadataActivation,stageVersionedSessionRoot,commitVersionedSessionRoot,inspectNativeSessionHostProfile}=await import(pathToFileURL(join(metadata,'index.mjs')).href)
const Jsonl=await load('packages/session/session-persistence-jsonl')
const {buildSessionHeader,SessionSeq}=await load('packages/core/session')
const raw=v=>v&&(v[symbols.original]??v)
const routeOf=ctx=>raw(ctx.get('pairSdkTextPreviewRoute'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const ref='PAIR_RC5_SYNTHETIC_LOCAL_BYOK',synthetic='local-test-value-only'
const syntheticId=()=> 'session-'+randomUUID()
const environment=createLaunchEnvironmentSnapshot([{source:'process',values:{HOME:home,DSH_HOME:dsh,DSH_TELEMETRY_DISABLED:'1',[ref]:synthetic}}])
const config=api=>({sdkLocalProductText:true,providers:{'opencode-go':{
  api,apiKeyEnv:ref,baseURL:'http://127.0.0.1:31999/v1',models:[{id:'local-sdk-text-test',name:'Synthetic local test',input:['text'],contextWindow:8192,maxTokens:512}]
}}})
async function boot(){
 const profile=loadProfileDirectory('dsh',dir,anchor)
 return runProfile({environment,profile:'local-sdk',resolvedProfile:{profile,installAnchor:anchor},patchFiles:[],args:[]})
}
async function stage(){
 // Verify the known canonical alpha.21 source-body digest. The existing shared
 // donor is not modified; only small exact public source members are copied;
 // bundled dependency directories are linked, never duplicated.
 const pins={
  'native-dsh.mjs':'cca9c6f5d2b73da0972fff3634e4906d942d90528298019bed9f0b0c96ecd23f',
  'sdk-text-preview-route.mjs':'0133d57756b34554c26a453d8497439a89275feb375b60505f868cca4a745bb3',
  'azure-cli-guided-login.mjs':'3656b39e9064d0ec31dda92e2505af600defaae92bf4bc248cd8dc58f17d0d14',
  'azure-setup-flow.mjs':'afdc602a5f75da06853eeb33a373c55c285a31f1f0d427206481ac2d752fd080',
  'dsh-provider-signin.mjs':'14bc99c0f5cceb26fec5a5ee5ce8005e9453991645526233f42bfca283154c5d',
  'native-azure-setup-bridge.mjs':'d22b19c77d8ec41e427e3a58f5b6a04d1db2406712d2e5a9d63c81bc9b008b90',
 }
 for(const [name,digest] of Object.entries(pins))assert.equal(sha(await readFile(join(providerDonor,name))),digest,name)
 await mkdir(join(packageDir,'node_modules'),{recursive:true})
 for(const name of await readdir(providerDonor)){
  if(name==='native-dsh.mjs'||name==='package.json')continue
  if(name.endsWith('.mjs')||name==='cordis.patch.yml'||name==='THIRD-PARTY-NOTICES.txt')await copyFile(join(providerDonor,name),join(packageDir,name))
 }
 await writeFile(join(packageDir,'native-dsh.mjs'),renderCanonicalLocalSdkProduct(await readFile(join(providerDonor,'native-dsh.mjs'))))
 await copyFile(join(here,'sdk-local-product-route.mjs'),join(packageDir,'sdk-local-product-route.mjs'))
 const pkg=JSON.parse(await readFile(join(providerDonor,'package.json'),'utf8'))
 assert.equal(pkg.name,providerName);assert.equal(pkg.private,true)
 pkg.version='0.4.0-alpha.22-local.1' // new isolated source identity; never a release
 await writeFile(join(packageDir,'package.json'),JSON.stringify(pkg))
 for(const name of ['@azure','@earendil-works'])await symlink(join(providerDonor,'node_modules',name),join(packageDir,'node_modules',name),'dir')
 await symlink(join(donor,'apps/cli/node_modules/@deepseek-ai'),join(packageDir,'node_modules/@deepseek-ai'),'dir')
 const zod=await realpath(join(donor,'packages/boot/plugin-manager/node_modules/zod'))
 await symlink(zod,join(packageDir,'node_modules/zod'),'dir')
 await mkdir(join(modules,'@pair'),{recursive:true})
 await symlink(packageDir,join(modules,providerName),'dir')
 await symlink(metadata,join(modules,'@pair/session-metadata'),'dir')
 await symlink(join(src,'plugins/copilot-kernel-runtime'),join(modules,'@pair/copilot-kernel-runtime'),'dir')
 const c=join(modules,core);await mkdir(c)
 await writeFile(join(c,'package.json'),JSON.stringify({name:core,version:'1.0.0',dsh:{bundle:{patch:'./cordis.patch.yml'}}}))
 await writeCore('openai-completions')
 const deps={[core]:'1.0.0',[providerName]:pkg.version,'@pair/session-metadata':'0.1.0','@pair/copilot-kernel-runtime':'0.1.0-alpha.1'}
 await writeFile(join(dir,'package.json'),JSON.stringify({name:'local-sdk-product-owner',private:true,dependencies:deps,dsh:{profile:{bundles:[core,'@pair/copilot-kernel-runtime']}}}))
 await writeFile(join(dir,'cordis.patch.yml'),'[]\n')
}
async function writeCore(api){
 const rows=[
  {id:'llm',name:'@deepseek-ai/dsh-llm'},
  {id:'credentials',name:'@deepseek-ai/dsh-credentials-local',config:{watch:false}},
  {id:'session',name:'@deepseek-ai/dsh-session-store'},
  {id:'session-data-persisted',name:'@deepseek-ai/dsh-session-data-persisted'},
  {id:'session-persistence-jsonl',name:'@pair/session-metadata/product-persistence',config:{root:join(dsh,'sessions')}},
  {id:'storage',name:'@deepseek-ai/dsh-storage'},
  {id:'storage-json',name:'@deepseek-ai/dsh-storage-json',config:{root:join(dsh,'storages')}},
  {id:'storage-domain',name:'@pair/session-metadata/product-domain',config:{backend:'json'}},
  {id:'workspace',name:'@deepseek-ai/dsh-workspace'},
  {id:'llm-pi-ai',name:providerName+'/native-dsh',config:config(api)},
 ]
 await writeFile(join(modules,core,'cordis.patch.yml'),JSON.stringify([{insert:rows}]))
}
async function activate(){
 assert.deepEqual(await inspectNativeSessionHostProfile(dsh),{kind:'legacy',generation:4})
 const lease=await acquireMetadataLease(dsh)
 const old=new Context()
 try{
  await old.plugin(Jsonl,{root:join(dsh,'sessions')})
  const plan=await planMetadataActivation(lease,old.sessionPersistence)
  const stage=await stageMetadataActivation(lease,plan)
  const committed=await commitMetadataActivation(lease,stage)
  const ownerStage=await stageVersionedSessionRoot(lease)
  const activated=await commitVersionedSessionRoot(lease,ownerStage)
  assert.equal(activated.activationId,committed.activationId)
 }finally{await old.fiber.dispose();await lease.release()}
 assert.equal((await inspectNativeSessionHostProfile(dsh)).generation,5)
 console.log('PAIR_LOCAL_SDK_ACTIVATED: explicit controlled synthetic native V5 owner')
}
async function legacy(ctx){
 assert.equal(ctx.get('pairNativeSessionHost').generation,4)
 assert.equal(routeOf(ctx).kind,'local-product-byok')
 await assert.rejects(routeOf(ctx).discover(),/PAIR_SDK_LOCAL_PRODUCT_V5_REQUIRED/)
 const work=join(root,'workspace');await mkdir(work)
 const workspace=await ctx.workspaceRegistry.create(work),id=syntheticId()
 const writer=await ctx.sessionPersistence.create(buildSessionHeader(id))
 try{await writer.append([{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}}]);await writer.flush()}finally{await writer.close()}
 await workspace.attachSession(id)
 const snapshot=await ctx.sessionPersistence.stat(id)
 assert(snapshot.location.path.endsWith('.jsonl.zstd'))
 await writeFile(join(root,'legacy.json'),JSON.stringify({id,path:snapshot.location.path,digest:sha(await readFile(snapshot.location.path)),workspaceId:workspace.id}))
 console.log('PAIR_LOCAL_SDK_V4: ordinary owner retained, SDK product lease refused')
}
async function versioned(ctx,api){
 assert.equal(ctx.get('pairNativeSessionHost').generation,5)
 assert.equal(ctx.get('pairTextFixturePolicy'),undefined)
 const runtime=raw(ctx.get('pairCopilotRuntime'));assert(runtime)
 const {CopilotClient,RuntimeConnection}=await runtime.load()
 const sdkState=join(root,'runtime-check');await mkdir(sdkState,{recursive:true})
 const client=new CopilotClient({mode:'empty',runtime:RuntimeConnection.forInProcess({baseDirectory:sdkState}),github:{useLoggedInUser:false},observability:{logLevel:'warning'}})
 try{await client.start();const status=await client.getStatus();assert.equal(status.version,'1.0.129');assert.equal(status.protocolVersion,4);assert.equal((await client.getAuthStatus()).isAuthenticated,false)}finally{await client.stop()}
 const stored=JSON.parse(await readFile(join(root,'legacy.json'),'utf8'))
 assert.equal((await ctx.sessionPersistence.resolveOwner(stored.id)).owner.kind,'legacy-v4')
 assert.equal(sha(await readFile(stored.path)),stored.digest)
 assert(ctx.workspaceRegistry.get(stored.workspaceId).sessionIds.includes(stored.id))
 const entry=[...ctx.loader.entries()].find(e=>e.options.id==='llm-pi-ai')
 assert(entry?.fiber)
 const owner=ctx.pluginPackages.packageOf(providerName,entry.parent.tree.ctx.baseUrl)
 assert.equal(await realpath(owner.dir),packageDir)
 const service=routeOf(ctx)
 assert.equal(service.kind,'local-product-byok')
 assert.deepEqual(await service.discover(),{provider:'opencode-go',model:'local-sdk-text-test'})
 const request={provider:'opencode-go',model:'local-sdk-text-test',sdkSessionId:randomUUID(),hostSessionId:syntheticId(),contractVersion:3}
 const lease=await service.open(request)
 try{
  assert.equal(lease.kind,'local-product-byok');assert.equal(service.owns(lease),true)
  assert.equal(lease.route.wireApi,api);assert.equal(lease.route.baseUrl,'http://127.0.0.1:31999/v1')
  assert(!JSON.stringify(lease.route).includes(synthetic));assert.equal(lease.route.wireModel,'local-sdk-text-test')
  await lease.assertUsable()
  await assert.rejects(lease.getBearerToken({providerName:'qwen-bailian',sessionId:request.sdkSessionId}),/PAIR_SDK_LOCAL_PRODUCT_CALLBACK_MISMATCH/)
  await assert.rejects(lease.getBearerToken({providerName:'opencode-go',sessionId:request.sdkSessionId}),/PAIR_SESSION_NOT_FOUND|PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED/)
  await assert.rejects(service.open({...request,expectedRevision:'a'.repeat(64)}),/PAIR_SDK_LOCAL_PRODUCT_ROUTE_REVISION_CHANGED/)
  await ctx.credentials.set(ref,'second-local-test-value-only')
  assert.equal(lease.signal.aborted,true)
  assert.equal(service.owns(lease),false)
  await assert.rejects(lease.assertUsable(),/PAIR_SDK_LOCAL_PRODUCT_ROUTE_WITHDRAWN/)
  console.log('PAIR_LOCAL_SDK_V5: '+api+' native owner, local route lease, refusal before V5 session, revocation')
 }finally{lease.close();await ctx.credentials.unset(ref)}
}
const phase=process.argv[2]
if(phase==='activate')await activate()
else if(phase==='legacy'||phase==='completions'||phase==='responses'){
 let running
 try{
  running=await boot()
  if(phase==='legacy')await legacy(running.ctx)
  else await versioned(running.ctx,phase==='completions'?'openai-completions':'openai-responses')
  await running.shutdown.shutdown(0)
 }catch(error){console.error(error);if(running)await running.shutdown.shutdown(1);else process.exitCode=1}
}else test('canonical local product Provider opt-in requires real activated V5 and runtime, keeps original native credential owner',async()=>{
 await stage()
 for(const phase of ['legacy','activate','completions','responses']){
  if(phase==='responses')await writeCore('openai-responses')
  const env={...process.env};delete env.NODE_TEST_CONTEXT
  const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url),phase],{env,timeout:15000,killSignal:'SIGKILL',encoding:'utf8'})
  assert.ifError(result.error);assert.equal(result.status,0,result.stdout+'\n'+result.stderr)
  assert.match(result.stdout,phase==='legacy'?/PAIR_LOCAL_SDK_V4:/:phase==='activate'?/PAIR_LOCAL_SDK_ACTIVATED:/:/PAIR_LOCAL_SDK_V5:/)
  console.log(result.stdout.trim())
 }
})
