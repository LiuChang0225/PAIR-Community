import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFile, realpath } from 'node:fs/promises'

const prefix = process.env.PAIR_LITE_NATIVE_PREFIX
const up = process.env.PAIR_KC_NATIVE_UPSTREAM
const skip = !prefix || !up
// QA-only input from the trusted native staging/packaging test operator.
// When provided, run the actual distributed module and pinned original bytes,
// not an implicit comparison to the development source tree.
const pluginRoot = await realpath(process.env.PAIR_KC_NATIVE_PLUGIN ?? fileURLToPath(new URL('../',import.meta.url)))
const { inspectOriginalKc, readOriginalSkill, readOriginalWorkspaceRule } = await import(pathToFileURL(join(pluginRoot,'runtime/kc-original-runner.mjs')).href)
const { installOriginalKcSkills } = await import(pathToFileURL(join(pluginRoot,'host/kc-native-skills.mjs')).href)
const kcRoot = join(pluginRoot,'vendor/knowledge-compiler')
if (process.env.PAIR_KC_REQUIRE_NATIVE === '1') {
  assert.ok(!skip,'Exact genuine provider paths required; no skipped qualification')
  assert.ok(process.env.PAIR_KC_NATIVE_PLUGIN,'Exact staged native plugin root required')
  assert.equal(process.versions.node,'24.22.3','Use the candidate native Node')
  assert.ok(['darwin-arm64','win32-x64'].includes(process.platform+'-'+process.arch),'Supported native component qualification host required')
  assert.equal(await realpath(prefix),await realpath(join(up,'apps/cli')),'Stock module and CLI roots must be the same actual runtime')
  assert.equal(JSON.parse(await readFile(join(pluginRoot,'package.json'),'utf8')).name,'@pair/kb-lite')
}
const ids = ['distill-session','ingest','knowledge-compiler','vault-correct','vault-graph','vault-lint','vault-pull','vault-query','vault-share','wikiskill']
const names = ids.map(id => 'kc-' + id)
const hash = s => createHash('sha256').update(s).digest('hex')
async function hostFixture(t, tool = false) {
  const r = createRequire(join(prefix,'package.json'))
  assert.equal(r('@deepseek-ai/cordis/package.json').version,'4.3.0')
  const { Context } = await import(pathToFileURL(r.resolve('@deepseek-ai/cordis')))
  const load = async (pkg,folder,sub='') => {
    const manifest = join(up,'packages',folder,'package.json')
    const p = JSON.parse(await readFile(manifest,'utf8'))
    assert.equal(p.name,'@deepseek-ai/'+pkg); assert.equal(p.version,'0.4.0-rc.1')
    return import(pathToFileURL(createRequire(manifest).resolve(p.name+sub)))
  }
  const { createScope, scopeOf } = await load('dsh-scope','core/scope')
  const { default: Skills, renderSkillContent } = await load('dsh-skill','skill/skill')
  const host = new Context()
  t.after(() => host.fiber.dispose())
  await host.plugin(Skills).await()
  let native
  if (tool) {
    const { SessionDataService } = await load('dsh-session-data','core/session-data')
    const { default: SessionProjections } = await load('dsh-session-projection','session/session-projection')
    const { default: SystemPrompt } = await load('dsh-system-prompt','core/system-prompt')
    const { default: ToolsService } = await load('dsh-tools','core/tools')
    const { NativeToolRegistry } = await load('dsh-tools','core/tools','/pipeline')
    const { agentEvents } = await load('dsh-agent','core/agent')
    const { createUserMessage } = await load('dsh-llm','llm/llm')
    const toolSkill = await load('dsh-tool-skill','skill/tool-skill')
    // Synthetic in-memory Agent identities/workdir only. The registry,
    // Cordis, scope, event dispatch, skill loader and tools are real host code.
    host.provide('agents', { get: () => undefined })
    host.provide('workingDirectory', { host: () => undefined, ensure: async agent => agent.session.header.cwd })
    for (const p of [SessionDataService, SessionProjections, SystemPrompt, ToolsService]) await host.plugin(p).await()
    host.tools.setRoot(new NativeToolRegistry())
    await host.plugin(toolSkill).await()
    native={NativeToolRegistry,agentEvents,createUserMessage}
  }
  async function agent(id = 'agent') {
    const a = { id, session:{ id, header:{cwd:kcRoot}, surface:{nodes:[]}, seq:0, eventAt:()=>undefined } }
    const ac = new AbortController()
    let world
    const fiber = host.plugin({name:'kc-native-test-'+id,inject:tool?['skills','tools']:['skills'],apply(c){
      world=createScope(c,a);a.ctx=world.ctx
      if(native)world.ctx.get('tools').setRoot(new native.NativeToolRegistry())
    }})
    await fiber.await()
    t.after(async () => { ac.abort(); await world.dispose() })
    return {a,world,ac}
  }
  const opts=(a,signal)=>({agent:a,kcRoot,signal,scopeOf})
  return {host,agent,opts,createScope,scopeOf,renderSkillContent,native}
}
test('native official DSH 0.4 RC1 SkillRegistry mounts every real pinned KC body once on an authorized actual sibling scope; dispose/revoke never changes global or sibling skills', {skip,timeout:90000}, async t => {
  const source=await inspectOriginalKc({kcRoot})
  assert.deepEqual(source.skills.map(s=>s.id).sort(),ids)
  const rule=await readOriginalWorkspaceRule({kcRoot});assert.equal(rule.path,'rules/AGENTS.md');assert.equal(hash(rule.markdown),rule.sha256)
  const {host,agent,opts,renderSkillContent}=await hostFixture(t)
  const {a,world,ac}=await agent('eligible'),{a:b,ac:bc}=await agent('other')
  // Ordinary user's unaliased Skill is not replaced by the KC alias mount.
  const ordinary=host.skills.register({name:'ingest',description:'Synthetic existing user skill',source:'runtime',content:'user body'})
  const off=await installOriginalKcSkills(opts(a,ac.signal))
  const summary=await host.skills.list({scope:a})
  assert.deepEqual(summary.filter(x=>x.provider==='pair-kb-lite-kc').map(x=>x.name).sort(),names)
  assert.deepEqual((await host.skills.list()).map(x=>x.name),['ingest'])
  assert.deepEqual((await host.skills.list({scope:b})).map(x=>x.name),['ingest'])
  for(const item of source.skills) {
    const raw=await readOriginalSkill({kcRoot,skill:item.id})
    const actual=await host.skills.get('kc-'+item.id,{scope:a})
    assert.equal(actual.provider,'pair-kb-lite-kc')
    assert.equal(actual.source,'runtime')
    assert.ok(actual.description.length>20)
    assert.equal(actual.path,undefined);assert.equal(actual.resourceBase,undefined)
    assert.deepEqual(actual.invocation,{userInvocable:true,modelInvocable:true})
    assert.deepEqual(actual.metadata,{originalId:item.id,originalPath:item.path,sha256:item.sha256,upstream:source.source,version:source.version,commit:source.commit,originalRulePath:rule.path,originalRuleSha256:rule.sha256})
    assert.ok(actual.content.includes(rule.markdown+'\n--- End PAIR integration note; exact original SKILL.md follows ---'))
    const marker='--- End PAIR integration note; exact original SKILL.md follows ---\n\n'
    assert.ok(actual.content.includes(marker))
    assert.equal(actual.content.slice(actual.content.indexOf(marker)+marker.length),raw.markdown)
    assert.equal(hash(actual.content.slice(actual.content.indexOf(marker)+marker.length)),item.sha256)
    assert.match(actual.content,/current authorized PAIR task/)
    assert.match(actual.content,/pair_kb_lite_original_read/)
    assert.match(actual.content,/Only a separate explicit human review in PAIR can approve\/publish/)
    assert.ok(renderSkillContent(actual).includes(`<skill_content name="kc-${item.id}">`))
    assert.equal(await host.skills.get('kc-'+item.id),undefined)
    assert.equal(await host.skills.get('kc-'+item.id,{scope:b}),undefined)
  }
  assert.equal((await host.skills.get('ingest',{scope:a})).content,'user body')
  await assert.rejects(installOriginalKcSkills(opts(a,ac.signal)),{code:'KC_NATIVE_SKILLS_MOUNTED'})
  // A second authorized task may have all ten independently.
  const offB=await installOriginalKcSkills(opts(b,bc.signal))
  ac.abort();off();off()
  assert.deepEqual((await host.skills.list({scope:a})).map(x=>x.name),['ingest'])
  assert.equal((await host.skills.list({scope:b})).filter(x=>x.provider==='pair-kb-lite-kc').length,10)
  offB();offB()
  assert.deepEqual((await host.skills.list({scope:b})).map(x=>x.name),['ingest'])
  // Agent fiber disposal has the same behavior.
  const renewed=new AbortController()
  const again=await installOriginalKcSkills(opts(a,renewed.signal));await world.dispose()
  assert.deepEqual((await host.skills.list({scope:a})).map(x=>x.name),['ingest'])
  again();ordinary()
  assert.deepEqual(await host.skills.list(),[])
})
test('reject unscoped or preset scope and existing alias collision; no partial registration', {skip,timeout:90000}, async t => {
  const {host,agent,opts,createScope}=await hostFixture(t)
  const {a,ac}=await agent('collide')
  const global={ctx:host}
  await assert.rejects(installOriginalKcSkills(opts(global,ac.signal)),{code:'KC_NATIVE_AGENT_SCOPE_REQUIRED'})
  const wrong=createScope(host,{preset:'wrong'});t.after(()=>wrong.dispose())
  await assert.rejects(installOriginalKcSkills(opts({ctx:wrong.ctx},ac.signal)),{code:'KC_NATIVE_AGENT_SCOPE_REQUIRED'})
  const same=host.skills.register({name:'kc-ingest',description:'Synthetic existing alias',source:'runtime',content:'existing'})
  await assert.rejects(installOriginalKcSkills(opts(a,ac.signal)),{code:'KC_NATIVE_SKILLS_COLLISION'})
  assert.deepEqual((await host.skills.list({scope:a})).map(x=>x.name),['kc-ingest'])
  assert.equal((await host.skills.get('kc-ingest',{scope:a})).content,'existing')
  same()
  // Existing scoped alias cannot be replaced by the official first-wins effect.
  const scoped=a.ctx.get('skills').register({name:'kc-vault-query',description:'Scoped collision',source:'runtime',content:'private original'})
  await assert.rejects(installOriginalKcSkills(opts(a,ac.signal)),{code:'KC_NATIVE_SKILLS_COLLISION'})
  assert.equal((await host.skills.get('kc-vault-query',{scope:a})).content,'private original')
  scoped()
  assert.deepEqual(await host.skills.list({scope:a}),[])
})
test('abort during native registration notification rolls back all partial effects and allows a new grant', {skip,timeout:90000}, async t => {
  const {host,agent,opts}=await hostFixture(t)
  const {a,ac}=await agent('abort')
  const offSignal=host.on('skills/change',()=>{if(!ac.signal.aborted)ac.abort()})
  await assert.rejects(installOriginalKcSkills(opts(a,ac.signal)),{name:'AbortError'})
  offSignal()
  assert.deepEqual(await host.skills.list({scope:a}),[])
  assert.deepEqual(await host.skills.list(),[])
  const next=new AbortController(),off=await installOriginalKcSkills(opts(a,next.signal))
  assert.equal((await host.skills.list({scope:a})).length,10)
  off()
})
test('the real DSH 0.4 RC1 skill tool and user slash invocation load exact original Skill body only for the eligible Agent; ordinary text and revoked/other scopes do not load it', {skip,timeout:90000}, async t => {
  const {host,agent,opts,native}=await hostFixture(t,true)
  const {a,ac}=await agent('tool'),{a:b,ac:bc}=await agent('unbound')
  const off=await installOriginalKcSkills(opts(a,ac.signal))
  const run=async(subject,id,name,signal)=>(await host.tools.execute({agent:subject,signal,calls:[{type:'tool-call',id,name:'skill',arguments:JSON.stringify({name})}]})).results[0].result
  const {agentEvents,createUserMessage}=native
  const gesture=async (subject,name,source,signal)=>{
    const msg=createUserMessage({content:[{type:'text',text:'/'+name}],source})
    return await agentEvents(host,subject).waterfall('agent/pre-step',{modelSelection:{provider:'synthetic',model:'synthetic'},messages:[msg],turn:1,step:1,signal},()=>Promise.resolve({kind:'enter',messages:[msg]}))
  }
  for(const id of ids){
    const name='kc-'+id,raw=await readOriginalSkill({kcRoot,skill:id})
    const actual=await run(a,'load-'+id,name,ac.signal)
    assert.equal(actual.isError,false,JSON.stringify(actual))
    assert.equal(actual.value.name,name)
    assert.equal(actual.value.provider,'pair-kb-lite-kc')
    assert.ok(actual.value.content.endsWith(raw.markdown))
    assert.equal(hash(actual.value.content.slice(-raw.markdown.length)),raw.sha256)
    assert.ok(actual.content.some(block=>block.type==='text'&&block.text.includes(raw.markdown)))
    const denied=await run(b,'wrong-agent-'+id,name,bc.signal)
    assert.equal(denied.isError,true)
    assert.ok(!JSON.stringify(denied).includes(raw.markdown))
    const user=await gesture(a,name,{kind:'user'},ac.signal)
    const invocation=user.messages.find(m=>m.source.kind==='skill-invocation')
    assert.equal(invocation?.source.name,name)
    assert.ok(invocation.content[0].text.includes(raw.markdown))
    const catalog=user.messages.find(m=>m.source.kind==='skill-catalog')
    assert.deepEqual(catalog?.source.entries.map(x=>x.name).sort(),names)
    const notUser=await gesture(a,name,{kind:'skill-catalog',form:'catalog',entries:[]},ac.signal)
    assert.ok(!notUser.messages.some(m=>m.source.kind==='skill-invocation'))
    const wrong=await gesture(b,name,{kind:'user'},bc.signal)
    assert.ok(!wrong.messages.some(m=>m.source.kind==='skill-invocation'))
  }
  off()
  for(const name of names)assert.equal((await run(a,'revoked-'+name,name,ac.signal)).isError,true)
})
