/** Actual isolated launcher/Provider/V5 owner qualification, local BYOK only.
 * No real models, credentials, user files, cloud endpoints or legacy migration.
 * The ordinary Controller/Factory execution is deliberately not claimed here. */
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdir,readFile,realpath,writeFile,symlink,readdir,copyFile,rename} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {renderCanonicalLocalSdkProduct} from './canonical-local-sdk-runtime.mjs'

const root=await realpath(process.env.PAIR_LOCAL_SDK_TEST_ROOT), donor=await realpath(process.env.PAIR_NATIVE_HOST_DONOR), providerDonor=await realpath(process.env.PAIR_CANONICAL_PROVIDER_DONOR)
const here=dirname(fileURLToPath(import.meta.url)),src=await realpath(join(here,'../../..'))
const dsh=join(root,'dsh'),home=join(root,'home'),dir=join(dsh,'profiles/local-sdk')
const packageDir=join(root,'provider-candidate'),modules=join(dir,'node_modules')
assert.equal(process.versions.node,'24.22.3');assert.equal(process.env.HOME,home);assert.equal(process.env.DSH_HOME,dsh)
const anchor=join(donor,'apps/cli/package.json'), providerName='@pair/llm-provider-canonical', core='pair-local-sdk-product-owner'
const metadata=join(donor,'.pair-host-core/session-metadata'),candidateRoot=dirname(src)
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
let endpoint='http://127.0.0.1:1/v1'
const config=api=>({sdkLocalProductText:true,providers:{'opencode-go':{
  api,apiKeyEnv:ref,baseURL:endpoint,models:[{id:'local-sdk-text-test',name:'Synthetic local test',input:['text'],contextWindow:8192,maxTokens:512}]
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
 await symlink(join(candidateRoot,'metadata-candidate'),join(modules,'@pair/session-metadata'),'dir')
 await symlink(join(candidateRoot,'factory-candidate'),join(modules,'@pair/agent-factory'),'dir')
 await mkdir(join(modules,'@deepseek-ai'),{recursive:true})
 await symlink(join(candidateRoot,'controller-candidate'),join(modules,'@deepseek-ai/dsh-api-session-controller'),'dir')
 await symlink(join(src,'plugins/copilot-kernel-runtime'),join(modules,'@pair/copilot-kernel-runtime'),'dir')
 const c=join(modules,core);await mkdir(c)
 await writeFile(join(c,'package.json'),JSON.stringify({name:core,version:'1.0.0',dsh:{bundle:{patch:'./cordis.patch.yml'}}}))
 await writeCore('openai-completions')
 const deps={[core]:'1.0.0',[providerName]:pkg.version,'@pair/session-metadata':'0.1.0','@pair/agent-factory':'0.1.0-alpha.2','@deepseek-ai/dsh-api-session-controller':'0.4.0-rc.1','@pair/copilot-kernel-runtime':'0.1.0-alpha.1'}
 await writeFile(join(dir,'package.json'),JSON.stringify({name:'local-sdk-product-owner',private:true,dependencies:deps,dsh:{profile:{bundles:[core,'@pair/copilot-kernel-runtime']}}}))
 await writeFile(join(dir,'cordis.patch.yml'),'[]\n')
}
async function writeCore(api,optIn=true){
 const rows=[
  {id:'llm',name:'@deepseek-ai/dsh-llm'},
  {id:'session-projection',name:'@deepseek-ai/dsh-session-projection'},
  {id:'subprocess',name:'@deepseek-ai/dsh-subprocess-local'},
  {id:'sandbox',name:'@deepseek-ai/dsh-sandbox-local'},
  {id:'sandbox-policy',name:'@deepseek-ai/dsh-sandbox-policy',config:{mode:'read-only',workspaceRoot:root}},
  {id:'bash-sandbox',name:'@deepseek-ai/dsh-bash-sandbox'},
  {id:'approval',name:'@deepseek-ai/dsh-user-approval',config:{policy:'ask'}},
  {id:'agent',name:'@deepseek-ai/dsh-agent'},
  {id:'typert',name:'@deepseek-ai/dsh-typert-registry'},
  {id:'typert-loader',name:'@deepseek-ai/dsh-typert-loader'},
  {id:'remote-access',name:'@deepseek-ai/dsh-api-remote-access'},
  {id:'typert-gateway',name:'@deepseek-ai/dsh-api-gateway'},
  {id:'api-remotes',name:'@deepseek-ai/dsh-api-remotes'},
  {id:'connection',name:'@deepseek-ai/dsh-client-connection'},
  {id:'commands',name:'@deepseek-ai/dsh-commands'},
  {id:'attachment-local',name:'@deepseek-ai/dsh-attachment-local'},
  {id:'file-upload',name:'@deepseek-ai/dsh-client-file-upload'},
  {id:'session-query-sqlite',name:'@deepseek-ai/dsh-session-query-sqlite',config:{path:':memory:',openAt:'never'}},
  {id:'agent-default-model',name:'@deepseek-ai/dsh-agent-default-model',config:{provider:'opencode-go',model:'local-sdk-text-test'}},
  {id:'system-prompt',name:'@deepseek-ai/dsh-system-prompt'},
  {id:'tools',name:'@deepseek-ai/dsh-tools'},
  {id:'tool-registry-native',name:'@deepseek-ai/dsh-tool-registry-native'},
  {id:'agent-preset-registry',name:'@deepseek-ai/dsh-agent-preset-registry',config:{default:'local-sdk'}},
  {id:'local-sdk-preset',name:'@deepseek-ai/dsh-agent-preset',config:{id:'local-sdk',plugins:[{id:'persona',name:'@deepseek-ai/dsh-persona',config:{prefix:'Answer short synthetic test questions.'}}]}},
  {id:'agent-loop',name:'@pair/agent-factory'},
  {id:'session-controller',name:'@deepseek-ai/dsh-api-session-controller'},
  {id:'permission',name:'@deepseek-ai/dsh-permission-presets',config:{defaultPreset:'read-only',presets:{'read-only':{sandbox:'read-only',approval:'ask'}}}},
  {id:'credentials',name:'@deepseek-ai/dsh-credentials-local',config:{watch:false}},
  {id:'session',name:'@deepseek-ai/dsh-session-store'},
  {id:'session-data-persisted',name:'@deepseek-ai/dsh-session-data-persisted'},
  {id:'session-persistence-jsonl',name:'@pair/session-metadata/product-persistence',config:{root:join(dsh,'sessions')}},
  {id:'storage',name:'@deepseek-ai/dsh-storage'},
  {id:'storage-json',name:'@deepseek-ai/dsh-storage-json',config:{root:join(dsh,'storages')}},
  {id:'storage-domain',name:'@pair/session-metadata/product-domain',config:{backend:'json'}},
  {id:'workspace',name:'@deepseek-ai/dsh-workspace'},
  {id:'llm-pi-ai',name:providerName+'/native-dsh',config:{...config(api),sdkLocalProductText:optIn}},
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
async function versioned(ctx,api,mode){
 assert.equal(ctx.get('pairNativeSessionHost').generation,5)
 assert.equal(ctx.get('pairTextFixturePolicy'),undefined)
 if(mode==='warm'){
 const runtime=raw(ctx.get('pairCopilotRuntime'));assert(runtime)
 const {CopilotClient,RuntimeConnection}=await runtime.load()
 const sdkState=join(root,'runtime-check');await mkdir(sdkState,{recursive:true})
 const client=new CopilotClient({mode:'empty',runtime:RuntimeConnection.forInProcess({baseDirectory:sdkState}),github:{useLoggedInUser:false},observability:{logLevel:'warning'}})
 try{await client.start();const status=await client.getStatus();assert.equal(status.version,'1.0.129');assert.equal(status.protocolVersion,4);assert.equal((await client.getAuthStatus()).isAuthenticated,false)}finally{await client.stop()}
 }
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
 if(mode==='warm'){
 const request={provider:'opencode-go',model:'local-sdk-text-test',sdkSessionId:randomUUID(),hostSessionId:syntheticId(),workspaceId:stored.workspaceId,contractVersion:3}
 const lease=await service.open(request)
 try{
  assert.equal(lease.kind,'local-product-byok');assert.equal(service.owns(lease),true)
  assert.equal(lease.route.wireApi,api);assert.equal(lease.route.baseUrl,endpoint)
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
 const peer=ctx.connection.createPeer({principal:{kind:'owner'}})
 const eventAbort=new AbortController(),eventStream=await ctx.typertGateway.wireStream.open('$events',{args:{}},undefined,peer,eventAbort.signal),eventIterator=eventStream[Symbol.asyncIterator]()
 assert.equal((await eventIterator.next()).done,false);assert.equal(ctx.typertGateway.hasLiveClient(),true)
 const drain=(async()=>{while(!(await eventIterator.next()).done){}})()
 const invoke=(method,request)=>ctx.typertGateway.invoke({namespace:'session',method,args:{request},peer})
 try{
  const found=await invoke('discoverProviderPreviewText',{})
  assert.equal(found.engine,'copilot-sdk');assert.equal(found.contractVersion,8)
  await assert.rejects(invoke('discoverProviderPreviewText',{contractVersion:2}),/PAIR_SDK_LOCAL_PRODUCT_SELECTION_UNQUALIFIED/)
  const savedPath=join(root,api+'-saved.json')
  let id,firstId,recovery
  if(mode==='warm'){
    const created=await invoke('createProviderPreviewText',{provider:'opencode-go',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
    id=created.sessionId;assert(id)
    const owner=await ctx.sessionPersistence.resolveOwner(id)
    assert.equal(owner.owner.binding.engineId,'copilot-sdk')
    assert.equal(owner.owner.binding.engineContractVersion,8)
    recovery=owner.owner.binding.recoveryId
    const cap=await invoke('capabilityProviderPreviewText',{sessionId:id});assert.equal(cap.tools,false);assert.equal(cap.engine,'copilot-sdk')
    firstId=randomUUID()
    const body=await invoke('submitProviderPreviewText',{sessionId:id,requestId:firstId,text:'First synthetic hello.'})
    assert.equal(body.state,'complete');assert.equal(body.finalContent,'hello')
    const history=await invoke('historyProviderPreviewText',{sessionId:id})
    assert.equal(history.attempts.length,1);assert.equal(history.attempts[0].requestId,firstId)
    await writeFile(savedPath,JSON.stringify({id,firstId,recovery}))
    console.log('PAIR_LOCAL_SDK_ACTUAL_GATEWAY: '+api+' native create, submit, history')
  }else{
    ({id,firstId,recovery}=JSON.parse(await readFile(savedPath,'utf8')))
    assert.equal(ctx.agents.get(id),undefined)
    const owner=await ctx.sessionPersistence.resolveOwner(id)
    assert.equal(owner.owner.binding.engineId,'copilot-sdk');assert.equal(owner.owner.binding.recoveryId,recovery)
    const history=await invoke('historyProviderPreviewText',{sessionId:id})
    assert.equal(history.attempts.length,1);assert.equal(history.attempts[0].requestId,firstId);assert.equal(history.attempts[0].finalContent,'hello')
    assert.equal(ctx.agents.get(id),undefined)
    if(mode==='missing'){
      const physical=join(dsh,'sdk-copilot',id),moved=physical+'-synthetic-missing'
      await rename(physical,moved)
      try{await assert.rejects(invoke('submitProviderPreviewText',{sessionId:id,requestId:randomUUID(),text:'Do not dispatch missing state.'}),/PAIR_SDK_PRODUCT_STATE_INVALID|PAIR_COPILOT_START_AND_CLOSE_FAILED/)}finally{await rename(moved,physical)}
      console.log('PAIR_LOCAL_SDK_MISSING_STATE: '+api+' no recreate or dispatch')
    }else if(mode==='resume'){
      const requestId=randomUUID(),body=await invoke('submitProviderPreviewText',{sessionId:id,requestId,text:'Second synthetic hello.'})
      assert.equal(body.state,'complete');assert.equal(body.finalContent,'hello')
      const current=await ctx.sessionPersistence.resolveOwner(id);assert.equal(current.owner.binding.recoveryId,recovery)
      const resumed=await invoke('historyProviderPreviewText',{sessionId:id})
      assert.equal(resumed.attempts.length,2);assert.equal(resumed.attempts[0].requestId,firstId);assert.equal(resumed.attempts[1].requestId,requestId)
      console.log('PAIR_LOCAL_SDK_COLD_RESUME: '+api+' existing native Session and SDK identity')
    }else console.log('PAIR_LOCAL_SDK_COLD_READ: '+api+' native history no live Agent')
  }
 }finally{eventAbort.abort();await drain.catch(()=>{});await peer.dispose()}
}
const phase=process.argv[2]
if(phase==='activate')await activate()
else if(phase==='legacy'||phase==='dormant'||phase==='no-runtime'||phase?.includes('-')){
 let running
 try{
  const [protocol,mode]=phase.split('-')
  const api=protocol==='completions'?'openai-completions':'openai-responses'
  if(phase==='dormant'||phase==='no-runtime'){await writeCore('openai-completions',phase==='no-runtime')}
  else if(phase!=='legacy'){endpoint=process.env.PAIR_LOCAL_SDK_TEST_ENDPOINT;assert.match(endpoint,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/v1$/);await writeCore(api)}
  running=await boot()
  if(phase==='legacy')await legacy(running.ctx)
  else if(phase==='dormant'||phase==='no-runtime'){
    const ctx=running.ctx;assert.equal(ctx.get('pairCopilotRuntime'),undefined)
    const peer=ctx.connection.createPeer({principal:{kind:'owner'}})
    const invoke=(method,request)=>ctx.typertGateway.invoke({namespace:'session',method,args:{request},peer})
    try{
      if(phase==='dormant'){
        assert.equal(routeOf(ctx),undefined)
        await assert.rejects(invoke('submitProviderPreviewText',{sessionId:syntheticId(),requestId:randomUUID(),text:'not fixture text'}),/PAIR_TEXT_INVALID_REQUEST/)
      }else{
        assert.equal(routeOf(ctx).kind,'local-product-byok')
        await assert.rejects(invoke('discoverProviderPreviewText',{}),/PAIR_COPILOT_RUNTIME_UNAVAILABLE/)
      }
      console.log('PAIR_LOCAL_SDK_OPTIONAL_REFUSAL: '+phase)
    }finally{await peer.dispose()}
  }
  else await versioned(running.ctx,api,mode)
  await running.shutdown.shutdown(0)
 }catch(error){console.error(error);if(running)await running.shutdown.shutdown(1);else process.exitCode=1}
}else test('real native Gateway/Factory SDK text and independent cold resumes',async()=>{
 await stage()
 const execute=async(phase,url)=>{
  const env={...process.env,...url?{PAIR_LOCAL_SDK_TEST_ENDPOINT:url}:{}};delete env.NODE_TEST_CONTEXT
  const processChild=spawn(process.execPath,[fileURLToPath(import.meta.url),phase],{env,stdio:['ignore','pipe','pipe'],timeout:15000,killSignal:'SIGKILL'})
  let out='',err='';processChild.stdout.on('data',v=>out+=v);processChild.stderr.on('data',v=>err+=v)
  const [status]=await once(processChild,'close')
  assert.equal(status,0,out+'\n'+err);console.log(out.trim())
 }
 await execute('legacy');await execute('activate')
 const profilePath=join(dir,'package.json'),profile=JSON.parse(await readFile(profilePath,'utf8'))
 await writeFile(profilePath,JSON.stringify({...profile,dsh:{profile:{bundles:[core]}}}))
 await execute('dormant');await execute('no-runtime')
 await writeFile(profilePath,JSON.stringify(profile))
 for(const protocol of ['completions','responses']){
  const api='openai-'+protocol,requests=[]
  let serverError
  const server=createServer(async(req,res)=>{
   try{
    let raw='';for await(const part of req)raw+=part
    const body=JSON.parse(raw);assert.equal(req.headers.authorization,'Bearer '+synthetic);assert.equal(body.model,'local-sdk-text-test')
    assert.equal(req.url,protocol==='completions'?'/v1/chat/completions':'/v1/responses')
    requests.push(body)
    const nth=requests.length
    res.writeHead(200,{'content-type':'text/event-stream'})
    const item={type:'message',id:'msg_pair_'+nth,role:'assistant',content:[{type:'output_text',text:'hello',annotations:[]}]}
    const events=api==='openai-completions'?[{id:'chatcmpl_pair_'+nth,object:'chat.completion.chunk',created:1,model:body.model,choices:[{index:0,delta:{role:'assistant',content:'hello'},finish_reason:null}]},{id:'chatcmpl_pair_'+nth,object:'chat.completion.chunk',created:1,model:body.model,choices:[{index:0,delta:{},finish_reason:'stop'}]}]:[
      {type:'response.created',response:{id:'resp_pair_'+nth}},{type:'response.output_item.added',output_index:0,item:{...item,content:[]}},{type:'response.output_text.delta',output_index:0,content_index:0,item_id:item.id,delta:'hello'},
      {type:'response.output_item.done',output_index:0,item},{type:'response.completed',response:{id:'resp_pair_'+nth,status:'completed',output:[item],usage:{input_tokens:3,output_tokens:1,total_tokens:4}}}]
    for(const event of events)res.write('data: '+JSON.stringify(event)+'\n\n');res.end('data: [DONE]\n\n')
   }catch(error){serverError=error;res.writeHead(500);res.end()}
  });server.listen(0,'127.0.0.1');await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/v1'
  try{
   await execute(protocol+'-warm',url);assert.ifError(serverError);assert.equal(requests.length,1)
   assert(JSON.stringify(requests[0]).includes('First synthetic hello.'))
   await execute(protocol+'-observe',url);assert.ifError(serverError);assert.equal(requests.length,1)
   await execute(protocol+'-missing',url);assert.ifError(serverError);assert.equal(requests.length,1)
   await execute(protocol+'-resume',url);assert.ifError(serverError);assert.equal(requests.length,2)
   assert(JSON.stringify(requests[1]).includes('Second synthetic hello.'))
   console.log('PAIR_LOCAL_SDK_WIRE_COUNTS: '+api+' 1 warm + 0 cold read + 1 explicit resumed send')
  }finally{await new Promise(resolve=>server.close(resolve))}
 }
})
