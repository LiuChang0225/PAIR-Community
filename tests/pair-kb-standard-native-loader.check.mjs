// Optional CI acceptance on the reviewed native 0.3 carrier, never the active entry.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { orderedStandard091Shutdown } from '../src/host/standard-091-owned-shutdown.ts'

const self=fileURLToPath(import.meta.url)
const standardDir=await realpath(new URL('../packages/pair-kb-standard/',import.meta.url))
const nativeRoot=process.env.PAIRKB_TEST_NATIVE_ROOT, preseal=process.env.PAIRKB_FIRST_RUN_PRESEAL
const reviewedBytes={
  descriptorSha256:'66595ce05cb448aa6d238d39f266b12284d5780b35f4e7ac41c586710455a518',
  engineSha256:'5f7e5029a0375316ab9521d078954e70393a80b9bf1d0cfd62ffa8706b926c18',
  sourceRevision:'3b254e031f04407d9b95c29c4defaffb3beac28e',
}
const url=path=>pathToFileURL(path).href
const api='/api/pair-knowledge/project-workbench/catalog'

async function nativeFixture(q, product, actualResources) {
  const anchor=join(product,'package.json'), installed=createRequire(anchor)
  const manifest=installed(anchor)
  assert.equal(manifest.name,'@pair/agent-runtime')
  assert.equal(manifest.version,'0.3.0-alpha.1')

  const profileDir=join(q,'profile'), modules=join(profileDir,'node_modules/@pair')
  const setupDir=join(modules,'native-standard-fixture')
  await mkdir(setupDir,{recursive:true,mode:0o700})
  await symlink(standardDir,join(modules,'kb-standard'),'dir')
  const put=(path,data)=>writeFile(path,data,{mode:0o600,flag:'wx'})
  await put(join(profileDir,'package.json'),JSON.stringify({name:'pair-isolated-native-standard',
    private:true,dependencies:{'@pair/native-standard-fixture':'0.0.0','@pair/kb-standard':'0.1.0'},
    dsh:{profile:{bundles:[]}}}))
  await put(join(profileDir,'cordis.patch.yml'),'[]\n')
  await put(join(setupDir,'package.json'),JSON.stringify({name:'@pair/native-standard-fixture',
    version:'0.0.0',type:'module',exports:'./index.mjs'}))
  const webRequire=createRequire(installed.resolve('@deepseek-ai/dsh-web-app/package.json'))
  const webserver=webRequire.resolve('@deepseek-ai/dsh-host-webserver')
  await put(join(setupDir,'index.mjs'),[
    'import * as web from '+JSON.stringify(url(webserver)),
    'export const name="pair-native-standard-fixture"',
    'export async function apply(ctx){',
    '  const peer={principal:{kind:"owner"},signal:new AbortController().signal}',
    '  ctx.on("webserver/authorize",request=>request.headers["x-qa-peer"]==="owner"',
    '    ?{kind:"allow",peer}:{kind:"deny",status:401})',
    '  await ctx.plugin(web.WebServer??web.default,{host:"127.0.0.1",port:0,compression:"none"}).await()',
    '}',
  ].join('\n'))
  const setup=join(q,'setup.patch.yml')
  await put(setup,"- insert:\n    - id: pair-native-standard-fixture\n      name: '@pair/native-standard-fixture'\n")
  const patch=fileURLToPath(new URL('../pair-overlays/30-knowledge.patch.yml',import.meta.url))

  const [{runProfile},{loadLayeredEnv,loadProfileDirectory},standard]=await Promise.all([
    import(url(join(product,'lib/profile-boot.js'))),
    import(url(installed.resolve('@deepseek-ai/dsh-app-boot'))),
    import(url(join(standardDir,'cordis.mjs'))),
  ])
  const environment=loadLayeredEnv('dsh')
  const hostLifetime=new AbortController()
  let workspace=new Map(['/pair/knowledge-native/index.html','/pair/wiki-native/workspace.json']
    .map(path=>[path,'a'.repeat(64)]))
  let fixtureApp=join(q,'Empty-fixture.app'),emptyDirectory
  if(actualResources){
    const descriptor=await readFile(join(actualResources,'pairkb-standard-091-production.json'))
    assert.equal(createHash('sha256').update(descriptor).digest('hex'),reviewedBytes.descriptorSha256)
    const prefix='dist/workbench'
    workspace=new Map(Object.entries(JSON.parse(descriptor).files)
      .filter(([p])=>p.startsWith(prefix+'/pair/')).map(([p,h])=>[p.slice(prefix.length),h]))
    fixtureApp=dirname(dirname(dirname(actualResources)))
    emptyDirectory=join(q,'standard-first-run-empty')
    await mkdir(emptyDirectory,{mode:0o700})
  }
  let starts=0,stops=0,nativeStops=0,catalogReads=0,actual
  const closeEntered=Promise.withResolvers(),releaseClose=Promise.withResolvers()
  // This loader fixture borrows the existing test-only capability entry. It
  // authenticates a synthetic PAIR peer; actualResources selects a REAL
  // Standard process, not an external release approval or an existing library.
  const armed=standard.stageOwnedStandard091Profile(environment,{
    composition:{kind:'reviewed-standard-091-production',app:fixtureApp,workspace},
    hostLifetime:hostLifetime.signal,startOwned:async signal=>{
      signal.throwIfAborted()
      starts++
      if(actualResources){
        const {bootFreshStandard091,takeFreshStandard091CordisRun}=await import('../src/host/standard-091-fresh-owner.ts')
        actual=await bootFreshStandard091({mode:'initialize-new-store',resourcesRoot:actualResources,
          reviewedBytes,emptyDirectory,lifetime:signal})
        assert.equal(actual.source,reviewedBytes.sourceRevision)
        assert.equal(actual.configuredModels,0)
        const realOwner=takeFreshStandard091CordisRun(actual)
        return {...realOwner,close:async()=>{stops++;await realOwner.close()},
          verifyEmptyCatalog:signal=>{catalogReads++;return realOwner.verifyEmptyCatalog(signal)}}
      }
      return {kind:'standard-091-owned',lifetime:hostLifetime.signal,documents:null,
        current:()=>!hostLifetime.signal.aborted,close:async()=>{
          stops++
          closeEntered.resolve()
          await releaseClose.promise
        }}
    },
  })
  let running
  const close=orderedStandard091Shutdown(()=>armed.drain(),()=>{
    const owned=running
    if(owned){nativeStops++;return owned.shutdown.shutdown(0)}
  })
  try {
    const profile=loadProfileDirectory('dsh',profileDir,anchor)
    running=await runProfile({environment,profile:'pair-isolated-native-standard',
      resolvedProfile:{profile,installAnchor:anchor},patchFiles:[setup,patch],args:[]})
    assert.equal(armed.active(),true)
    assert.equal(starts,1)
    armed.withdraw()
    const origin=running.ctx.get('webServer').getOrigin()
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/u)
    const denied=await fetch(origin+api)
    assert.equal(denied.status,401)
    await denied.arrayBuffer()
    assert.equal(catalogReads,0)
    const owner=await fetch(origin+api,{headers:{'x-qa-peer':'owner'}})
    assert.equal(owner.status,200)
    assert.deepEqual(await owner.json(),{mode:'unconfigured',projects:[]})
    if(actualResources){
      assert.equal(catalogReads,1)
      assert.equal(actual.current(),true)
      const writeDenied=await fetch(origin+api.replace(/catalog$/u,'create'),{
        method:'POST',headers:{'x-qa-peer':'owner',origin,'x-pair-knowledge':'1'},body:'{}',
      })
      assert.equal(writeDenied.status,404)
      await writeDenied.arrayBuffer()
      assert.equal(catalogReads,1)
      hostLifetime.abort()
      await close()
      assert.equal(actual.current(),false)
    }else{
      hostLifetime.abort()
      const closing=close()
      void closing.catch(()=>{})
      await closeEntered.promise
      assert.equal(nativeStops,0)
      assert.equal(armed.active(),false)
      // The same server is listening while the owner drains, but its route is gone.
      const retired=await fetch(origin+api,{headers:{'x-qa-peer':'owner'}})
      assert.equal(retired.status,404)
      await retired.arrayBuffer()
      releaseClose.resolve()
      await closing
    }
  } finally {
    hostLifetime.abort()
    releaseClose.resolve()
    try{await close()}finally{
      if(actual)await actual.close()
    }
  }
  assert.equal(armed.active(),false)
  assert.equal(stops,1)
  assert.equal(nativeStops,1)
  console.log(actualResources?'PAIR_NATIVE_REAL_EMPTY_OWNER_PASSED':'PAIR_NATIVE_STANDARD_FIXTURE_PASSED')
}

if(process.argv[2]==='--child-native-profile-fixture'){
  await nativeFixture(process.cwd(),await realpath(process.argv[3]),process.argv[4]&&await realpath(process.argv[4]))
}else{
  test('real native runProfile retires the owner route and drains the exact empty fixture before native shutdown',
    {skip:!nativeRoot},async t=>{
      const q=await mkdtemp(join(await realpath(tmpdir()),'pair-native-standard-profile-'))
      t.after(()=>rm(q,{recursive:true,force:true}))
      const result=await promisify(execFile)(process.execPath,[self,'--child-native-profile-fixture',await realpath(nativeRoot)],
        {cwd:q,env:{HOME:q,DSH_HOME:join(q,'state'),TMPDIR:q,PATH:dirname(process.execPath)+':/usr/bin:/bin'},
          timeout:55_000,maxBuffer:256*1024})
      assert.match(result.stdout,/(?:^|\n)PAIR_NATIVE_STANDARD_FIXTURE_PASSED(?:\n|$)/)
    })

  test('real Standard owner empty catalog is read through the native Cordis loader',
    {skip:!nativeRoot||!preseal,timeout:400_000},async t=>{
      const q=await mkdtemp(join(await realpath(tmpdir()),'pair-native-real-standard-'))
      let closed=false
      t.after(()=>closed?rm(q,{recursive:true,force:true}):undefined)
      const result=await promisify(execFile)(process.execPath,[
        self,'--child-native-profile-fixture',await realpath(nativeRoot),await realpath(preseal),
      ],{cwd:q,env:{HOME:q,DSH_HOME:join(q,'state'),TMPDIR:q,PATH:dirname(process.execPath)+':/usr/bin:/bin'},
        timeout:380_000,maxBuffer:256*1024})
      assert.match(result.stdout,/(?:^|\n)PAIR_NATIVE_REAL_EMPTY_OWNER_PASSED(?:\n|$)/)
      closed=true
    })
}
