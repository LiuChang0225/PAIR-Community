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
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {renderCanonicalLocalSdkProduct} from './canonical-local-sdk-runtime.mjs'

const root=await realpath(process.env.PAIR_LOCAL_SDK_TEST_ROOT), donor=await realpath(process.env.PAIR_NATIVE_HOST_DONOR), providerDonor=await realpath(process.env.PAIR_CANONICAL_PROVIDER_DONOR)
const here=dirname(fileURLToPath(import.meta.url)),src=await realpath(join(here,'../../..'))
const dsh=join(root,'dsh'),home=join(root,'home'),dir=join(dsh,'profiles/local-sdk')
const packageDir=join(root,'provider-candidate'),modules=join(dir,'node_modules')
assert.equal(process.versions.node,'24.22.3');assert.equal(process.env.HOME,home);assert.equal(process.env.DSH_HOME,dsh)
const anchor=join(dirname(src),'launcher/apps/cli/package.json'), providerName='@pair/llm-provider-canonical', core='pair-local-sdk-product-owner'
const metadata=join(donor,'.pair-host-core/session-metadata'),candidateRoot=dirname(src)
const load=async p=>import(pathToFileURL(join(donor,p,'lib/index.js')).href)
const {symbols,Context}=await load('vendor/cordis')
const {runProfile}=await import(pathToFileURL(join(candidateRoot,'launcher/apps/cli/lib/profile-boot.mjs')).href)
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
const routeFor=api=>api==='openai-completions'?'qwen-bailian':'opencode-go'
const modelConfig=id=>({id,name:'Synthetic local test',input:['text'],contextWindow:8192,maxTokens:512})
const config=api=>({sdkHostProductText:true,providers:{
  'qwen-bailian':{api:'openai-completions',apiKeyEnv:ref,baseURL:endpoint,...process.argv[2]==='completions-catalogue'?{headers:{'x-test':'synthetic'}}:{},models:[modelConfig('local-sdk-text-test'),modelConfig('local-sdk-text-alt')]},
  'opencode-go':{api:'openai-responses',apiKeyEnv:ref,baseURL:endpoint,models:[modelConfig('local-sdk-text-test')]}
}})
const catalogueOnly=process.env.PAIR_PROVIDER_CATALOGUE_ONLY==='1'
const providerEntry=catalogueOnly?'pair-local-provider-alt':'llm-pi-ai'
const choices=[{provider:'qwen-bailian',model:'local-sdk-text-test'},{provider:'qwen-bailian',model:'local-sdk-text-alt'},{provider:'opencode-go',model:'local-sdk-text-test'}]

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
 await copyFile(join(here,'sdk-host-inference.mjs'),join(packageDir,'sdk-host-inference.mjs'))
 const pkg=JSON.parse(await readFile(join(providerDonor,'package.json'),'utf8'))
 assert.equal(pkg.name,providerName);assert.equal(pkg.private,true)
 pkg.version='0.4.0-alpha.22-host.1' // new isolated source identity; never a release
 await writeFile(join(packageDir,'package.json'),JSON.stringify(pkg))
 for(const name of ['@azure','@earendil-works'])await symlink(join(providerDonor,'node_modules',name),join(packageDir,'node_modules',name),'dir')
 await symlink(join(donor,'apps/cli/node_modules/@deepseek-ai'),join(packageDir,'node_modules/@deepseek-ai'),'dir')
 const zod=await realpath(join(donor,'packages/boot/plugin-manager/node_modules/zod'))
 await symlink(zod,join(packageDir,'node_modules/zod'),'dir')
 await mkdir(join(modules,'@pair'),{recursive:true})
 await symlink(packageDir,join(modules,providerName),'dir')
 await symlink(join(candidateRoot,'metadata-candidate'),join(modules,'@pair/session-metadata'),'dir')
 await symlink(join(candidateRoot,'authority-candidate'),join(modules,'@pair/session-authority'),'dir')
 await symlink(join(candidateRoot,'factory-candidate'),join(modules,'@pair/agent-factory'),'dir')
 await mkdir(join(modules,'@deepseek-ai'),{recursive:true})
 await symlink(join(candidateRoot,'tool-fs-candidate'),join(modules,'@deepseek-ai/dsh-tool-fs'),'dir')
 await symlink(join(candidateRoot,'controller-candidate'),join(modules,'@deepseek-ai/dsh-api-session-controller'),'dir')
 await symlink(join(candidateRoot,'session-store-candidate'),join(modules,'@deepseek-ai/dsh-session-store'),'dir')
 await symlink(join(src,'plugins/copilot-kernel-runtime'),join(modules,'@pair/copilot-kernel-runtime'),'dir')
 const c=join(modules,core);await mkdir(c)
 await writeFile(join(c,'package.json'),JSON.stringify({name:core,version:'1.0.0',dsh:{bundle:{patch:'./cordis.patch.yml'}}}))
 await writeCore('openai-completions')
 const deps={'@deepseek-ai/dsh-tool-fs':'0.4.0-rc.1',[core]:'1.0.0',[providerName]:pkg.version,'@pair/session-metadata':'0.1.0','@pair/session-authority':'0.1.0','@pair/agent-factory':'0.1.0-alpha.2','@deepseek-ai/dsh-api-session-controller':'0.4.0-rc.1','@deepseek-ai/dsh-session-store':'0.4.0-rc.1','@pair/copilot-kernel-runtime':'0.1.0-alpha.2'}
 await writeFile(join(dir,'package.json'),JSON.stringify({name:'local-sdk-product-owner',private:true,dependencies:deps,dsh:{profile:{bundles:catalogueOnly?[core]:[core,'@pair/copilot-kernel-runtime']}}}))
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
  ...process.argv[2]==='completions-tool'?[{id:'fs-sandbox',name:'@deepseek-ai/dsh-fs-sandbox',config:{cwd:join(root,'workspace')}},{id:'working-directory',name:'@deepseek-ai/dsh-working-directory',config:{defaultDirectory:join(root,'workspace')}}]:[],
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
  {id:'agent-default-model',name:'@deepseek-ai/dsh-agent-default-model',config:{provider:routeFor(api),model:'local-sdk-text-test'}},
  {id:'system-prompt',name:'@deepseek-ai/dsh-system-prompt'},
  {id:'tools',name:'@deepseek-ai/dsh-tools'},
  {id:'tool-registry-native',name:'@deepseek-ai/dsh-tool-registry-native'},
  {id:'agent-preset-registry',name:'@deepseek-ai/dsh-agent-preset-registry',config:{default:'local-sdk'}},
  {id:'local-sdk-preset',name:'@deepseek-ai/dsh-agent-preset',config:{id:'local-sdk',plugins:[{id:'persona',name:'@deepseek-ai/dsh-persona',config:{prefix:'Answer short synthetic test questions.'}},...process.argv[2]==='completions-tool'?[{id:'tool-fs',name:'@deepseek-ai/dsh-tool-fs',config:{read:true,readImage:false,write:true,edit:true,applyPatch:false}}]:[]]}},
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
  {id:providerEntry,name:providerName+'/native-dsh',config:{...config(api),sdkHostProductText:optIn}},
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
 assert.equal(routeOf(ctx).kind,'host-product')
 assert.deepEqual(await routeOf(ctx).discover(),{kind:'host-product',models:choices,tools:false})
 if(catalogueOnly){assert.equal(ctx.get('pairCopilotRuntime'),undefined);const rows=ctx.llm.listConfigurableProviders().filter(r=>choices.some(c=>c.provider===r.provider));assert.equal(rows.length,2);assert(rows.every(r=>r.settingsNs===providerEntry))}
 const peer=ctx.connection.createPeer({principal:{kind:'owner'}})
 try{await assert.rejects(ctx.typertGateway.invoke({namespace:'session',method:'discoverProviderPreviewText',args:{request:{}},peer}),/PAIR_TEXT_OWNER_UNAVAILABLE/)}finally{await peer.dispose()}
 const work=join(root,'workspace');await mkdir(work)
 const workspace=await ctx.workspaceRegistry.create(work),id=syntheticId()
 const writer=await ctx.sessionPersistence.create(buildSessionHeader(id))
 try{await writer.append([{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}}]);await writer.flush()}finally{await writer.close()}
 await workspace.attachSession(id)
 const snapshot=await ctx.sessionPersistence.stat(id)
 assert(snapshot.location.path.endsWith('.jsonl.zstd'))
 await writeFile(join(root,'legacy.json'),JSON.stringify({id,path:snapshot.location.path,digest:sha(await readFile(snapshot.location.path)),workspaceId:workspace.id}))
 console.log('PAIR_LOCAL_SDK_V4: ordinary owner retained, provider metadata visible, SDK product discovery refused')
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
 assert.equal(service.kind,'host-product')
 assert.deepEqual(await service.discover(),{kind:'host-product',models:mode==='catalogue'?[choices[2]]:choices,tools:false})
 if(mode==='warm'){
 const request={provider:routeFor(api),model:'local-sdk-text-test',sdkSessionId:randomUUID(),hostSessionId:syntheticId(),workspaceId:stored.workspaceId,contractVersion:3}
 const lease=await service.open(request)
 try{
  assert.equal(lease.kind,'host-product');assert.equal(service.owns(lease),true)
  assert.equal(lease.route.wireApi,'host-native');assert.equal(lease.route.baseUrl,'https://pair.invalid/v1')
  assert(!JSON.stringify(lease.route).includes(synthetic));assert.equal(lease.route.wireModel,'local-sdk-text-test')
  await lease.assertUsable()
  assert.equal('getBearerToken' in lease,false)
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
 const firstFrame=await eventIterator.next();assert.equal(firstFrame.done,false);assert.equal(ctx.typertGateway.hasLiveClient(),true)
 let approvalCount=0,approvalOutcome='allowed-once'
 const drain=(async()=>{for(;;){
  const event=await eventIterator.next();if(event.done)return
  const frame=event.value
  if(frame.type==='waterfall'&&frame.event==='approval/request'){
   assert.equal(mode,'tool');assert.equal(frame.request.toolName,'read');approvalCount++
   const endpoint='$events/result',args={clientId:firstFrame.value.clientId,eventId:frame.eventId,outcome:{kind:'result',value:approvalOutcome}}
   const response=await ctx.connection.createSharedFetchHandler('/api').fetch(new Request('http://127.0.0.1/api/'+endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'client-request',rpcId:randomUUID(),method:endpoint,payload:{args}})}),peer)
   const payload=await response.json();assert.equal(payload.result?.ok,true,JSON.stringify(payload))
  }
 }})()
 const invoke=(method,request)=>ctx.typertGateway.invoke({namespace:'session',method,args:{request},peer})
 try{
  if(mode==='catalogue'){
   const found=await invoke('discoverProviderPreviewText',{});assert.deepEqual(found.models,[choices[2]])
   await assert.rejects(invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-test',workspaceId:stored.workspaceId}),/PAIR_SDK_LOCAL_PRODUCT_PROFILE_UNQUALIFIED/)
   console.log('PAIR_NATIVE_HOST_MIXED_CATALOGUE: valid route remains listed, unsupported route refuses before dispatch')
   return
  }
  if(mode==='tool'){
   const toolName='read',toolResult='Synthetic card content 42'
   await writeFile(join(root,'workspace','synthetic-card.txt'),toolResult)
   let executions=0
   // The actual native tool-fs plugin is mounted in the selected Agent preset;
   // no alternate file reader or tool definition is registered here.
   const observed=ctx.on('fs/observed',(_target,_result,exec)=>{if(exec.name===toolName)executions++})
   const policy=ctx.on('tools/pre-execute',async(exec,next)=>{const decision=await next();return exec.name===toolName&&decision.kind==='allow'?{kind:'ask',reason:'Approve synthetic file read'}:decision})
   try{
    const created=await invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
    const agent=ctx.agents.get(created.sessionId);assert(agent)
    const definition=ctx.tools.getRegistration(toolName,agent);assert(definition);assert.equal(definition,ctx.tools.get(toolName,agent));assert(ctx.tools.getAll(agent).includes(definition));assert.equal(Reflect.getOwnPropertyDescriptor(definition,Symbol.for('@pair/native-sdk-text-tool/v1'))?.value,true)
    const write=ctx.tools.getRegistration('write',agent);assert(write&&ctx.tools.getAll(agent).includes(write));assert.equal(Reflect.getOwnPropertyDescriptor(write,Symbol.for('@pair/native-sdk-text-tool/v1')),undefined)
    console.log('PAIR_NATIVE_HOST_TOOL_OWNER_MARK: native read exact owner definition selected, unmarked write is present but never declared')

    const outcome=await invoke('submitProviderPreviewText',{sessionId:created.sessionId,requestId:randomUUID(),text:'Native synthetic tool request.'})
    assert.equal(outcome.state,'complete',JSON.stringify(outcome));assert.equal(outcome.finalContent,'hello');assert.equal(executions,1);assert.equal(approvalCount,1)
    const view=await ctx.sessionPersistence.readBoundNativeProjection(created.sessionId)
    assert.equal(view.events.filter(e=>e.type==='tool/call').length,1)
    assert.equal(view.events.filter(e=>e.type==='tool/result').length,1);assert(view.events.find(e=>e.type==='tool/result').data.message.content[0].text.includes(toolResult))
    assert.equal(view.events.find(e=>e.type==='approval/decided')?.data.outcome,'allowed-once')
    assert(view.receipts.at(-1).entries.some(e=>e.kind==='tool-result-observed'))
    assert.equal(view.receipts.at(-1).decision.status,'complete')
    console.log('PAIR_NATIVE_HOST_TOOL_APPROVED: exact native body once, durable approval and result, same SDK second model step')
    // Directly exercise the real bound V5 owner's Provider ingress, not the
    // transport codec alone. Malformed SDK history must fail before dispatch.
    const nativeOwner=await ctx.sessionPersistence.resolveOwner(created.sessionId)
    const rejectLease=await service.open({provider:'qwen-bailian',model:'local-sdk-text-test',sdkSessionId:nativeOwner.owner.binding.recoveryId,hostSessionId:created.sessionId,workspaceId:stored.workspaceId,contractVersion:3})
    const leave=rejectLease.beginNativeRequest(),expected=Object.freeze({name:definition.name,description:definition.description,parameters:structuredClone(definition.parameters)})
    let assertedHistory=0
    const authority={declarations:Object.freeze([expected]),async assertHistory(){assertedHistory++;throw Error('Unexpected malformed history admission')}}
    const request=(content,calls)=>new Request('https://pair.invalid/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'pair-model',stream:true,stream_options:{include_usage:true},tools:[{type:'function',function:expected}],messages:[{role:'user',content:'Synthetic invalid history'},{role:'assistant',content,tool_calls:calls},...calls.map(c=>({role:'tool',tool_call_id:c.id,content:'Synthetic card content 42'}))]})})
    const one={id:'call_native_card',type:'function',function:{name:'read',arguments:'{"file_path":"synthetic-card.txt"}'}}
    try{
      await assert.rejects(rejectLease.infer(request('unreceipted text',[one]),undefined,authority),/PAIR_SDK_HOST_TOOL_HISTORY_INVALID/)
      await assert.rejects(rejectLease.infer(request(null,[one,{...one,id:'call_native_second'}]),undefined,authority),/PAIR_SDK_HOST_TOOL_HISTORY_INVALID/)
      assert.equal(assertedHistory,0)
    }finally{leave();rejectLease.close()}
    console.log('PAIR_NATIVE_HOST_TOOL_HISTORY_NEGATIVES: real V5 bound Provider refuses mixed text and parallel grouping before stream')

    approvalOutcome='rejected'
    const denied=await invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
    const deniedResult=await invoke('submitProviderPreviewText',{sessionId:denied.sessionId,requestId:randomUUID(),text:'Reject Native synthetic tool request.'})
    assert.notEqual(deniedResult.state,'complete');assert.equal(executions,1);assert.equal(approvalCount,2)
    const deniedView=await ctx.sessionPersistence.readBoundNativeProjection(denied.sessionId)
    assert.equal(deniedView.events.find(e=>e.type==='approval/decided')?.data.outcome,'rejected')
    assert(!deniedView.receipts.at(-1).entries.some(e=>e.kind==='tool-result-observed'||e.kind==='terminal-committed'))
    console.log('PAIR_NATIVE_HOST_TOOL_REJECTED: native body not run, no continuation')
    approvalOutcome='allowed-once'
    const missing=await invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
    const missingResult=await invoke('submitProviderPreviewText',{sessionId:missing.sessionId,requestId:randomUUID(),text:'Missing Native synthetic tool request.'})
    assert.equal(missingResult.state,'complete',JSON.stringify(missingResult));assert.equal(missingResult.finalContent,'hello');assert.equal(approvalCount,3)
    const missingView=await ctx.sessionPersistence.readBoundNativeProjection(missing.sessionId)
    const err=missingView.events.find(e=>e.type==='tool/result')
    assert.equal(err.data.message.isError,true);assert.equal(err.data.error.code,'FS_NOT_FOUND')
    assert(missingView.receipts.at(-1).entries.some(e=>e.kind==='tool-error-receipt'&&e.errorCode==='FS_NOT_FOUND'))
    assert(missingView.receipts.at(-1).entries.some(e=>e.kind==='tool-error-observed'&&e.errorCode==='FS_NOT_FOUND'))
    assert.equal(missingView.receipts.at(-1).decision.status,'complete')
    console.log('PAIR_NATIVE_HOST_TOOL_MISSING: actual builtin FS_NOT_FOUND receipt, same SDK resumes once')
    const unsupported=await invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
    const unsupportedResult=await invoke('submitProviderPreviewText',{sessionId:unsupported.sessionId,requestId:randomUUID(),text:'Unsupported Native synthetic tool request.'})
    assert.notEqual(unsupportedResult.state,'complete')
    const unsupportedView=await ctx.sessionPersistence.readBoundNativeProjection(unsupported.sessionId)
    assert(!unsupportedView.receipts.at(-1).entries.some(e=>e.kind==='tool-error-receipt'||e.kind==='tool-error-observed'||e.kind==='terminal-committed'))
    console.log('PAIR_NATIVE_HOST_TOOL_UNSUPPORTED_ERROR: invalid native read arguments, no continuation')



   }finally{await observed();await policy()}
   return
  }
  const found=await invoke('discoverProviderPreviewText',{})
  assert.equal(found.engine,'copilot-sdk');assert.equal(found.contractVersion,8);assert.equal(found.kind,'host-product');assert.deepEqual(found.models,choices);assert.equal(found.tools,false)
  await assert.rejects(invoke('createProviderPreviewText',{provider:'unknown-synthetic',model:'local-sdk-text-test',workspaceId:stored.workspaceId}),/PAIR_SDK_LOCAL_PRODUCT_SELECTION_UNQUALIFIED/)
  await assert.rejects(invoke('discoverProviderPreviewText',{contractVersion:2}),/PAIR_SDK_LOCAL_PRODUCT_SELECTION_UNQUALIFIED/)
  const savedPath=join(root,api+'-saved.json')
  let id,firstId,recovery
  if(mode==='warm'){
    const created=await invoke('createProviderPreviewText',{provider:routeFor(api),model:'local-sdk-text-test',workspaceId:stored.workspaceId})
    id=created.sessionId;assert(id)
    const owner=await ctx.sessionPersistence.resolveOwner(id)
    assert.equal(owner.owner.binding.engineId,'copilot-sdk')
    assert.equal(owner.owner.binding.engineContractVersion,8);assert.equal(owner.owner.binding.routeRef.wireApi,'host-native');assert.equal(owner.owner.binding.routeRef.provider,routeFor(api))
    recovery=owner.owner.binding.recoveryId
    const cap=await invoke('capabilityProviderPreviewText',{sessionId:id});assert.equal(cap.tools,false);assert.equal(cap.hostProduct,true);assert.equal(cap.engine,'copilot-sdk')
    firstId=randomUUID()
    const body=await invoke('submitProviderPreviewText',{sessionId:id,requestId:firstId,text:'First synthetic hello.'})
    assert.equal(body.state,'complete');assert.equal(body.finalContent,'hello')
    const history=await invoke('historyProviderPreviewText',{sessionId:id})
    assert.equal(history.attempts.length,1);assert.equal(history.attempts[0].requestId,firstId)
    await writeFile(savedPath,JSON.stringify({id,firstId,recovery}))
    if(api==='openai-completions'){
      // Exact same configured host selects another saved Provider and a
      // second model from the original catalogue, without a new kernel.
      const other=await invoke('createProviderPreviewText',{provider:'opencode-go',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
      const otherResult=await invoke('submitProviderPreviewText',{sessionId:other.sessionId,requestId:randomUUID(),text:'Alternate provider hello.'})
      assert.equal(otherResult.finalContent,'hello')
      const alternate=await invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-alt',workspaceId:stored.workspaceId})
      const alternateResult=await invoke('submitProviderPreviewText',{sessionId:alternate.sessionId,requestId:randomUUID(),text:'Alternate model hello.'})
      assert.equal(alternateResult.finalContent,'hello')
      console.log('PAIR_LOCAL_SDK_MULTI_SELECT: same 3-choice profile 2 actual providers and second model')
      const cancelled=await invoke('createProviderPreviewText',{provider:'qwen-bailian',model:'local-sdk-text-test',workspaceId:stored.workspaceId})
      const cancelId=randomUUID(),pending=invoke('submitProviderPreviewText',{sessionId:cancelled.sessionId,requestId:cancelId,text:'Cancel synthetic stream.'})
      const settled=pending.then(value=>({value}),error=>({error}))
      const deadline=Date.now()+4000
      while(!(await readFile(join(root,'cancel-first-frame')).catch(()=>undefined))){if(Date.now()>deadline)throw Error('PAIR_CANCEL_TEST_FIRST_FRAME_MISSING');await sleep(15)}
      assert.deepEqual(await invoke('cancelProviderPreviewText',{sessionId:cancelled.sessionId,requestId:cancelId}),{requested:true})
      const outcome=await settled;assert(outcome.error||outcome.value?.state==='unresolved')
      const cancelledHistory=await invoke('historyProviderPreviewText',{sessionId:cancelled.sessionId})
      assert(cancelledHistory.attempts.every(a=>a.state!=='complete'))
      console.log('PAIR_LOCAL_SDK_CANCEL: actual gateway pending streamed request cancelled without completion')

    }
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
        assert.equal(routeOf(ctx).kind,'host-product')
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
 await execute('legacy');if(catalogueOnly)return;await execute('activate')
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
    const body=JSON.parse(raw);assert.equal(req.headers.authorization,'Bearer '+synthetic);assert(['local-sdk-text-test','local-sdk-text-alt'].includes(body.model))
    assert(['/v1/chat/completions','/v1/responses'].includes(req.url))
    requests.push({path:req.url,body})
    const nth=requests.length
    res.writeHead(200,{'content-type':'text/event-stream'})
    const item={type:'message',id:'msg_pair_'+nth,role:'assistant',content:[{type:'output_text',text:'hello',annotations:[]}]}
    const events=req.url==='/v1/chat/completions'?[{id:'chatcmpl_pair_'+nth,object:'chat.completion.chunk',created:1,model:body.model,choices:[{index:0,delta:{role:'assistant',content:'hello'},finish_reason:null}]},{id:'chatcmpl_pair_'+nth,object:'chat.completion.chunk',created:1,model:body.model,choices:[{index:0,delta:{},finish_reason:'stop'}]}]:[
      {type:'response.created',response:{id:'resp_pair_'+nth}},{type:'response.output_item.added',output_index:0,item:{...item,content:[]}},{type:'response.output_text.delta',output_index:0,content_index:0,item_id:item.id,delta:'hello'},
      {type:'response.output_item.done',output_index:0,item},{type:'response.completed',response:{id:'resp_pair_'+nth,status:'completed',output:[item],usage:{input_tokens:3,output_tokens:1,total_tokens:4}}}]
    if(JSON.stringify(body).includes('Native synthetic tool request.')){
     assert.equal(req.url,'/v1/chat/completions');assert.equal(body.tools?.length,1);assert.equal(body.tools[0].function.name,'read')
     const result=body.messages.find(m=>m.role==='tool')
     if(!result){
      const id='chatcmpl_tool_'+nth,c={id,object:'chat.completion.chunk',created:1,model:body.model}
      res.write('data: '+JSON.stringify({...c,choices:[{index:0,delta:{role:'assistant',tool_calls:[{index:0,id:'call_native_card',type:'function',function:{name:'read',arguments:JSON.stringify({file_path:JSON.stringify(body).includes('Missing Native synthetic tool request.')?'missing-synthetic-card.txt':'synthetic-card.txt',...JSON.stringify(body).includes('Unsupported Native synthetic tool request.')?{offset:0}:{}})}}]},finish_reason:null}]})+'\n\n')
      res.write('data: '+JSON.stringify({...c,choices:[{index:0,delta:{},finish_reason:'tool_calls'}]})+'\n\n')
      res.end('data: [DONE]\n\n');return
     }
     assert.equal(result.tool_call_id,'call_native_card');if(JSON.stringify(body).includes('Missing Native synthetic tool request.'))assert(result.content.includes('FS_NOT_FOUND')||result.content.includes('missing-synthetic-card.txt'));else assert(result.content.includes('Synthetic card content 42'))
    }
    if(JSON.stringify(body).includes('Cancel synthetic stream.')){
      res.write('data: '+JSON.stringify(events[0])+'\n\n')
      await writeFile(join(root,'cancel-first-frame'),'sent')
      res.once('close',()=>{void writeFile(join(root,'cancel-provider-close'),'closed')})
      return
    }
    for(const event of events)res.write('data: '+JSON.stringify(event)+'\n\n');res.end('data: [DONE]\n\n')
   }catch(error){serverError=error;res.writeHead(500);res.end()}
  });server.listen(0,'127.0.0.1');await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/v1'
  try{
   const warmCount=protocol==='completions'?4:1
   await execute(protocol+'-warm',url);assert.ifError(serverError);assert.equal(requests.length,warmCount)
   if(protocol==='completions'){assert.deepEqual(requests.map(r=>r.path),['/v1/chat/completions','/v1/responses','/v1/chat/completions','/v1/chat/completions']);assert.equal(requests[2].body.model,'local-sdk-text-alt');assert.equal(await readFile(join(root,'cancel-provider-close'),'utf8'),'closed')}
   assert(JSON.stringify(requests[0]).includes('First synthetic hello.'))
   await execute(protocol+'-observe',url);assert.ifError(serverError);assert.equal(requests.length,warmCount)
   await execute(protocol+'-missing',url);assert.ifError(serverError);assert.equal(requests.length,warmCount)
   await execute(protocol+'-resume',url);assert.ifError(serverError);assert.equal(requests.length,warmCount+1)
   assert(JSON.stringify(requests.at(-1)).includes('Second synthetic hello.'))
   console.log('PAIR_LOCAL_SDK_WIRE_COUNTS: '+api+' '+warmCount+' explicit warm + 0 cold read + 1 explicit resumed send')
   if(protocol==='completions'){
    const before=requests.length;await execute('completions-tool',url);assert.ifError(serverError)
    assert.equal(requests.length,before+6);await execute('completions-catalogue',url);assert.equal(requests.length,before+6)
   }
  }finally{await new Promise(resolve=>server.close(resolve))}
 }
})
