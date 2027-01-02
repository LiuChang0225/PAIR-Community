import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,win32} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {carrierStartCommand,standardSelfAdmission,confirmStandardPackage,matchesPackagedLauncher} from '../host/windows-standard-owner.mjs'
import {inspectStandardProgram,matchesWindowsStandardSource} from '../host/windows-standard-source.mjs'
import {carrierStartCommand as documentCarrierStartCommand} from '../../document-processing/host/windows-standard-owner.mjs'
import {apply as applyDoc,ownsWindowsStandardServices} from '../../document-processing/host/native-plugin.mjs'
import {exclusivePrivateWrite,retirePrivateFlat} from '../../document-processing/host/windows-standard-storage.mjs'
import {consumeWindowsStandardMount} from '../host/standard-plugin.mjs'
import {consumeWindowsStandardBootstrap} from '../host/pair-native-plugin.mjs'
const kc=fileURLToPath(new URL('../vendor/knowledge-compiler',import.meta.url)),kbH=fileURLToPath(new URL('../host',import.meta.url)),dpH=fileURLToPath(new URL('../../document-processing/host',import.meta.url))
const no='WINDOWS_STANDARD_OWNER_UNQUALIFIED',signal=()=>AbortSignal.timeout(30000)
test('original supervisor argv and independent live DSH argv must describe the same ordinary, disjoint physical deployment',()=>{
 const root=String.raw`C:\pair-program`,work=String.raw`D:\User Data\PAIR`,n=String.raw`C:\approved\node.exe`,m='a'.repeat(64)
 const orig=[n,win32.join(root,'pair-runtime-prototype.mjs'),'start','--runtime',root,'--work',work,'--manifest-sha256',m]
 const cli=[n,win32.join(root,'upstream','apps','cli','lib','bin.js'),'--profile','web','--patch',win32.join(root,'pair-standard-seeds','profile-layers','product.patch.yml'),'--patch',String.raw`C:\PAIR-QA\canonical-update-native.patch.yml`,'--no-open','--host','127.0.0.1','--port','0']
 assert.deepEqual(carrierStartCommand(orig,cli),{launcher:orig[1],root,home:win32.join(work,'profile'),manifest:m})
 assert.deepEqual(carrierStartCommand([...orig,'--full-verify'],cli),carrierStartCommand(orig,cli))
 for(const [k,value] of [[0,String.raw`C:\other\node.exe`],[1,String.raw`D:\other\pair-runtime-prototype.mjs`],[2,'verify'],[3,'--other'],[4,String.raw`\\server\path`],[5,'--profile'],[6,root],[6,win32.join(root,'nested')],[6,'D:\\'],[6,work+':stream'],[6,work+'\\con.txt'],[6,work+'\\x.'],[6,work+'\\..\\PAIR'],[7,'--hash'],[8,'not a digest']]){
  const x=[...orig];x[k]=value;assert.equal(carrierStartCommand(x,cli),null,JSON.stringify(x))
 }
 assert.equal(carrierStartCommand([...orig,'--extra'],cli),null)
 // Original Carrier start, strict start, and the real replacement child
 // suffix (port appended only after optional --full-verify), both packages.
 const expected=carrierStartCommand(orig,cli),coldPort='43210',coldCli=[...cli.slice(0,-1),coldPort]
 for(const parse of [carrierStartCommand,documentCarrierStartCommand]){
  assert.deepEqual(parse(orig,cli),expected)
  assert.deepEqual(parse([...orig,'--full-verify'],cli),expected)
  for(const p of ['1','43210','65535']){
   const live=[...cli.slice(0,-1),p]
   assert.deepEqual(parse([...orig,'--port',p],live),expected)
   assert.deepEqual(parse([...orig,'--full-verify','--port',p],live),expected)
  }
  for(const p of ['0','00','01','+1','1.0','1e3','-1','65536','99999',' 1','1 ',43210]){
   assert.equal(parse([...orig,'--port',p],[...cli.slice(0,-1),p]),null)
  }
  for(const tail of [['--port'],['--port',coldPort,'--full-verify'],['--full-verify','--full-verify'],['--port',coldPort,'--port',coldPort],['--full-verify','--port',coldPort,'--extra'],['--extra','--port',coldPort]]){
   assert.equal(parse([...orig,...tail],coldCli),null)
  }
  assert.equal(parse([...orig,'--port',coldPort],cli),null)
  assert.equal(parse(orig,coldCli),null)
  for(const invalidCli of [
   [...coldCli.slice(0,-3),'0.0.0.0','--port',coldPort],
   [...coldCli.slice(0,-3),'localhost','--port',coldPort],
   [...coldCli.slice(0,-1),'43211'],
   [...coldCli,'--extra'],
   [...coldCli.slice(0,4),'--patch','relative.patch.yml',...coldCli.slice(4)],
   [...coldCli.slice(0,4),'--extra',...coldCli.slice(4)],
   [...coldCli.slice(0,4),'--patch',...coldCli.slice(4)],
   coldCli.slice(0,-1),
   [n,cli[1],'--profile','web','--no-open']
  ])assert.equal(parse([...orig,'--port',coldPort],invalidCli),null)
 }

 for(const k of [0,1,2,3]){const other=[...cli];other[k]='unrelated';assert.equal(carrierStartCommand(orig,other),null)}
})
test('read-only program audit enforces complete upstream bytes, closing links for a private projection',async t=>{
 const tmp=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-verified-kc-')));t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
 const dest=join(tmp,'source');await fs.cp(kc,dest,{recursive:true})
 const audit=async(privateProjection=true)=>inspectStandardProgram(dest,{privateProjection,signal:signal()})
 let result=await audit();assert.equal(result.files,165);assert.ok(result.entries.length>165)
 const path=join(dest,'README.md'),backup=await fs.readFile(path),outside=join(tmp,'held')
 await fs.link(path,outside);await assert.rejects(audit());assert.equal((await audit(false)).files,165);await fs.unlink(outside)
 await fs.writeFile(path,Buffer.alloc(backup.length,0x20));await assert.rejects(audit());await fs.writeFile(path,backup)
 await fs.writeFile(join(dest,'unlisted.txt'),'x');await assert.rejects(audit());await fs.unlink(join(dest,'unlisted.txt'))
 await fs.unlink(path);await assert.rejects(audit());await fs.writeFile(path,backup)
 const cancelled=AbortSignal.abort();await assert.rejects(inspectStandardProgram(dest,{signal:cancelled}))
 assert.equal((await audit()).files,165)
})
test('outside the actual carrier nothing, including correct-looking scopes and a frozen record, can grant admission',async t=>{
 const descriptor=Object.getOwnPropertyDescriptor(process,'platform')
 Object.defineProperty(process,'platform',{...descriptor,value:'win32'});t.after(()=>Object.defineProperty(process,'platform',descriptor))
 const fake=Object.freeze({standardOwners:Object.freeze({}),manifestSha256:'f'.repeat(64)})
 const ctx=new Proxy({}, {get(){throw Error('unqualified scope must not be read')}})
 const cfg=new Proxy({}, {get(){throw Error('unqualified config must not be read')}})
 assert.equal(await standardSelfAdmission('@pair/kb-lite'),null);assert.equal(await standardSelfAdmission('@pair/document-processing'),null)
 await assert.rejects(confirmStandardPackage(ctx,fake,'@pair/kb-lite'),new RegExp(no))
 await assert.rejects(applyDoc(ctx,cfg),{code:'DOCUMENT_RUNTIME_UNAVAILABLE'})
 assert.equal(ownsWindowsStandardServices(cfg,cfg,fake),false)
 assert.equal(consumeWindowsStandardMount(ctx,cfg,fake),false);assert.equal(consumeWindowsStandardBootstrap(ctx,cfg,fake),false)
 assert.equal(matchesWindowsStandardSource(fake,'private'),false)
})
test('a denied document temp file stays empty; an admitted write binds the new name to the very fd before accepting document bytes',async t=>{
 const dir=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-private-test-')));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const p=join(dir,'input.bin'),ok=join(dir,'valid.bin');let observations=0
 await assert.rejects(exclusivePrivateWrite(p,Buffer.from('private input'),async()=>false));assert.equal((await fs.stat(p)).size,0)
 await exclusivePrivateWrite(ok,Buffer.from('sample'),async r=>{assert.deepEqual(r,[[ok,'file']]);assert.equal((await fs.stat(ok)).size,observations++?6:0);return true});assert.equal(observations,2)
 assert.equal(await fs.readFile(ok,'utf8'),'sample')
})
test('the two independently packaged launcher readers and original Windows read-only primitive subsets remain bit-identical',async()=>{
 assert.deepEqual(await fs.readFile(join(kbH,'windows-standard-launcher-pin.mjs')),await fs.readFile(join(dpH,'windows-standard-launcher-pin.mjs')))
 assert.deepEqual(await fs.readFile(join(kbH,'windows-standard-owner.mjs')),await fs.readFile(join(dpH,'windows-standard-owner.mjs')))
 for(const [out,src,delimiter] of [['win_profile_handles.py','win_selected_notes.py','    def names(self,h):'],['win_profile_acl.py','win_private_storage.py','def paths_from_request(req):']]){
  const shipped=await fs.readFile(join(dpH,'..','runtime',out),'utf8'),native=await fs.readFile(join(kbH,'..','runtime',src),'utf8')
  assert.equal(shipped.split('\n').slice(2).join('\n'),native.slice(0,native.indexOf(delimiter)).trimEnd()+'\n')
 }
})
test('actual host Cordis returns the two frozen plain service values unchanged across injection (no forgeable tokens needed)',{skip:!process.env.PAIR_TEST_NATIVE_DOC_ANCHOR},async t=>{
 const req=createRequire(process.env.PAIR_TEST_NATIVE_DOC_ANCHOR),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis')).href)
 const ctx=new Context();t.after(()=>ctx.fiber.dispose());const service=Object.freeze({getValue(){return 1}})
 ctx.provide('pairTestReceiptOrigin',service)
 let actual
 const child=ctx.plugin({name:'actual-pair-receipt-consumer',inject:['pairTestReceiptOrigin'],apply(c){actual=c.get('pairTestReceiptOrigin')}})
 await child.await();assert.strictEqual(actual,service)
})

test('unsafe or changed launcher bytes never yield an approved import; merely using the expected name is insufficient',async t=>{
 const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-launcher-pin-')));t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const ordinary=join(root,'pair-runtime-prototype.mjs')
 await fs.writeFile(ordinary,'// ordinary unrelated program')
 assert.equal(await matchesPackagedLauncher(ordinary),false)
 assert.equal(await matchesPackagedLauncher(ordinary,{legacy:true}),false)
 await fs.link(ordinary,join(root,'alias'));assert.equal(await matchesPackagedLauncher(ordinary),false)
})

test('private cleanup never recursively touches an unexpected member or a member whose private metadata check fails',async t=>{
 const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-temp-retire-')));t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const path=join(root,'job');await fs.mkdir(path)
 const pin={path},present=join(path,'original'),unexpected=join(path,'unknown');await fs.writeFile(present,'private input');await fs.mkdir(unexpected);const names=new Set(['original'])
 const confirm=async()=>{assert.equal(await fs.realpath(path),path)}
 await assert.rejects(retirePrivateFlat(pin,names,confirm,async()=>true));assert.equal(await fs.readFile(present,'utf8'),'private input');await fs.rmdir(unexpected)
 await assert.rejects(retirePrivateFlat(pin,names,confirm,async()=>false));assert.equal(await fs.readFile(present,'utf8'),'private input')
 await retirePrivateFlat(pin,names,confirm,async rows=>{assert.equal(rows.length,2);return true});await assert.rejects(fs.lstat(path),{code:'ENOENT'})
})
