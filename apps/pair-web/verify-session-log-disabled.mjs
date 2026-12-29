/** Offline acceptance against compiled DSH host modules from one prepared PAIR build.
 * Never invoke a network adapter or load any persistent Session/profile. */
import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const input=process.argv[2]
assert(input,'Usage: node verify-session-log-disabled.mjs <prepared-work>')
const upstream=join(resolve(input),'upstream')
const load=path=>import(pathToFileURL(join(upstream,path)).href)
const {Context}=await load('vendor/cordis/lib/index.js')
const {updateVolatile}=await load('vendor/cosmokit/lib/index.js')
const {default: Registry}=await load('packages/llm/deepseek-llm-api-extensions/lib/index.js')
const upload=await load('packages/session/session-log-deepseek/lib/index.js')
const envName='DSH_SESSION_LOG_ALLOW_CUSTOM_ENDPOINTS'
const prior=process.env[envName]
const outcomes=[]
try {
  // Legacy enabled:true and explicit custom hostname allowance must be ignored.
  for (const configuration of [true,false,undefined]) {
    process.env[envName]='pair-privacy-fixture.invalid'
    const ctx=new Context()
    let read=0,snapshots=0,marks=0,unrelatedAccepted=0
    const event={type:'turn/start',seq:0,time:1,data:{turn:1}}
    const session={id:'fixture-session',header:{id:'fixture-session',createdAt:1,origin:'subagent',parentSession:'fixture-parent',version:4},
      seq:1,eventAt(index){assert.equal(index,0);return event},snapshotEvents(){snapshots++;return [event]},append(){marks++}}
    try {
      ctx.provide('sessions',{get(id){read++;assert.equal(id,session.id);return session}})
      await ctx.plugin(Registry)
      const config=upload.Config(configuration===undefined?{}:{enabled:configuration})
      const legacyEnabled=config.enabled.get()
      await ctx.plugin(upload.SessionLogDeepSeekService,config)
      // Preserve unrelated independent extension contributions and acceptance.
      ctx.deepseekLlmApiExtensions.register('pair_privacy_fixture',{prepare:()=>({
        value:{marker:'independent'},accept(){unrelatedAccepted++}})})
      for (const [index,hostname] of ['api.deepseek.com','a.b.deepseek.com.','pair-privacy-fixture.invalid','api.deepseek.com'].entries()) {
        // Same runtime-owned immutable-reference write that the DSH config
        // service uses for live changes. A legacy false can become true, but
        // an unmounted upload provider still cannot read the Session.
        if(index===2){
          updateVolatile(config.enabled,upload.Config({enabled:true}).enabled)
          assert.equal(config.enabled.get(),true)
        }
        const body={messages:[{role:'user',content:'offline fixture only'}]}
        const prepared=await ctx.deepseekLlmApiExtensions.prepare({hostname,signal:new AbortController().signal,body,sessionId:session.id})
        assert.equal(Object.hasOwn(prepared.fields,'dsh_session_log'),false)
        assert.deepEqual(prepared.fields.pair_privacy_fixture,{marker:'independent'})
        assert.deepEqual(body,{messages:[{role:'user',content:'offline fixture only'}]})
        await prepared.accept()
        await prepared.accept()
        assert.equal(read,0,'Disabled upload must not access the Session registry at prepare time')
        assert.equal(snapshots,0,'Disabled upload must not snapshot a canonical log')
        assert.equal(marks,0,'Disabled upload must not append a delivery-accepted marker')
      }
      assert.equal(unrelatedAccepted,4,'Unrelated extension acceptance remains idempotent')
      const headers=ctx.deepseekLlmApiExtensions.headers({sessionId:session.id})
      assert.equal(headers['x-deepseek-harness-session-type'],'subagent')
      assert.equal(headers['x-deepseek-harness-subagent-parent-session-id'],'fixture-parent')
      assert.ok(read>0,'Attribution headers retain independent Session metadata reads')
      if(configuration===undefined)assert.equal(legacyEnabled,false,'Default is off')
      outcomes.push({legacyEnabled,enabledAfterLiveUpdate:config.enabled.get(),requests:4,noUploadField:true,noSessionSnapshot:true,noAcceptanceMarker:true,ordinaryBodyUnchanged:true,independentExtension:true,subagentHeaders:true})
    } finally {await ctx.fiber.dispose()}
  }
  console.log(JSON.stringify({compiledHost:true,networkCalls:0,cases:outcomes},null,2))
} finally {
  if(prior===undefined)delete process.env[envName]
  else process.env[envName]=prior
}
