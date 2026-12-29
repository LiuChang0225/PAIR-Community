import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { fileURLToPath,pathToFileURL } from 'node:url'
import { createNativeWikiSkill } from '../host/kc-wikiskill-native.mjs'
import { loadQualifiedNativeMaskScanner } from '../host/native-mask-scanner.mjs'
import { createWikiSkillActivation } from '../host/kc-wikiskill-activation.mjs'
import { sha256,jsonBytes } from '../core/common.mjs'
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX,up=process.env.PAIR_KC_NATIVE_UPSTREAM,pythonPath=process.env.PAIR_KC_PYTHON,skip=!prefix||!up||!pythonPath||process.platform!=='darwin'
const kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url))
const baseline=Buffer.from('---\nname: synthetic-calibration\ndescription: Synthetic fixture review.\n---\nAllow nominal timing.\n')
const candidate=Buffer.concat([baseline,Buffer.from('Review the variant.\n')])
const rejected=Buffer.from(baseline.toString().replace('nominal timing','partial readings'))
const suite=Buffer.from(JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
async function load(pkg,folder,sub=''){
 const manifest=join(up,'packages',folder,'package.json'),p=JSON.parse(await fs.readFile(manifest,'utf8'))
 assert.equal(p.name,'@deepseek-ai/'+pkg);assert.equal(p.version,'0.4.0-rc.1')
 return import(pathToFileURL(createRequire(manifest).resolve(p.name+sub)))
}
async function fixture(t,mode='workspace-write',grantProfile=false){
 const root=await fs.realpath(await fs.mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT??tmpdir(),'wk-activation-')))
 const cwd=join(root,'workspace'),profile=join(root,'profile'),transactions=join(profile,'transactions'),job=join(profile,'jobs'),
   dshHome=join(profile,'dsh'),agentsHome=join(profile,'agents'),skill=join(cwd,'.agents/skills/synthetic-calibration/SKILL.md')
 for(const p of [transactions,job,join(dshHome,'skills'),join(agentsHome,'skills'),join(cwd,'.agents/skills/synthetic-calibration'),join(cwd,'.dsh/skills')])await fs.mkdir(p,{recursive:true,mode:0o700})
 await fs.writeFile(skill,baseline)
 const nativeRequire=createRequire(join(prefix,'package.json'));assert.equal(nativeRequire('@deepseek-ai/cordis/package.json').version,'4.3.0')
 const {Context}=await import(pathToFileURL(nativeRequire.resolve('@deepseek-ai/cordis')))
 const {createScope,scopeOf}=await load('dsh-scope','core/scope')
 const {default:Skills}=await load('dsh-skill','skill/skill')
 const filesystem=await load('dsh-skill-filesystem','skill/skill-filesystem')
 const {SessionDataService}=await load('dsh-session-data','core/session-data')
 const {default:SessionProjections}=await load('dsh-session-projection','session/session-projection')
 const {default:SandboxPolicyService}=await load('dsh-sandbox-policy','sandbox/sandbox-policy')
 const {default:SandboxedFileSystem}=await load('dsh-fs-sandbox','fs/fs-sandbox')
 const {default:SystemPrompt}=await load('dsh-system-prompt','core/system-prompt')
 const {default:ToolsService}=await load('dsh-tools','core/tools')
 const {NativeToolRegistry}=await load('dsh-tools','core/tools','/pipeline')
 const toolSkill=await load('dsh-tool-skill','skill/tool-skill')
 const controller=new AbortController(),control={allowed:true,project:'synthetic',mode},authorityRef=Object.freeze({fixture:true})
 let host,world,agent,activation
 const wiki=createNativeWikiSkill({kcRoot,pythonPath,jobRoot:job,signal:controller.signal,scanner:await loadQualifiedNativeMaskScanner(prefix)})
 async function close(){await world?.dispose();await host?.fiber.dispose();world=null;host=null}
 async function mount(){
   host=new Context()
   host.provide('agents',{get:()=>undefined})
   host.provide('workingDirectory',{host:()=>undefined,get:()=>cwd,ensure:async()=>cwd})
   for(const p of [SessionDataService,SessionProjections,SystemPrompt,ToolsService,Skills])await host.plugin(p).await()
   host.tools.setRoot(new NativeToolRegistry())
   await host.plugin(SandboxPolicyService,{mode:control.mode,workspaceRoot:cwd,...(grantProfile?{additionalWritableRoots:[join(agentsHome,'skills')]}:{})}).await()
   await host.plugin(SandboxedFileSystem).await()
   await host.plugin(filesystem,{dshHome,agentsHome,watch:true}).await()
   await host.plugin(toolSkill).await()
   agent={id:'agent',session:{id:'native-synthetic-session',header:{cwd},surface:{nodes:[]},seq:0,snapshotEvents:()=>[],eventAt:()=>undefined}}
   await host.plugin({name:'wk-act-agent',inject:['skills','tools','fs','sandboxPolicy','workingDirectory'],apply(c){world=createScope(c,agent);agent.ctx=world.ctx;world.ctx.get('tools').setRoot(new NativeToolRegistry())}}).await()
   activation=await createWikiSkillActivation({transactionRoot:transactions,Context,FileSystemSkillProvider:filesystem.FileSystemSkillProvider,scopeOf,
     resolveAuthority:({authorityRef:ref})=>ref===authorityRef?{principal:'synthetic-owner',project:control.project,cwd,agent}:null,
     trustedProfileRoot:profile,profileSkillRoots:[{source:'user-dsh',path:join(dshHome,'skills')},{source:'user-agents',path:join(agentsHome,'skills')}]})
   return activation
 }
 await mount()
 t.after(async()=>{controller.abort();await wiki.close();await close();await fs.rm(root,{recursive:true,force:true})})
 const common={signal:controller.signal,guard:()=>control.allowed,authorityRef},wikiContext={scope:'native-synthetic-task',taskSignal:controller.signal,guard:common.guard}
 async function reviewed(variant=candidate){
   const sel=async(role,fileName,bytes)=>wiki.selectFile({...wikiContext,role,fileName,bytes,confirmedRedacted:true,authorizeSelection:()=>true})
   const b=await sel('baseline','baseline.md',baseline),c=await sel('candidate','candidate.md',variant),s=await sel('suite','suite.json',suite)
   const ev=await wiki.evaluate({...wikiContext,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,authorizeEvaluation:()=>true})
   const rv=await wiki.review({...wikiContext,candidateId:ev.candidateId,reviewDigest:ev.reviewDigest,decision:ev.accepted?'retain-candidate':'retain-baseline',humanApproval:()=>true})
   return {ev,rv,request:{...common,wikiContext,wikiSkill:wiki,evaluationId:ev.candidateId,reviewId:rv.reviewId,expectedEvaluationDigest:ev.reviewDigest,expectedReviewReceiptDigest:rv.receiptDigest}}
 }
 const nativeWrite=async bytes=>{
   const f=agent.ctx.get('fs'),p=await f.resolve(skill),live=await f.stat(p),policy=agent.ctx.get('sandboxPolicy').resolve({session:agent.session})
   return f.writeBytes(p,bytes,{kind:'replaceIfVersion',version:live.version},common.signal,policy)
 }
 const skillTool=async()=>{const r=(await host.tools.execute({agent,signal:common.signal,calls:[{type:'tool-call',id:'load-synthetic',name:'skill',arguments:JSON.stringify({name:'synthetic-calibration'})}]})).results[0].result;assert.equal(r.isError,false,JSON.stringify(r));return r.value.content}
 return {root,cwd,skill,transactions,profile,dshHome,agentsHome,common,wikiContext,wiki,control,reviewed,skillTool,nativeWrite,close,mount,get svc(){return activation}}
}
test('actual DSH 0.4 RC1 sandboxed file CAS and filesystem provider: stock ACCEPTED existing selected workspace Skill activate, actual skill tool, restart durable history, explicit rollback exact original', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 const list=await f.svc.listTargets(f.common)
 assert.equal(list.length,1);const targetId=list[0].targetId
 assert.equal(list[0].source,'project-agents');assert.ok(!Object.hasOwn(list[0],'path'))
 assert.equal(await f.skillTool(),'Allow nominal timing.')
 const e=await f.reviewed();assert.equal(e.ev.decision,'ACCEPTED')
 const draft=await f.svc.prepare({...e.request,targetId,authorizeSelection:r=>r.name==='synthetic-calibration'&&r.baselineSha256===sha256(baseline)&&r.candidateSha256===sha256(candidate)})
 assert.equal(draft.status,'prepared');assert.deepEqual(await fs.readFile(f.skill),baseline)
 const call={...e.request,targetId,activationId:draft.activationId,reviewDigest:draft.reviewDigest}
 const preview=await f.svc.readVersion({...call,role:'candidate'})
 assert.deepEqual(Buffer.from(preview.data,'base64'),candidate)
 await assert.rejects(f.svc.activate({...call,authorizeHuman:()=>false}),{code:'HUMAN_APPROVAL_REQUIRED'})
 const active=await f.svc.activate({...call,authorizeHuman:r=>r.currentSha256===sha256(baseline)&&r.newSha256===sha256(candidate)})
 assert.equal(active.committed,true);assert.equal(active.activated,true);assert.equal(active.activationReceipt.reviewer,'synthetic-owner');assert.equal(active.activationReceipt.toSha256,sha256(candidate))
 assert.deepEqual(await fs.readFile(f.skill),candidate);assert.match(await f.skillTool(),/Review the variant/)
 assert.equal((await f.svc.status(call)).currentSha256,sha256(candidate))
 await f.close();await f.mount()
 assert.match(await f.skillTool(),/Review the variant/)
 const hist=await f.svc.history({...f.common,targetId})
 assert.equal(hist.length,1);assert.equal(hist[0].status,'activated')
 const rollback=await f.svc.rollback({...f.common,targetId,activationId:draft.activationId,reviewDigest:draft.reviewDigest,authorizeHuman:r=>r.currentSha256===sha256(candidate)&&r.newSha256===sha256(baseline)})
 assert.equal(rollback.rolledBack,true);assert.equal(rollback.rollbackReceipt.toSha256,sha256(baseline));assert.deepEqual(await fs.readFile(f.skill),baseline)
 assert.equal(await f.skillTool(),'Allow nominal timing.')
 await f.close();await f.mount()
 assert.equal((await f.svc.history({...f.common,targetId}))[0].status,'rolled-back');assert.equal(await f.skillTool(),'Allow nominal timing.')
})
test('rejected stock result, denied consent, wrong scope, stale current file and protected profile root not admitted', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 await fs.writeFile(join(f.agentsHome,'skills','profile-fixture.md'),baseline.toString().replace('synthetic-calibration','profile-fixture'))
 // Actual filesystem provider discovers profile skill, but standing workspace
 // policy does not grant that profile directory. No global permission lift.
 await assert.rejects(f.svc.listTargets({...f.common,authorityRef:{fixture:true}}),{code:'KC_WIKISKILL_SCOPE_REQUIRED'})
 const targets=await f.svc.listTargets(f.common)
 assert.ok(!targets.some(x=>x.name==='profile-fixture'))
 const targetId=targets[0].targetId
 const bad=await f.reviewed(rejected)
 assert.equal(bad.ev.decision,'REJECTED')
 await assert.rejects(f.svc.prepare({...bad.request,targetId,authorizeSelection:()=>true}),{code:'KC_WIKISKILL_EVALUATION_REQUIRED'})
 const good=await f.reviewed()
 await assert.rejects(f.svc.prepare({...good.request,targetId,authorizeSelection:()=>false}),{code:'HUMAN_APPROVAL_REQUIRED'})
 const d=await f.svc.prepare({...good.request,targetId,authorizeSelection:()=>true})
 const call={...good.request,targetId,activationId:d.activationId,reviewDigest:d.reviewDigest,authorizeHuman:()=>true}
 f.control.project='different'
 await assert.rejects(f.svc.activate(call),{code:'KC_WIKISKILL_TARGET_UNAVAILABLE'})
 f.control.project='synthetic'
 await fs.appendFile(f.skill,'\nLater external edit.\n')
 await assert.rejects(f.svc.activate(call),e=>['KC_WIKISKILL_TARGET_CHANGED','KC_WIKISKILL_SKILL_CATALOG_INCOMPLETE'].includes(e.code))
 assert.match((await fs.readFile(f.skill,'utf8')),/Later external edit/)
 f.control.allowed=false
 await assert.rejects(f.svc.listTargets(f.common),{code:'SCOPE_REVOKED'})
})
test('actual native read-only policy denies all activation targets; no detached host filesystem writer', {skip,timeout:90000},async t=>{
 const f=await fixture(t,'read-only')
 await assert.rejects(f.svc.listTargets(f.common),{code:'KC_WIKISKILL_SKILL_WRITE_DENIED'})
 assert.deepEqual(await fs.readFile(f.skill),baseline)
})

test('actual original evaluator and native provider reject a candidate that changes invocation or Skill name; no write', {skip,timeout:90000},async t=>{
 const f=await fixture(t),[target]=await f.svc.listTargets(f.common)
 const renamed=Buffer.from(candidate.toString().replace('name: synthetic-calibration','name: renamed-calibration'))
 const x=await f.reviewed(renamed)
 // Stock evaluator may itself reject a different identity. If it accepts,
 // the genuine native registry parser must still refuse updating this target.
 const expected=x.ev.accepted?'KC_WIKISKILL_CANDIDATE_NATIVE_INVALID':'KC_WIKISKILL_EVALUATION_REQUIRED'
 await assert.rejects(f.svc.prepare({...x.request,targetId:target.targetId,authorizeSelection:()=>true}),{code:expected})
 assert.deepEqual(await fs.readFile(f.skill),baseline)
})
test('qualify interrupted admitted journal recovery without replay: actual native CAS writes candidate then fresh host resolves explicit review, plus genuine untouched rollback observation', {skip,timeout:90000},async t=>{
 const f=await fixture(t),[target]=await f.svc.listTargets(f.common),e=await f.reviewed()
 const base={...f.common,targetId:target.targetId}
 const d=await f.svc.prepare({...e.request,...base,authorizeSelection:()=>true})
 const call={...base,activationId:d.activationId,reviewDigest:d.reviewDigest}
 const activePath=join(f.transactions,'target_'+target.targetId,'active.json')
 // Synthetic controlled crash seam: actual prepared private record/approved
 // intent, actual native guarded mutation, then stop before record finishing.
 // No product function is monkeypatched and no unqualified writer is used.
 const journal={type:'kc-wikiskill-activation-v1',activationId:d.activationId,reviewDigest:d.reviewDigest,choice:'activate',reviewer:'synthetic-owner',
   fromSha256:sha256(baseline),toSha256:sha256(candidate),admittedAt:new Date().toISOString()}
 const seal=j=>({...j,approvalDigest:sha256(jsonBytes({choice:j.choice,reviewDigest:j.reviewDigest,reviewer:j.reviewer,fromSha256:j.fromSha256,toSha256:j.toSha256,admittedAt:j.admittedAt}))})
 await fs.writeFile(activePath,jsonBytes(seal(journal)),{flag:'wx',mode:0o600})
 const receipt=await f.nativeWrite(candidate);assert.equal(receipt.operation,'update')
 await f.close();await f.mount()
 assert.equal((await f.svc.status(call)).recoveryRequired,true);assert.match(await f.skillTool(),/Review the variant/)
 await assert.rejects(f.svc.recover({...call,authorizeHuman:()=>true}),{code:'HUMAN_APPROVAL_REQUIRED'})
 const resolved=await f.svc.recover({...call,confirmRecoveryExclusive:()=>true,authorizeHuman:r=>r.observed==='changed'})
 assert.equal(resolved.activated,true);assert.equal(resolved.committed,true)
 assert.deepEqual(await fs.readFile(f.skill),candidate)
 await assert.rejects(fs.access(activePath))
 // A second admitted intent that never touched the source is not a
 // successful rollback merely because a durable journal exists.
 await fs.writeFile(activePath,jsonBytes(seal({...journal,choice:'rollback',fromSha256:sha256(candidate),toSha256:sha256(baseline)})),{flag:'wx',mode:0o600})
 await f.close();await f.mount()
 const unchanged=await f.svc.recover({...call,confirmRecoveryExclusive:()=>true,authorizeHuman:r=>r.observed==='unchanged'})
 assert.equal(unchanged.committed,false);assert.equal(unchanged.rolledBack,false);assert.equal(unchanged.activated,true)
 assert.deepEqual(await fs.readFile(f.skill),candidate)
 await assert.rejects(fs.access(activePath))
 const roll=await f.svc.rollback({...call,authorizeHuman:()=>true})
 assert.equal(roll.rolledBack,true);assert.deepEqual(await fs.readFile(f.skill),baseline)
})

test('actual native provider reports duplicate same-name local filesystem Skills; winning registry row is not authorization to edit an ambiguous target', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 const duplicate=join(f.cwd,'.dsh/skills/duplicate.md')
 await fs.writeFile(duplicate,baseline)
 // Native source precedence chooses only a winning .dsh row, but the
 // independent genuine provider inspection refuses an ambiguous edit.
 const [target]=await f.svc.listTargets(f.common)
 assert.equal(target.name,'synthetic-calibration')
 const selected=await f.reviewed()
 await assert.rejects(f.svc.prepare({...selected.request,targetId:target.targetId,authorizeSelection:()=>true}),{code:'KC_WIKISKILL_TARGET_AMBIGUOUS'})
 assert.deepEqual(await fs.readFile(f.skill),baseline);assert.deepEqual(await fs.readFile(duplicate),baseline)
})
test('explicitly configured isolated PAIR profile Skill root is eligible only with actual current native policy grant; exact update and rollback', {skip,timeout:90000},async t=>{
 const f=await fixture(t,'workspace-write',true)
 const profileSkill=join(f.agentsHome,'skills','calibration.md')
 await fs.rm(f.skill);await fs.writeFile(profileSkill,baseline)
 await f.close();await f.mount()
 const [target]=await f.svc.listTargets(f.common)
 assert.equal(target.source,'user-agents')
 const e=await f.reviewed(),d=await f.svc.prepare({...e.request,targetId:target.targetId,authorizeSelection:()=>true})
 const call={...e.request,targetId:target.targetId,activationId:d.activationId,reviewDigest:d.reviewDigest,authorizeHuman:()=>true}
 const r=await f.svc.activate(call)
 assert.equal(r.activated,true);assert.deepEqual(await fs.readFile(profileSkill),candidate);assert.match(await f.skillTool(),/Review the variant/)
 const back=await f.svc.rollback(call)
 assert.equal(back.rolledBack,true);assert.deepEqual(await fs.readFile(profileSkill),baseline)
})

test('deterministic exclusive journal publication conflict after complete stage: legacy partial entry is never overwritten or auto-removed, no native Skill write', {skip,timeout:90000},async t=>{
 const f=await fixture(t),[target]=await f.svc.listTargets(f.common),e=await f.reviewed()
 const draft=await f.svc.prepare({...e.request,targetId:target.targetId,authorizeSelection:()=>true})
 const call={...e.request,targetId:target.targetId,activationId:draft.activationId,reviewDigest:draft.reviewDigest}
 const dir=join(f.transactions,'target_'+target.targetId),active=join(dir,'active.json')
 const partial=Buffer.from('{"type":"kc-wikiskill-activation-v1",')
 let collided=false
 const guard=async()=>{
   if(!collided&&(await fs.readdir(dir)).some(name=>/^\.active-stage-[a-f0-9]{64}\.json$/.test(name))){
     // The trusted test guard creates a competing legacy invalid record after
     // actual fsynced staging and before native exclusive publication.
     await fs.writeFile(active,partial,{flag:'wx',mode:0o600});collided=true
   }
   return true
 }
 await assert.rejects(f.svc.activate({...call,guard,authorizeHuman:()=>true}),{code:'KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED'})
 assert.equal(collided,true);assert.deepEqual(await fs.readFile(f.skill),baseline)
 assert.equal(await f.skillTool(),'Allow nominal timing.')
 assert.deepEqual(await fs.readFile(active),partial)
 assert.ok(!(await fs.readdir(dir)).some(name=>name.startsWith('.active-stage-')))
 const status=await f.svc.status(call)
 assert.equal(status.recoveryRequired,true);assert.equal(status.recoveryBlocked,true)
 assert.equal(status.recoveryError,'KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID')
 await f.close();await f.mount()
 await assert.rejects(f.svc.recover({...call,confirmRecoveryExclusive:()=>true,authorizeHuman:()=>true}),{code:'KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID'})
 await assert.rejects(f.svc.activate({...call,authorizeHuman:()=>true}),{code:'KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID'})
 assert.deepEqual(await fs.readFile(active),partial);assert.deepEqual(await fs.readFile(f.skill),baseline)
})

test('controlled crash after exclusive complete journal link before stage unlink: exact two-link known residue survives, explicit recovery observes untouched baseline without replay', {skip,timeout:90000},async t=>{
 const f=await fixture(t),[target]=await f.svc.listTargets(f.common),e=await f.reviewed()
 const draft=await f.svc.prepare({...e.request,targetId:target.targetId,authorizeSelection:()=>true})
 const call={...f.common,targetId:target.targetId,activationId:draft.activationId,reviewDigest:draft.reviewDigest}
 const dir=join(f.transactions,'target_'+target.targetId),active=join(dir,'active.json')
 const choice={choice:'activate',reviewDigest:draft.reviewDigest,reviewer:'synthetic-owner',fromSha256:sha256(baseline),toSha256:sha256(candidate),admittedAt:new Date().toISOString()}
 const journal={type:'kc-wikiskill-activation-v1',activationId:draft.activationId,...choice,approvalDigest:sha256(jsonBytes(choice))}
 const stage=join(dir,'.active-stage-'+journal.approvalDigest+'.json')
 const handle=await fs.open(stage,'wx',0o600)
 try{await handle.writeFile(jsonBytes(journal));await handle.sync()}finally{await handle.close()}
 await fs.link(stage,active)
 assert.equal((await fs.lstat(active)).nlink,2)
 await f.close();await f.mount()
 const status=await f.svc.status(call);assert.equal(status.recoveryRequired,true);assert.equal(status.recoveryBlocked,false)
 await assert.rejects(f.svc.recover({...call,confirmRecoveryExclusive:()=>true,authorizeHuman:()=>false}),{code:'HUMAN_APPROVAL_REQUIRED'})
 assert.equal((await fs.lstat(active)).nlink,2)
 const r=await f.svc.recover({...call,confirmRecoveryExclusive:()=>true,authorizeHuman:x=>x.observed==='unchanged'})
 assert.equal(r.committed,false);assert.equal(r.status,'unchanged')
 await assert.rejects(fs.access(stage));await assert.rejects(fs.access(active))
 assert.deepEqual(await fs.readFile(f.skill),baseline);assert.equal(await f.skillTool(),'Allow nominal timing.')
})
