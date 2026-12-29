// Qualification only: fixed, synthetic Skill bytes in a newly owned fixture.
// No installed PAIR profile, user Skill, policy/ACL change, product gate,
// arbitrary target path, new database or publication. Controlled worker exit
// is an application-process interruption, not a power-loss simulation.
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { writeSync } from 'node:fs'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'

const plat=process.platform,win=plat==='win32'
assert.equal(process.versions.node,'24.22.3')
assert.ok(['darwin-arm64','win32-x64'].includes(plat+'-'+process.arch))
const env=process.env
for(const k of ['PAIR_LITE_NATIVE_PREFIX','PAIR_KC_NATIVE_UPSTREAM','PAIR_KC_NATIVE_PLUGIN','PAIR_KC_PYTHON'])assert.ok(isAbsolute(env[k]??''),'Missing qualification path: '+k)
const prefix=await fs.realpath(env.PAIR_LITE_NATIVE_PREFIX),up=await fs.realpath(env.PAIR_KC_NATIVE_UPSTREAM)
const plugin=await fs.realpath(env.PAIR_KC_NATIVE_PLUGIN),python=await fs.realpath(env.PAIR_KC_PYTHON)
assert.equal(prefix,await fs.realpath(join(up,'apps/cli')))
assert.equal(JSON.parse(await fs.readFile(join(plugin,'package.json'),'utf8')).name,'@pair/kb-lite')
const source=fileURLToPath(new URL('../../',import.meta.url))
const ownScript=fileURLToPath(import.meta.url)
const sha=x=>createHash('sha256').update(x).digest('hex')
const json=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const id=x=>[String(x.dev),String(x.ino)].join(':')
const rawBaseline=Buffer.from('---\nname: synthetic-calibration\ndescription: Synthetic fixture review.\n---\nAllow nominal timing.\n')
const rawCandidate=Buffer.concat([rawBaseline,Buffer.from('Review the variant.\n')])
const suite=Buffer.from(JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
const gate=()=>true // synthetic owner callback only; no product authority exposed
const r=createRequire(join(prefix,'package.json'))
assert.equal(r('@deepseek-ai/cordis/package.json').version,'4.3.0')
const packageName='@deepseek-ai/dsh-session-persistence-jsonl'
const stockManifest=r(packageName+'/package.json')
assert.equal(stockManifest.version,'0.4.0-rc.1');assert.equal(stockManifest.license,'MIT')
assert.equal(stockManifest.exports['./src/*'],'./src/*')
const helperPath=await fs.realpath(r.resolve(packageName+'/src/win32.ts'))
const expectedSource=await fs.readFile(join(source,'vendor/dsh/packages/session/session-persistence-jsonl/src/win32.ts'))
const helperBytes=await fs.readFile(helperPath)
assert.equal(sha(helperBytes),sha(expectedSource),'Exact packed stock helper must match pinned vendored source')
const helper=await import(pathToFileURL(helperPath))
assert.equal(typeof helper.publishNewFileWin32,'function')
assert.equal(typeof helper.ensureDurableDirectoryWin32,'function')
// Source subpath is declared by the package. Main compiled entry does not
// export this helper; qualification does not add it to the product ABI.
const compiled=await import(pathToFileURL(r.resolve(packageName)))
assert.equal(typeof compiled.publishNewFileWin32,'undefined')

async function checkedDir(path){
  const s=await fs.lstat(path,{bigint:true})
  assert.ok(s.isDirectory()&&!s.isSymbolicLink()&&s.ino!==0n)
  assert.equal(await fs.realpath(path),path)
  return id(s)
}
async function regular(path){
  const s=await fs.lstat(path,{bigint:true})
  assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.ino!==0n)
  assert.equal(await fs.realpath(path),path)
  return s
}
async function mkdirFresh(path){
  // On Windows the existing stock helper creates native staged directories.
  await assert.rejects(fs.lstat(path),{code:'ENOENT'})
  if(win)await helper.ensureDurableDirectoryWin32(path)
  else await fs.mkdir(path,{mode:0o700})
  await checkedDir(path)
}
async function posixDir(path){const h=await fs.open(path,'r');try{await h.sync()}finally{await h.close()}}
async function publishNew(dir,name,record){
  // Proof-only fixed names, never supplied by a route or Agent.
  assert.match(name,/^(01-intent|01-observed|02-intent|02-observed|exclusive-probe)\.json$/)
  const pin=await checkedDir(dir),stage=join(dir,'stage-'+randomUUID()+'.json'),dest=join(dir,name),bytes=json(record)
  const h=await fs.open(stage,'wx',0o600);try{await h.writeFile(bytes);await h.sync()}finally{await h.close()}
  const before=await regular(stage)
  try{
    assert.equal(await checkedDir(dir),pin)
    if(win)await helper.publishNewFileWin32(stage,dest)
    else{await fs.link(stage,dest);await fs.unlink(stage);await posixDir(dir)}
    const after=await regular(dest);assert.equal(id(after),id(before))
    assert.deepEqual(await fs.readFile(dest),bytes)
    assert.equal(await checkedDir(dir),pin)
    await assert.rejects(fs.lstat(stage),{code:'ENOENT'})
  }catch(error){
    // Only cleanup this exact synthetic staged member if still present.
    const current=await fs.lstat(stage,{bigint:true}).catch(e=>{if(e.code!=='ENOENT')throw e;return null})
    if(current&&id(current)===id(before)&&current.nlink===1n&&Buffer.from(await fs.readFile(stage)).equals(bytes))await fs.unlink(stage)
    throw error
  }
  return sha(bytes)
}
async function readRecord(dir,name){
  const path=join(dir,name),before=await regular(path),bytes=await fs.readFile(path)
  const after=await regular(path);assert.equal(id(after),id(before));assert.equal(after.size,before.size)
  const record=JSON.parse(bytes.toString('utf8'));assert.deepEqual(json(record),bytes)
  return record
}
async function load(pkg,folder,sub=''){
  const manifest=join(up,'packages',folder,'package.json'),p=JSON.parse(await fs.readFile(manifest,'utf8'))
  assert.equal(p.name,'@deepseek-ai/'+pkg);assert.equal(p.version,'0.4.0-rc.1')
  return import(pathToFileURL(createRequire(manifest).resolve(p.name+sub)))
}
const moduleAt=p=>import(pathToFileURL(join(plugin,p)))
const {createNativeWikiSkill}=await moduleAt('host/kc-wikiskill-native.mjs')
const {loadQualifiedNativeMaskScanner}=await moduleAt('host/native-mask-scanner.mjs')
async function mount(root){
  const cwd=join(root,'workspace'),profile=join(root,'profile'),jobs=join(root,'jobs'),skill=join(cwd,'.agents/skills/synthetic-calibration/SKILL.md')
  await checkedDir(cwd);await checkedDir(profile);await regular(skill)
  const {Context}=await import(pathToFileURL(r.resolve('@deepseek-ai/cordis')))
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
  const host=new Context(),ac=new AbortController()
  host.provide('agents',{get:()=>undefined})
  host.provide('workingDirectory',{host:()=>undefined,get:()=>cwd,ensure:async()=>cwd})
  for(const p of [SessionDataService,SessionProjections,SystemPrompt,ToolsService,Skills])await host.plugin(p).await()
  host.tools.setRoot(new NativeToolRegistry())
  await host.plugin(SandboxPolicyService,{mode:'workspace-write',workspaceRoot:cwd}).await()
  await host.plugin(SandboxedFileSystem).await()
  await host.plugin(filesystem,{dshHome:join(profile,'dsh'),agentsHome:join(profile,'agents'),watch:true}).await()
  await host.plugin(toolSkill).await()
  const agent={id:'synthetic-qualification',session:{id:'synthetic-qualification',header:{cwd},surface:{nodes:[]},seq:0,snapshotEvents:()=>[],eventAt:()=>undefined}}
  let world,wiki
  await host.plugin({name:'synthetic-intent-qualification',inject:['skills','tools','fs','sandboxPolicy','workingDirectory'],apply(c){world=createScope(c,agent);agent.ctx=world.ctx;world.ctx.get('tools').setRoot(new NativeToolRegistry())}}).await()
  async function observe(){
    assert.equal(scopeOf(agent.ctx),agent);assert.ok(!ac.signal.aborted&&gate())
    const f=agent.ctx.get('fs'),policy=agent.ctx.get('sandboxPolicy').resolve({session:agent.session})
    assert.equal(policy.mode,'workspace-write');assert.equal(policy.workspaceRoot,cwd);assert.equal(policy.sessionId,agent.session.id)
    const target=await f.resolve(skill,{signal:ac.signal}),stat=await f.stat(target,ac.signal)
    assert.equal(f.processPath(target),skill);assert.equal(stat.type,'file');assert.ok(stat.version)
    const bytes=Buffer.from(await f.readBytes(target,ac.signal,1024*1024));assert.deepEqual(bytes,await fs.readFile(skill))
    assert.equal((await f.stat(target,ac.signal)).version,stat.version)
    return {f,policy,target,version:stat.version,bytes,sha:sha(bytes)}
  }
  async function waitLoaded(bytes){
    const expected=bytes.equals(rawBaseline)?'Allow nominal timing.':'Allow nominal timing.\nReview the variant.'
    const end=Date.now()+5000
    do{
      const res=(await host.tools.execute({agent,signal:ac.signal,calls:[{type:'tool-call',id:'load-'+randomUUID(),name:'skill',arguments:JSON.stringify({name:'synthetic-calibration'})}]})).results[0].result
      if(!res.isError&&res.value.content.trim()===expected)return true
      await new Promise(resolve=>setTimeout(resolve,100))
    }while(Date.now()<end)
    assert.fail('Actual stock Skill provider/tool did not observe expected content')
  }
  async function write(before,after){
    const current=await observe();assert.equal(current.version,before.version);assert.equal(current.sha,before.sha)
    const receipt=await current.f.writeBytes(current.target,after,{kind:'replaceIfVersion',version:current.version},ac.signal,current.policy)
    assert.equal(receipt.operation,'update')
    const actual=await observe();assert.deepEqual(actual.bytes,after);await waitLoaded(after)
    return actual
  }
  async function evaluation(){
    wiki=createNativeWikiSkill({kcRoot:join(plugin,'vendor/knowledge-compiler'),pythonPath:python,jobRoot:jobs,signal:ac.signal,scanner:await loadQualifiedNativeMaskScanner(prefix)})
    const ctx={scope:'synthetic-qualification',taskSignal:ac.signal,guard:gate}
    const select=(role,fileName,bytes)=>wiki.selectFile({...ctx,role,fileName,bytes,confirmedRedacted:true,authorizeSelection:gate})
    const b=await select('baseline','baseline.md',rawBaseline),c=await select('candidate','candidate.md',rawCandidate),s=await select('suite','suite.json',suite)
    const ev=await wiki.evaluate({...ctx,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,authorizeEvaluation:gate})
    assert.equal(ev.decision,'ACCEPTED');assert.equal(ev.baselineVersion.sha256,sha(rawBaseline));assert.equal(ev.candidateVersion.sha256,sha(rawCandidate))
    const review=await wiki.review({...ctx,candidateId:ev.candidateId,reviewDigest:ev.reviewDigest,decision:'retain-candidate',humanApproval:gate})
    assert.equal(review.decision,'retain-candidate')
    return {evaluationId:ev.candidateId,reviewId:review.reviewId,reviewDigest:ev.reviewDigest,receiptDigest:review.receiptDigest,decision:ev.decision}
  }
  return {observe,write,waitLoaded,evaluation,close:async()=>{ac.abort();await wiki?.close();await world.dispose();await host.fiber.dispose()}}
}
function makeIntent(seq,choice,evaluation,before,after,approval){
  const exact={seq,choice,actor:'synthetic-owner',target:'synthetic-calibration',evaluation,fromSha256:before.sha,toSha256:sha(after),version:before.version}
  assert.equal(approval(exact),true,'Separate exact synthetic consent required')
  return {...exact,approvalDigest:sha(json(exact)),beforeBase64:before.bytes.toString('base64'),afterBase64:after.toString('base64')}
}
function validateIntent(intent,seq,choice){
  const {approvalDigest,beforeBase64,afterBase64,...exact}=intent
  assert.equal(sha(json(exact)),approvalDigest)
  assert.equal(exact.seq,seq);assert.equal(exact.choice,choice);assert.equal(exact.actor,'synthetic-owner');assert.equal(exact.target,'synthetic-calibration');assert.equal(exact.evaluation.decision,'ACCEPTED')
  assert.equal(sha(Buffer.from(beforeBase64,'base64')),exact.fromSha256);assert.equal(sha(Buffer.from(afterBase64,'base64')),exact.toSha256)
}
async function resolveIntent(dir,seq,session,approval){
  const intent=await readRecord(dir,seq+'-intent.json'),actual=await session.observe()
  validateIntent(intent,seq,seq==='02'?'rollback':'activate')
  assert.ok([intent.fromSha256,intent.toSha256].includes(actual.sha),'Unknown state stays unresolved')
  const observed=actual.sha===intent.toSha256?'changed':'unchanged'
  const exact={seq,intentSha256:sha(json(intent)),approvalDigest:intent.approvalDigest,observed,actualSha256:actual.sha}
  assert.equal(approval(exact),true,'Separate recovery/observed-result consent required')
  await session.waitLoaded(actual.bytes)
  await publishNew(dir,seq+'-observed.json',{...exact,observedReceiptSha256:sha(json(exact))})
  return observed
}
async function fixture(root,marker){
  await mkdirFresh(root)
  for(const rel of ['workspace','workspace/.agents','workspace/.agents/skills','workspace/.agents/skills/synthetic-calibration','workspace/.dsh','workspace/.dsh/skills','profile','profile/dsh','profile/dsh/skills','profile/agents','profile/agents/skills','jobs','journal'])await mkdirFresh(join(root,rel))
  await fs.writeFile(join(root,'workspace/.agents/skills/synthetic-calibration/SKILL.md'),rawBaseline,{flag:'wx',mode:0o600})
  await fs.writeFile(join(root,'synthetic-marker'),marker,{flag:'wx',mode:0o600})
}
const args=process.argv.slice(2)
if(args[0]==='--worker'){
  assert.equal(args.length,4)
  const mode=args[1],root=resolve(args[2]),marker=args[3]
  assert.ok(['before','after'].includes(mode));assert.match(marker,/^[0-9a-f-]{36}$/)
  assert.equal(await fs.readFile(join(root,'synthetic-marker'),'utf8'),marker)
  const session=await mount(root),dir=join(root,'journal')
  const before=await session.observe();assert.deepEqual(before.bytes,rawBaseline)
  const ev=await session.evaluation()
  const approval=exact=>exact.actor==='synthetic-owner'&&exact.fromSha256===sha(rawBaseline)&&exact.toSha256===sha(rawCandidate)&&exact.evaluation.decision==='ACCEPTED'
  assert.throws(()=>makeIntent('01','activate',ev,before,rawCandidate,()=>false),/consent required/)
  assert.equal((await session.observe()).sha,sha(rawBaseline))
  await assert.rejects(fs.lstat(join(dir,'01-intent.json')),{code:'ENOENT'})
  const intent=makeIntent('01','activate',ev,before,rawCandidate,approval)
  await publishNew(dir,'01-intent.json',intent)
  if(mode==='after')await session.write(before,rawCandidate)
  // Deliberately stop this owned worker without normal plugin/host cleanup.
  // Parent waits for exit before observing the native Skill in a fresh host.
  // No OS kill, power cut, remote/real profile mutation or policy change.
  writeSync(1,'controlled-'+mode+'-exit\n')
  process.exit(91)
}
assert.equal(args.length,2,'Expected fresh qualification fixture path and fresh receipt path')
const root=resolve(args[0]),receiptPath=resolve(args[1]);assert.notEqual(root,receiptPath)
assert.ok(relative(root,receiptPath).startsWith('..'+sep),'Keep receipt outside test fixture')
await assert.rejects(fs.lstat(receiptPath),{code:'ENOENT'})
await mkdirFresh(root)
const cases=[]
for(const mode of ['before','after']){
  const dir=join(root,mode),marker=randomUUID();await fixture(dir,marker)
  const childEnv={PAIR_LITE_NATIVE_PREFIX:prefix,PAIR_KC_NATIVE_UPSTREAM:up,PAIR_KC_NATIVE_PLUGIN:plugin,PAIR_KC_PYTHON:python,HOME:dir,USERPROFILE:dir,TMP:dir,TEMP:dir,TMPDIR:dir, ...(win?{SystemRoot:env.SystemRoot??env.SYSTEMROOT}:{})}
  const child=spawnSync(process.execPath,[ownScript,'--worker',mode,dir,marker],{cwd:dir,env:childEnv,encoding:'utf8',timeout:90000,shell:false,windowsHide:true})
  assert.equal(child.status,91,(child.error?.message??'')+' '+child.stderr+' '+child.stdout)
  assert.equal(child.stdout.trim(),'controlled-'+mode+'-exit')
  const journal=join(dir,'journal'),intent=await readRecord(journal,'01-intent.json')
  validateIntent(intent,'01','activate')
  // Two ordinary competing publishers for a new journal name: exactly
  // one complete private record must obtain the exclusive destination.
  const contenders=[{synthetic:'first'},{synthetic:'second'}]
  const outcomes=await Promise.allSettled(contenders.map(value=>publishNew(journal,'exclusive-probe.json',value)))
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(outcomes.find(x=>x.status==='rejected').reason.code,'EEXIST')
  assert.deepEqual(await readRecord(journal,'exclusive-probe.json'),contenders[outcomes.findIndex(x=>x.status==='fulfilled')])
  // Exclusive ordinary publication collision must leave exact intent bytes.
  await assert.rejects(publishNew(journal,'01-intent.json',intent),{code:'EEXIST'})
  assert.deepEqual(await readRecord(journal,'01-intent.json'),intent)
  const session=await mount(dir)
  try{
    const current=await session.observe(),expected=mode==='before'?rawBaseline:rawCandidate
    assert.deepEqual(current.bytes,expected);await session.waitLoaded(expected)
    // Declined explicit recovery leaves immutable intent and bytes untouched.
    await assert.rejects(resolveIntent(journal,'01',session,()=>false),/consent required/)
    await assert.rejects(fs.lstat(join(journal,'01-observed.json')),{code:'ENOENT'})
    assert.equal((await session.observe()).sha,sha(expected))
    const observed=await resolveIntent(journal,'01',session,x=>x.actualSha256===sha(expected)&&x.observed===(mode==='before'?'unchanged':'changed'))
    assert.equal(observed,mode==='before'?'unchanged':'changed')
    // The real Skill bytes must not be rewritten by recovery.
    assert.equal((await session.observe()).version,current.version)
    if(mode==='after'){
      const before=await session.observe()
      assert.throws(()=>makeIntent('02','rollback',intent.evaluation,before,rawBaseline,()=>false),/consent required/)
      const back=makeIntent('02','rollback',intent.evaluation,before,rawBaseline,x=>x.fromSha256===sha(rawCandidate)&&x.toSha256===sha(rawBaseline))
      await publishNew(journal,'02-intent.json',back)
      await session.write(before,rawBaseline)
      assert.equal(await resolveIntent(journal,'02',session,x=>x.observed==='changed'&&x.actualSha256===sha(rawBaseline)),'changed')
    }
    cases.push({controlledExit:mode,exclusiveCollision:true,exclusiveCompetingPublication:true,declinedAdmissionPreserved:true,declinedRecoveryPreserved:true,observed,recoveryDidNotReplay:true,explicitRollback:mode==='after'})
  }finally{await session.close()}
  const fresh=await mount(dir);try{assert.deepEqual((await fresh.observe()).bytes,rawBaseline);await fresh.waitLoaded(rawBaseline)}finally{await fresh.close()}
}
const receipt={scope:'ordinary synthetic current authority and application process interruption only',platform:plat+'-'+process.arch,node:process.versions.node,
  stockPackage:packageName+'@0.4.0-rc.1',stockLicense:stockManifest.license,stockSourceSubpath:'./src/win32.ts',stockSourceSha256:sha(helperBytes),compiledMainExportsHelper:false,
  publication:win?'actual pinned stock Windows write-through no-overwrite publication':'POSIX comparison only; no Windows call',
  actualNativeCas:true,actualOriginalKcEvaluator:true,actualProviderReload:true,cases,windowsNativeNamespaceObserved:win,
  windowsStorageQualified:false,powerLossQualified:false,releaseQualified:false,productActivationChanged:false}
await fs.writeFile(receiptPath,json(receipt),{flag:'wx',mode:0o600})
console.log(JSON.stringify(receipt))
