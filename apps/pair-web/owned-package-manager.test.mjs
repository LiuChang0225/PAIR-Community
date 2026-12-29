import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,mkdtemp,realpath,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {launchArgs,sourceHostArgs} from '../../scripts/pair-web.mjs'
import {ownedPackageManager} from './owned-package-manager.mjs'
const existing=process.env.PAIR_TEST_OWNED_PNPM_UPSTREAM
const temp=async t=>{const r=await realpath(await mkdtemp(join(tmpdir(),'pair-owned-pnpm-')));t.after(()=>rm(r,{recursive:true,force:true}));return r}

test('source carrier preserves actual upstream native CLI argv and inserts only owned launcher, no shell',()=>{
 for(const [platform,cli] of [['darwin','/private/some prepared/bin.js'],['win32','D:\\PAIR Build\\upstream\\apps\\cli\\lib\\bin.js']]){
  const options={platform,cli,port:'49275',open:false}
  const original=launchArgs(options),actual=sourceHostArgs(options),at=original.indexOf(cli)
  assert.deepEqual(actual.slice(0,at),original.slice(0,at))
  assert(actual[at].endsWith('pair-web-host.mjs'))
  assert.deepEqual(actual.slice(at+1),original.slice(at))
  assert(!actual.some(a=>/powershell|cmd\.exe|--disable-auth/i.test(a)))
 }
})
test('source launcher refuses any pnpm symlink outside its prepared workspace dependency graph',async t=>{
 const root=await temp(t),upstream=join(root,'build'),outside=join(root,'outside'),modules=join(upstream,'node_modules')
 await mkdir(modules,{recursive:true});await mkdir(outside)
 await symlink(outside,join(modules,'pnpm'),process.platform==='win32'?'junction':'dir')
 await assert.rejects(ownedPackageManager({upstream,environment:{PATH:outside}}),/outside the prepared dependency graph/)
})
test('source launcher rejects drift in an owned pnpm member before any package operation',async t=>{
 const root=await temp(t),upstream=join(root,'build'),pkg=join(upstream,'node_modules','pnpm')
 await mkdir(pkg,{recursive:true})
 await writeFile(join(pkg,'package.json'),JSON.stringify({name:'pnpm',version:'11.28.5'}))
 await assert.rejects(ownedPackageManager({upstream,environment:{PATH:'/other'}}),/Pinned pnpm entry drift/)
})
test('actual official prepared pnpm works through absolute Node/cjs invocation without user PATH', {skip:!existing}, async()=>{
 const input=resolve(existing),pm=await ownedPackageManager({upstream:input,environment:{PATH:''}})
 assert.equal(pm.command,process.execPath)
 assert(pm.args[0].startsWith(join(input,'node_modules')))
 assert.equal(pm.env.PATH,dirname(process.execPath))
 const version=execFileSync(pm.command,[...pm.args,'--version'],{env:pm.env,encoding:'utf8',timeout:10000}).trim()
 assert.equal(version,'11.28.5')
})
