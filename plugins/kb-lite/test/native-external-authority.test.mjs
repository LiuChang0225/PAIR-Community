import test from 'node:test'
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { mkdtemp,realpath,mkdir,rm,access } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createRegistry } from '../core/registry.mjs'
import { createLiteService } from '../host/lite-service.mjs'
import { createNativePersonalAuthority } from '../host/native-personal-authority.mjs'
import { createNativeExternalAuthority } from '../host/native-external-authority.mjs'
import { spawnScopedExternalMcp } from '../host/external-mcp.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const enabled={skip:!python||!upstream||!['linux','darwin'].includes(process.platform),timeout:120000}
const v=d=>({docId:d.docId,versionId:d.versionId}),ref=d=>({...v(d),anchorId:'l-1-2'})
const hash=x=>createHash('sha256').update(x).digest('hex')
const note=(title,r,text)=>['---','title: '+title,'type: concept','description: '+title,'status: stable','generated:','  by: "native-owner-fixture"','  at: "2026-12-25T00:00:00Z"','sources:',
  '  - id: source','    resource: "/raw/'+r.docId+'/'+r.versionId+'.md"','x-pair-evidence:','  - docId: '+r.docId,'    versionId: '+r.versionId,'    anchorId: '+r.anchorId,'---','','# '+title,'',text,''].join('\n')
function nativeFixture(){
  const session={header:{origin:'user'}},workspace={id:'workspace-qa',title:'Synthetic native workspace',sessionIds:['session-qa']}
  const agent={id:'session-qa',session},listeners=new Map()
  const ctx={sessions:{get:id=>id==='session-qa'?session:null},agents:{get:id=>id==='session-qa'?agent:null},
    workspaceRegistry:{get:id=>id===workspace.id?workspace:null,list:()=>[workspace],archivedSessionIds:[]},
    webServer:{getOrigin:()=> 'http://127.0.0.1:49101'},
    on(event,fn){const set=listeners.get(event)??new Set();set.add(fn);listeners.set(event,set);return()=>set.delete(fn)}}
  const peerLife=new AbortController(),peer={principal:{kind:'owner'},interactions:'answer',ctx:{},signal:peerLife.signal}
  return {ctx,peer,peerLife,agent,workspace,emit:(event,...args)=>{for(const fn of listeners.get(event)??[])fn(...args)}}
}
test('a labelled native query/check restricts KB candidate writes only for its committed companion turn',async()=>{
 const {ctx,peer,agent,emit}=nativeFixture(),auth=createNativePersonalAuthority(ctx,{personalMode:true})
 try{
  const {scope}=await auth.bind(peer,{sessionId:agent.id}),event=(type,data,surfaceOp)=>emit('session/event',agent.session,{type,data,surfaceOp})
  const msg=(text,kind='user')=>event('user/message',{role:'user',source:{kind},content:[{type:'text',text}]},'append')
  // Normal PAIR sessions don't opt into companion task UI.
  event('turn/start',{turn:1});msg('【知识库只读查询】\nQ');assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,undefined)
  auth.observePanelSession(peer,scope)
  event('turn/start',{turn:2});msg('【知识库只读查询】\nR','runtime-context');assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,undefined)
  msg('Only quoting 【知识库只读查询】\nR');assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,undefined)
  msg('【知识库只读核查】\nEdited after staging');assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,true)
  msg('steered followup');assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,true)
  assert.equal(auth.resolveUiScope(peer).kbReadOnlyTurn,undefined)
  auth.unbind(peer);const adopt=await auth.bind(peer,{sessionId:agent.id});auth.observePanelSession(peer,adopt.scope);assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,true)
  event('turn/start',{turn:3});msg('Please explicitly propose a new draft');assert.equal(auth.resolveAgentScope(agent).kbReadOnlyTurn,undefined)
 }finally{auth.close()}
})
function client(transport){
  const read=createInterface({input:transport.stdout,crlfDelay:Infinity}),waiting=new Map();let seq=0
  read.on('line',line=>{const x=JSON.parse(line),p=waiting.get(x.id);if(p){waiting.delete(x.id);clearTimeout(p.timer);p.ok(x)}})
  void transport.exited.then(()=>{for(const [i,p] of waiting){waiting.delete(i);clearTimeout(p.timer);p.fail(Error('closed'))}})
  function req(method,params={}){return new Promise((ok,fail)=>{const id=++seq,timer=setTimeout(()=>{waiting.delete(id);fail(Error('stdio timeout'))},15000);waiting.set(id,{timer,ok,fail});transport.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',e=>{if(e){clearTimeout(timer);waiting.delete(id);fail(e)}})})}
  return {req,async start(){assert.equal((await req('initialize',{protocolVersion:'2025-06-18',clientInfo:{name:'synthetic-external-native-owner-client',version:'1'},capabilities:{}})).result.protocolVersion,'2025-06-18');transport.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');return req('tools/list')},
    async call(name,args={}){const r=await req('tools/call',{name,arguments:args});assert.ok(r.result,JSON.stringify(r));return r.result},
    close:async()=>{await transport.close();read.close()}}
}
const payload=r=>{assert.notEqual(r.isError,true,JSON.stringify(r));return r.structuredContent??JSON.parse(r.content[0].text)}
const denied=r=>assert.equal(r.isError,true,JSON.stringify(r))
const wait=async(fn,ms=5000)=>{const end=Date.now()+ms;for(;;){if(await fn())return;if(Date.now()>end)throw Error('fixture timeout');await new Promise(r=>setTimeout(r,20))}}
test('Native external owner grant defaults disabled and requires actual native task authority',()=>{
 const {ctx,peer}=nativeFixture(),b=createNativePersonalAuthority(ctx,{personalMode:true})
 const auth=createNativeExternalAuthority(b)
 assert.equal(auth.statusExternal(peer).supported,false)
 assert.equal(auth.statusExternal(peer).buildSupported,false)
 assert.equal(auth.statusExternal(peer).taskBound,false)
 return auth.close()
})
test('Actual native personal membership + Lite service/Core/KC issue one read-only actor for exact selected versions; private stdio query/cite, revoke/scope change do not widen native lease',enabled,async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-native-external-owner-'))),dataRoot=join(root,'data'),jobs=join(root,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const {ctx,peer,peerLife,agent,workspace}=nativeFixture()
 const base=createNativePersonalAuthority(ctx,{personalMode:true})
 const captured=[],transports=[]
 // Only the transport offer is injected in the Cloud test (normal UDS was
 // unavailable there). Real allocator, real base native membership, actual
 // Core/native service and actual inherited-IPC stdio child are exercised.
 const authority=createNativeExternalAuthority(base,{qualified:true,monitorMs:100,grantTtlMs:60000,
  offerConnection:async config=>{
    captured.push(config)
    // The same mandatory preflight native connector calls before offering.
    const g=config.grant;assert.equal(await config.validateGrant({...g,peer:config.peer,agent:config.agent,toolName:'initialize',phase:'before',signal:g.signal}),true)
    const transport=spawnScopedExternalMcp(config);transports.push(transport)
    const descriptorPath=join(root,'fixture-invitation-'+captured.length+'.json') // synthetic; not a usable normal command
    return {descriptorPath,commandConfig:{command:process.execPath,args:[fileURLToPath(new URL('../scripts/lite-mcp-connect.mjs',import.meta.url)),descriptorPath]},claimBy:Date.now()+30000,close:transport.close,
      exited:transport.exited.then(()=>({cleanupOk:true,accepted:false}))}
  }})
 const registry=await createRegistry({dataRoot,python,upstream}),bound=[]
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,
  platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{documentBinding:true,listAvailableDocuments:true},
  resolveUiScope:p=>authority.resolveUiScope(p),resolveAgentScope:a=>authority.resolveAgentScope(a),authorizeSourceRead:x=>authority.authorizeSourceRead(x),
  authorizeExternalAgent:x=>authority.authorizeExternalAgent(x),isKnownExternalActor:x=>authority.isKnownExternalActor(x),externalMcpQualified:true,humanCapabilities:x=>authority.humanCapabilities(x),humanApproval:x=>authority.authorizeHumanApproval(x),
  requestAgentBuild:async({draftId,bindAgent,internalAuthority,signal})=>{authority.bindCompileAgent(internalAuthority,agent,draftId,signal);await bindAgent(agent);bound.push(draftId)}})
 const clients=[]
 t.after(async()=>{for(const c of clients)await c.close();await authority.close();await service.close();peerLife.abort();await rm(root,{recursive:true,force:true})})
 await authority.bind(peer,{sessionId:'session-qa'})
 const native=authority.resolveUiScope(peer)
 assert.equal(native.project,workspace.id);assert.equal(native.task,'session-qa')
 let state=await service.create(peer,{label:'Native owner QA',templateId:'general-v1'}),vaultId=state.selectedVaultId
 const textA=Buffer.from('Alpha fixture\nAlpha calibration 4.75 mm.\n')
 const a=await service.importDocument(peer,{fileName:'alpha.md',bytes:textA}),b=await service.importDocument(peer,{fileName:'bravo.md',bytes:Buffer.from('Bravo fixture\nBeta calibration 8 mm.\n')})
 const seed=await service.prepare(peer,{docVersions:[v(a),v(b)]});await wait(()=>bound.includes(seed.draftId))
 await service.agentCall(agent,'pair_kb_lite_submit_draft',{draftId:seed.draftId,pages:[
  {path:'wiki/concepts/alpha.md',markdown:note('Alpha calibration',ref(a),'Alpha calibration 4.75 mm.')},
  {path:'wiki/concepts/bravo.md',markdown:note('Beta calibration',ref(b),'Beta calibration 8 mm.')} ]})
 const p=await service.preview(peer,{draftId:seed.draftId});assert.ok(p.canApprove,JSON.stringify(p.findings))
 assert.ok((await service.approve(peer,{draftId:seed.draftId,reviewDigest:p.reviewDigest})).committed)
 state=await service.state(peer)
 const choice=(st,docs=st.effectiveDocVersions)=>({confirmed:true,purpose:'read',ifScope:st.scope,expectedVaultId:st.selectedVaultId,expectedSnapshotId:st.vault.snapshotId,docVersions:docs})
 // Whole-library native management is not an explicit external doc selection.
 await assert.rejects(authority.issueExternalConnection(peer,choice(state,[v(a)]),service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 assert.equal(captured.length,0)
 await service.selectDocuments(peer,{mode:'documents',docVersions:[v(a)],ifScope:state.scope,expectedVaultId:vaultId})
 state=await service.state(peer)
 assert.equal(authority.statusExternal(peer).taskBound,true)
 assert.equal(authority.statusExternal(peer).buildSupported,false)
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),purpose:'build',expectedTemplateId:state.vault.template.templateId,expectedTemplateVersion:state.vault.template.version},service),{code:'EXTERNAL_BUILD_UNQUALIFIED'})
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),confirmed:false},service),{code:'EXTERNAL_CONFIRMATION_REQUIRED'})
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),purpose:'propose'},service),{code:'EXTERNAL_CONFIRMATION_REQUIRED'})
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),expectedSnapshotId:'different-snapshot'},service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 await assert.rejects(authority.issueExternalConnection(peer,choice(state,[v(a),v(b)]),service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 await assert.rejects(authority.issueExternalConnection({principal:{kind:'owner'}},choice(state),service),{code:'EXTERNAL_SCOPE_REQUIRED'})
 const issued=await authority.issueExternalConnection(peer,choice(state),service)
 assert.equal(issued.purpose,'read');assert.equal(issued.status,'offered');assert.equal(issued.accepted,false)
 assert.deepEqual(Object.keys(issued).sort(),['accepted','claimBy','commandConfig','expiresAt','grantId','purpose','status'])
 assert.equal(captured.length,1)
 const external=captured[0].agent,grant=captured[0].grant
 assert.notEqual(external,agent);assert.equal(authority.isKnownExternalActor(external),true);assert.equal(authority.isExternalActor(external,native),true)
 assert.equal(authority.resolveAgentScope(external).signal,native.signal)
 assert.equal(authority.authorizeExternalAgent({agent:external,peer,grantId:grant.grantId}),false)
 assert.equal(grant.rights.prepare,false);assert.equal(grant.rights.import,false);assert.equal(grant.rights.draft,false)
 await assert.rejects(authority.issueExternalConnection(peer,choice(state),service),{code:'EXTERNAL_CONNECTION_ACTIVE'})
 const c=client(transports[0]);clients.push(c)
 const tools=(await c.start()).result.tools.map(x=>x.name)
 assert.deepEqual(tools.sort(),['kc_get_graph_summary','kc_lint_vault','kc_list_notes','kc_query_vault','kc_read_note','pair_kb_lite_evidence','pair_kb_lite_scope'])
 assert.equal(authority.statusExternal(peer).active.accepted,true)
 const indexResource=(await c.req('resources/list')).result.resources[0];assert.equal(indexResource.uri,'okf://vault/index.md')
 const index=(await c.req('resources/read',{uri:indexResource.uri})).result.contents[0];assert.match(index.text,/alpha/);assert.doesNotMatch(index.text,/bravo/)
 assert.deepEqual(payload(await c.call('pair_kb_lite_scope')).docVersions,[v(a)])
 assert.ok(payload(await c.call('kc_query_vault',{query:'Alpha calibration'})).results.some(x=>(x.path??x.rel_path).includes('alpha.md')))
 assert.equal(payload(await c.call('kc_query_vault',{query:'Beta'})).results.length,0)
 assert.deepEqual(payload(await c.call('kc_list_notes')).notes.filter(n=>n.path.startsWith('wiki/')).map(n=>n.path),['wiki/concepts/alpha.md'])
 assert.match(payload(await c.call('pair_kb_lite_evidence',ref(a))).snippet,/4\.75 mm/)
 assert.equal(payload(await c.call('pair_kb_lite_evidence',ref(a))).sourceSha256,hash(textA))
 denied(await c.call('pair_kb_lite_prepare_draft',{}))
 assert.deepEqual(await authority.revokeExternalConnection(peer,{grantId:'unrelated'}),{revoked:false})
 const revoked=await authority.revokeExternalConnection(peer,{grantId:issued.grantId});assert.equal(revoked.revoked,true);assert.equal(revoked.cleanupOk,true);assert.equal(revoked.accepted,true)
 await transports[0].exited;assert.equal(authority.resolveAgentScope(external),null)
 assert.equal(authority.isKnownExternalActor(external),true);assert.equal(authority.resolveUiScope(peer).signal,native.signal)
 await assert.rejects(service.agentCall(external,'kc_list_notes',{}),{code:'SCOPE_REQUIRED'})
 assert.deepEqual((await service.state(peer)).effectiveDocVersions,[v(a)])
 assert.equal(authority.statusExternal(peer).lastReceipt.status,'revoked')
 // A second explicitly clicked invitation cannot follow new UI doc selection,
 // even when unused. Monitor uses actual lightweight native scope stamps.
 state=await service.state(peer)
 const second=await authority.issueExternalConnection(peer,choice(state),service);assert.equal(second.status,'offered')
 await service.selectDocuments(peer,{mode:'documents',docVersions:[v(b)],ifScope:state.scope,expectedVaultId:vaultId})
 await transports[1].exited
 await wait(()=>authority.statusExternal(peer).active===null)
 state=await service.state(peer);assert.deepEqual(state.effectiveDocVersions,[v(b)])
 assert.equal(authority.resolveAgentScope(captured[1].agent),null)
 // A wrong source is denied and the external authority is retired rather
 // than resurrected. The native document selection is unaffected.
 const third=await authority.issueExternalConnection(peer,choice(state),service);assert.ok(third.grantId)
 const c3=client(transports[2]);clients.push(c3);await c3.start()
 denied(await c3.call('pair_kb_lite_evidence',ref(a)))
 await transports[2].exited;await wait(()=>authority.statusExternal(peer).active===null)
 assert.deepEqual((await service.state(peer)).effectiveDocVersions,[v(b)])
 // Rebinding the actual owner to manager tears down its existing session
 // lease. The sessionless owner is deliberately incapable of external issue.
 const fourth=await authority.issueExternalConnection(peer,choice(state),service);assert.ok(fourth.grantId)
 await authority.bind(peer,{workspaceId:workspace.id})
 await transports[3].exited;await wait(()=>authority.statusExternal(peer).active===null)
 assert.equal(authority.statusExternal(peer).taskBound,false)
 await assert.rejects(authority.issueExternalConnection(peer,choice(state),service),{code:'EXTERNAL_SCOPE_REQUIRED'})
 assert.equal(captured.length,4)
 const closed=await authority.close();assert.equal(closed.closed,true);assert.equal(closed.cleanupOk,true)
 console.log(JSON.stringify({actualNativeAuthority:true,actualCoreKC:true,stdioChild:true,scopeExact:true,managerDenied:true,readOnly:true,retiredWithoutRetiringNativeSelection:true,identity:'synthetic real membership fixture',ordinaryConnector:'separate native Mac proof',realModelCalls:0}))
})
test('Owner-bound invitation expiry and cancelled pending issuance release the reservation; no automatic reauthorization', {skip:!['linux','darwin'].includes(process.platform),timeout:10000},async t=>{
 const {ctx,peer,agent}=nativeFixture()
 const base=createNativePersonalAuthority(ctx,{personalMode:true})
 await base.bind(peer,{sessionId:'session-qa'})
 const native=base.resolveUiScope(peer),scope={projectId:native.project,sessionId:native.session,taskId:native.task,grantGeneration:native.grantGeneration,selectionEpoch:1}
 const docs=[{docId:'doc-a',versionId:'v-a'}],current={scope,sequence:1,selectedVaultId:'vault-a',selectionMode:'documents',effectiveDocVersions:docs,
   capabilities:{readSupported:true,rawRead:true},vault:{snapshotId:'snap-a',documents:[{docId:'doc-a',versions:[{versionId:'v-a'}],archived:false}]}}
 const service={state:async()=>current,scope:async()=>({scope,sequence:1,selectedVaultId:'vault-a'}),agentCall:async()=>null}
 const input={confirmed:true,ifScope:scope,expectedVaultId:'vault-a',expectedSnapshotId:'snap-a',docVersions:docs}
 let closes=0,mode='normal',attempts=0
 const wrapper=createNativeExternalAuthority(base,{qualified:true,grantTtlMs:1000,monitorMs:100,
   offerConnection:async({grant})=>{
     attempts++
     if(mode==='pending'){
       await new Promise(resolve=>grant.signal.addEventListener('abort',resolve,{once:true}))
       throw Error('synthetic cancellation before a transport exists')
     }
     let finish,closed=false;const exited=new Promise(resolve=>{finish=resolve})
     const fake='/synthetic/expired-invite.json'
     return {descriptorPath:fake,commandConfig:{command:process.execPath,args:['/synthetic/test-launcher.mjs',fake]},claimBy:Date.now()+800,exited,
       close:async()=>{if(!closed){closed=true;closes++;finish({accepted:false,cleanupOk:true})}}}
   }})
 t.after(()=>wrapper.close())
 const issued=await wrapper.issueExternalConnection(peer,input,service);assert.ok(issued.grantId)
 await wait(()=>wrapper.statusExternal(peer).active===null,3000)
 assert.equal(wrapper.statusExternal(peer).lastReceipt.status,'expired');assert.equal(closes,1)
 assert.equal(attempts,1) // no automatic grant renewal
 const after=await wrapper.issueExternalConnection(peer,input,service)
 const clock=t.mock.method(Date,'now',()=>after.expiresAt)
 try{wrapper.statusExternal(peer)}finally{clock.mock.restore()} // observer wins exact expiry race
 await wait(()=>wrapper.statusExternal(peer).active===null)
 assert.equal(wrapper.statusExternal(peer).lastReceipt.status,'expired');assert.equal(closes,2)
 mode='pending'
 const request=new AbortController()
 const pending=wrapper.issueExternalConnection(peer,input,service,request.signal)
 await wait(()=>attempts===3);request.abort()
 await assert.rejects(pending)
 assert.equal(wrapper.statusExternal(peer).active,null);assert.equal(closes,2)
 assert.equal(wrapper.resolveUiScope(peer).signal,native.signal)
 assert.equal(wrapper.resolveAgentScope(agent).signal,native.signal) // real base native Agent remains bound
})

test('Explicit owner build grant is separate, exact-template, one private proposal; actual native Core/KC and stdio, no publication or native model handoff',enabled,async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-native-build-'))),dataRoot=join(root,'data'),jobs=join(root,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const {ctx,peer,peerLife,agent,workspace}=nativeFixture(),base=createNativePersonalAuthority(ctx,{personalMode:true})
 const captured=[],transports=[],clients=[],bound=[]
 const authority=createNativeExternalAuthority(base,{qualified:true,buildQualified:true,monitorMs:100,grantTtlMs:60000,
  offerConnection:async config=>{
    captured.push(config);const g=config.grant
    assert.equal(await config.validateGrant({...g,peer:config.peer,agent:config.agent,toolName:'initialize',phase:'before',signal:g.signal}),true)
    const transport=spawnScopedExternalMcp(config);transports.push(transport)
    const descriptorPath=join(root,'fixture-invitation-'+captured.length+'.json')
    return {descriptorPath,commandConfig:{command:process.execPath,args:[fileURLToPath(new URL('../scripts/lite-mcp-connect.mjs',import.meta.url)),descriptorPath]},claimBy:Date.now()+30000,close:transport.close,
      exited:transport.exited.then(()=>({cleanupOk:true,accepted:false}))}
  }})
 const registry=await createRegistry({dataRoot,python,upstream})
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,
  platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{documentBinding:true,listAvailableDocuments:true,templateEdit:true},
  resolveUiScope:p=>authority.resolveUiScope(p),resolveAgentScope:a=>authority.resolveAgentScope(a),authorizeSourceRead:x=>authority.authorizeSourceRead(x),
  authorizeExternalAgent:x=>authority.authorizeExternalAgent(x),isKnownExternalActor:x=>authority.isKnownExternalActor(x),externalMcpQualified:true,
  humanCapabilities:x=>authority.humanCapabilities(x),humanApproval:x=>authority.authorizeHumanApproval(x),
  requestAgentBuild:async({draftId,bindAgent,internalAuthority,signal})=>{authority.bindCompileAgent(internalAuthority,agent,draftId,signal);await bindAgent(agent);bound.push(draftId)}})
 t.after(async()=>{for(const c of clients)await c.close();await authority.close();await service.close();peerLife.abort();await rm(root,{recursive:true,force:true})})
 await authority.bind(peer,{sessionId:'session-qa'})
 const actualNative=authority.resolveUiScope(peer)
 let state=await service.create(peer,{label:'Synthetic owner build QA',templateId:'general-v1'}),vaultId=state.selectedVaultId
 const textA=Buffer.from('Gamma fixture\nGamma gap target 3.25 mm.\n'),textB=Buffer.from('Other fixture\nOther gap target 6 mm.\n')
 const a=await service.importDocument(peer,{fileName:'gamma.md',bytes:textA}),b=await service.importDocument(peer,{fileName:'other.md',bytes:textB})
 state=await service.state(peer)
 const choice=(st,docs=st.effectiveDocVersions)=>({confirmed:true,purpose:'build',ifScope:st.scope,expectedVaultId:st.selectedVaultId,expectedSnapshotId:st.vault.snapshotId,
 expectedTemplateId:st.vault.template.templateId,expectedTemplateVersion:st.vault.template.version,docVersions:docs})
 assert.equal(authority.statusExternal(peer).buildSupported,true)
 await assert.rejects(authority.issueExternalConnection(peer,choice(state,[v(a)]),service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 await service.selectDocuments(peer,{mode:'documents',docVersions:[v(a)],ifScope:state.scope,expectedVaultId:vaultId})
 state=await service.state(peer);const baseSnapshot=state.vault.snapshotId
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),confirmed:false},service),{code:'EXTERNAL_CONFIRMATION_REQUIRED'})
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),expectedTemplateVersion:999},service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 await assert.rejects(authority.issueExternalConnection(peer,{...choice(state),expectedTemplateId:'product-v1'},service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 await assert.rejects(authority.issueExternalConnection(peer,choice(state,[v(a),v(b)]),service),{code:'EXTERNAL_SCOPE_MISMATCH'})
 assert.equal(captured.length,0)
 const issued=await authority.issueExternalConnection(peer,choice(state),service)
 assert.equal(issued.purpose,'build');assert.equal(authority.statusExternal(peer).active.purpose,'build')
 assert.deepEqual(Object.keys(issued).sort(),['accepted','claimBy','commandConfig','expiresAt','grantId','purpose','status'])
 const config=captured[0],external=config.agent,grant=config.grant
 assert.deepEqual(grant.rights,{read:true,evidence:true,draft:true,prepare:true,import:false});assert.deepEqual(grant.prepareDocVersions,[v(a)])
 // A valid invitation permits nothing to build until the actual MCP prepare is requested.
 assert.equal(await authority.authorizeExternalAgent({agent:external,peer,authority:actualNative,grantId:grant.grantId,vaultId,selectionEpoch:state.scope.selectionEpoch,docVersions:[v(a)],signal:grant.signal}),false)
 const c=client(transports[0]);clients.push(c)
 const tools=(await c.start()).result.tools.map(x=>x.name).sort()
 assert.deepEqual(tools,['kc_get_graph_summary','kc_lint_vault','kc_list_notes','kc_query_vault','kc_read_note','pair_kb_lite_evidence','pair_kb_lite_list_draft_sources','pair_kb_lite_prepare_draft','pair_kb_lite_read_draft_source','pair_kb_lite_scope','pair_kb_lite_submit_draft'])
 const scope=payload(await c.call('pair_kb_lite_scope'));assert.equal(scope.prepareAvailable,true);assert.deepEqual(scope.docVersions,[v(a)]);assert.deepEqual(scope.template,{templateId:'general-v1',version:1})
 const prepared=payload(await c.call('pair_kb_lite_prepare_draft'))
 assert.equal(prepared.draftCommitted,true);assert.equal(prepared.agentHandoff.status,'external-agent-bound');assert.equal(typeof prepared.agentInstruction,'string');assert.ok(prepared.agentInstruction.length>10);assert.equal(bound.length,0)
 const draftId=prepared.draftId
 const sourceList=payload(await c.call('pair_kb_lite_list_draft_sources',{draftId}));assert.ok(JSON.stringify(sourceList).includes(a.docId));assert.ok(!JSON.stringify(sourceList).includes(b.docId))
 const source=payload(await c.call('pair_kb_lite_read_draft_source',{draftId,...ref(a)}));assert.match(JSON.stringify(source),/3\.25 mm/)
 const evidence=payload(await c.call('pair_kb_lite_evidence',ref(a)));assert.equal(evidence.sourceSha256,hash(textA));assert.match(evidence.snippet,/3\.25 mm/)
 const submitted=payload(await c.call('pair_kb_lite_submit_draft',{draftId,pages:[{path:'wiki/concepts/gamma.md',markdown:note('Gamma gap',ref(a),'Gamma gap target 3.25 mm.')}] }))
 assert.equal(submitted.draftCommitted,true);assert.equal((await service.state(peer)).vault.snapshotId,baseSnapshot)
 assert.equal(payload(await c.call('pair_kb_lite_scope')).prepareAvailable,false)
 denied(await c.call('pair_kb_lite_prepare_draft'))
 denied(await c.call('pair_kb_lite_import_selected',{receiptId:'synthetic-no-import'}))
 denied(await c.call('pair_kb_lite_approve',{draftId}))
 assert.ok(!payload(await c.call('kc_list_notes')).notes.some(x=>x.path==='wiki/concepts/gamma.md'))
 const revoked=await authority.revokeExternalConnection(peer,{grantId:issued.grantId});assert.equal(revoked.revoked,true);assert.equal(revoked.cleanupOk,true)
 await transports[0].exited;assert.equal(authority.resolveAgentScope(external),null)
 assert.equal(authority.resolveUiScope(peer).signal,actualNative.signal);assert.deepEqual((await service.state(peer)).effectiveDocVersions,[v(a)])
 const reviewed=await service.preview(peer,{draftId});assert.ok(reviewed.canApprove,JSON.stringify(reviewed.findings));assert.equal((await service.state(peer)).vault.snapshotId,baseSnapshot)
 const accepted=await service.approve(peer,{draftId,reviewDigest:reviewed.reviewDigest});assert.equal(accepted.committed,true);state=await service.state(peer);assert.notEqual(state.vault.snapshotId,baseSnapshot)
 // Changing scope revokes the second external build without discarding the existing private draft or granting a second one.
 const second=await authority.issueExternalConnection(peer,choice(state),service),c2=client(transports[1]);clients.push(c2);await c2.start()
 const pending=payload(await c2.call('pair_kb_lite_prepare_draft'));assert.equal(pending.draftCommitted,true)
 const beforeChange=await service.state(peer);await service.selectDocuments(peer,{mode:'documents',docVersions:[v(b)],ifScope:beforeChange.scope,expectedVaultId:vaultId})
 await transports[1].exited;await wait(()=>authority.statusExternal(peer).active===null)
 const otherState=await service.state(peer);assert.deepEqual(otherState.effectiveDocVersions,[v(b)]);assert.equal(otherState.vault.snapshotId,state.vault.snapshotId)
 await service.selectDocuments(peer,{mode:'documents',docVersions:[v(a)],ifScope:otherState.scope,expectedVaultId:vaultId})
 const restored=await service.state(peer);assert.ok(restored.activeDrafts.some(d=>d.draftId===pending.draftId));assert.equal(bound.length,0)
 assert.equal(authority.resolveAgentScope(captured[1].agent),null)
 await authority.bind(peer,{workspaceId:workspace.id});await assert.rejects(authority.issueExternalConnection(peer,choice(restored),service),{code:'EXTERNAL_SCOPE_REQUIRED'})
 console.log(JSON.stringify({actualNativeAuthority:true,actualCoreKC:true,actualStdio:true,exactTemplate:true,onePrivatePrepare:true,nativeHumanApproval:true,scopeRevokedDraftPreserved:true,nativeModelDispatches:bound.length,externalImportsAllowed:false,realModelCalls:0}))
})

// Deliberate actual native Mac local socket qualification. An independent
// external SDK process connects through the ordinary one-use command config.
// No real model, no user vault, no actual global installation.
const localBuildSdk=String.raw`
import asyncio, json, sys
from importlib.metadata import version
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

def payload(r):
    assert not r.isError, str(r.content)
    return r.structuredContent or json.loads(r.content[0].text)

async def main():
    command,launcher,descriptor,doc,ver,expected_sha,markdown=sys.argv[1:]
    source={'docId':doc,'versionId':ver,'anchorId':'l-1-2'}
    parameters=StdioServerParameters(command=command,args=[launcher,descriptor])
    async with stdio_client(parameters) as (r,w):
        async with ClientSession(r,w) as c:
            initialized=await c.initialize()
            names=sorted(x.name for x in (await c.list_tools()).tools)
            assert len(names)==11 and 'pair_kb_lite_prepare_draft' in names and 'pair_kb_lite_submit_draft' in names
            assert not any('approve' in x or 'import' in x or 'publish' in x for x in names)
            initial=payload(await c.call_tool('pair_kb_lite_scope',{}))
            assert initial['prepareAvailable'] and initial['docVersions']==[{'docId':doc,'versionId':ver}]
            assert initial['template']=={'templateId':'general-v1','version':1}
            proposal=payload(await c.call_tool('pair_kb_lite_prepare_draft',{}))
            assert proposal['draftCommitted'] and proposal['agentHandoff']['status']=='external-agent-bound'
            did=proposal['draftId']
            sources=payload(await c.call_tool('pair_kb_lite_list_draft_sources',{'draftId':did}))
            assert doc in json.dumps(sources)
            exact=payload(await c.call_tool('pair_kb_lite_read_draft_source',{'draftId':did,**source}))
            assert '2.75 mm' in json.dumps(exact)
            e=payload(await c.call_tool('pair_kb_lite_evidence',source))
            assert e['sourceSha256']==expected_sha and '2.75 mm' in e['snippet']
            candidate=payload(await c.call_tool('pair_kb_lite_submit_draft',{'draftId':did,'pages':[{'path':'wiki/concepts/sdk-build.md','markdown':markdown}]}))
            assert candidate['draftCommitted'] and not candidate.get('committed',False)
            assert not payload(await c.call_tool('pair_kb_lite_scope',{}))['prepareAvailable']
            duplicate=await c.call_tool('pair_kb_lite_prepare_draft',{})
            assert duplicate.isError
            print(json.dumps({'sdk':'official MCP '+version('mcp'),'protocol':initialized.protocolVersion,'tools':names,'draftId':did,'exactSourceHash':True,'onePrepare':True,'privateCandidate':True}),flush=True)
asyncio.run(main())
`
async function sdkRun(command,args,root){
 const child=spawn(command,args,{cwd:root,env:{HOME:root,USERPROFILE:root,PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONUTF8:'1'},stdio:['ignore','pipe','pipe'],windowsHide:true})
 const stdout=[],stderr=[];let size=0
 for(const [stream,items] of [[child.stdout,stdout],[child.stderr,stderr]])stream.on('data',b=>{size+=b.length;if(size>256*1024)child.kill();else items.push(b)})
 const timer=setTimeout(()=>child.kill('SIGKILL'),35000);timer.unref()
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)}).finally(()=>clearTimeout(timer))
 return {code,stdout:Buffer.concat(stdout).toString('utf8'),stderr:Buffer.concat(stderr).toString('utf8')}
}
test('Actual Mac ordinary one-use external build connector + official MCP SDK submits a scoped candidate, native user alone approves afterward', {skip:process.env.PAIR_KC_POSIX_CONNECTOR_QUALIFY!=='1'||!python||!upstream||process.platform!=='darwin',timeout:120000},async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-build-sdk-'))),dataRoot=join(root,'data'),jobs=join(root,'jobs');await mkdir(dataRoot);await mkdir(jobs)
 const {ctx,peer,peerLife,agent}=nativeFixture(),base=createNativePersonalAuthority(ctx,{personalMode:true})
 const authority=createNativeExternalAuthority(base,{qualified:true,buildQualified:true,monitorMs:100})
 const registry=await createRegistry({dataRoot,python,upstream})
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},p1Capabilities:{documentBinding:true},
  resolveUiScope:p=>authority.resolveUiScope(p),resolveAgentScope:a=>authority.resolveAgentScope(a),authorizeSourceRead:x=>authority.authorizeSourceRead(x),
  authorizeExternalAgent:x=>authority.authorizeExternalAgent(x),isKnownExternalActor:x=>authority.isKnownExternalActor(x),externalMcpQualified:true,
  humanCapabilities:x=>authority.humanCapabilities(x),humanApproval:x=>authority.authorizeHumanApproval(x)}) // no native model handoff
 t.after(async()=>{await authority.close();await service.close();peerLife.abort();await rm(root,{recursive:true,force:true})})
 await authority.bind(peer,{sessionId:'session-qa'})
 let state=await service.create(peer,{label:'Synthetic native SDK build',templateId:'general-v1'}),vaultId=state.selectedVaultId
 const original=Buffer.from('Synthetic SDK document\nLocal spacer clearance 2.75 mm.\n')
 const d=await service.importDocument(peer,{fileName:'sdk-build.md',bytes:original})
 state=await service.state(peer)
 await service.selectDocuments(peer,{mode:'documents',docVersions:[v(d)],ifScope:state.scope,expectedVaultId:vaultId});state=await service.state(peer)
 assert.equal(state.capabilities.canCompile,false) // No eligible native model necessary for explicit external build.
 const offered=await authority.issueExternalConnection(peer,{confirmed:true,purpose:'build',ifScope:state.scope,expectedVaultId:vaultId,expectedSnapshotId:state.vault.snapshotId,
  expectedTemplateId:state.vault.template.templateId,expectedTemplateVersion:state.vault.template.version,docVersions:state.effectiveDocVersions},service)
 const run=await sdkRun(process.env.PAIR_KC_MCP_SDK_PYTHON??python,['-I','-B','-c',localBuildSdk,offered.commandConfig.command,...offered.commandConfig.args,d.docId,d.versionId,hash(original),note('SDK clearance',ref(d),'Local spacer clearance 2.75 mm.')],root)
 assert.equal(run.code,0,run.stderr+' '+run.stdout)
 const proof=JSON.parse(run.stdout.trim());assert.equal(proof.protocol,'2025-06-18');assert.equal(proof.privateCandidate,true);assert.equal(proof.exactSourceHash,true)
 await wait(()=>authority.statusExternal(peer).active===null)
 const receipt=authority.statusExternal(peer).lastReceipt;assert.equal(receipt.accepted,true);assert.equal(receipt.cleanupOk,true)
 await assert.rejects(access(offered.commandConfig.args[1]))
 const before=await service.state(peer);assert.equal(before.vault.snapshotId,state.vault.snapshotId);assert.ok(before.activeDrafts.some(x=>x.draftId===proof.draftId))
 const review=await service.preview(peer,{draftId:proof.draftId});assert.ok(review.canApprove,JSON.stringify(review.findings))
 assert.equal((await service.approve(peer,{draftId:proof.draftId,reviewDigest:review.reviewDigest})).committed,true)
 const after=await service.state(peer);assert.notEqual(after.vault.snapshotId,before.vault.snapshotId)
 const cite=await service.agentCall(agent,'pair_kb_lite_evidence',ref(d));assert.equal(cite.sourceSha256,hash(original))
 console.log(JSON.stringify({sdk:proof.sdk,protocol:proof.protocol,toolCount:proof.tools.length,realLocalPosixTransport:true,actualNativeAuthority:true,actualCoreKC:true,onePrivatePrepare:proof.onePrepare,nativeApprovalAfterDisconnect:true,descriptorRemoved:true,sourceIntegrity:true,realModelCalls:0}))
})
