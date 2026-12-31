import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, realpathSync, lstatSync, readFileSync, renameSync, chmodSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const script=fileURLToPath(new URL('../scripts/pair-runtime-prototype.mjs',import.meta.url))
const hash=b=>createHash('sha256').update(b).digest('hex')
function fixture(){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-runtime-test-')))
 const runtime=join(root,'runtime');mkdirSync(runtime)
 const data=Buffer.from('fixture')
 writeFileSync(join(runtime,'data'),data)
 symlinkSync('data',join(runtime,'link'))
 const m={kind:'PAIR-Web-Pi-runtime-prototype',node:process.versions.node,platform:process.platform,arch:process.arch,
  files:{data:{size:data.length,sha256:hash(data),mode:420}},links:{link:'data'},packages:[],logicalBytes:data.length}
 const save=()=>writeFileSync(join(runtime,'pair-runtime-prototype.json'),JSON.stringify(m))
 save()
 const verify=()=>spawnSync(process.execPath,[script,'verify','--runtime',runtime],{encoding:'utf8'})
 return {root,runtime,m,save,verify}
}
test('verifies exact regular file and internal relative link, rejects same-size content tamper',{skip:process.platform==='win32'},()=>{
 const t=fixture();assert.equal(t.verify().status,0)
 writeFileSync(join(t.runtime,'data'),'changed')
 assert.notEqual(t.verify().status,0)
 assert.match(t.verify().stderr,/Runtime file hash drift/)
})
test('rejects extra files, absolute or escaping links',{skip:process.platform==='win32'},()=>{
 const a=fixture();writeFileSync(join(a.runtime,'extra'),'x');assert.notEqual(a.verify().status,0)
 const b=fixture();writeFileSync(join(b.root,'external'),'x');symlinkSync('../external',join(b.runtime,'escape'));b.m.links.escape='../external';b.save()
 assert.notEqual(b.verify().status,0)
 const c=fixture();symlinkSync(join(c.runtime,'data'),join(c.runtime,'absolute'));c.m.links.absolute='data';c.save()
 assert.notEqual(c.verify().status,0);assert.match(c.verify().stderr,/Absolute link/)
})
test('rejects a manifest that names a file outside the physical artifact',{skip:process.platform==='win32'},()=>{
 const t=fixture(),data=Buffer.from('a')
 writeFileSync(join(t.root,'external'),data);t.m.files['../external']={size:1,sha256:hash(data),mode:420};t.save()
 assert.notEqual(t.verify().status,0)
})
test('portable Windows inventory rejects drive paths, aliases as ancestors, case collisions, reserved names and external alias targets without a Windows claim',()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-win-inventory-'))), mpath=join(root,'manifest.json')
 const base={files:{'upstream/p/data':{size:2}},links:{'upstream/node_modules/p':'upstream/p'},linkTypes:{'upstream/node_modules/p':'junction'}}
 const run=(m)=>{writeFileSync(mpath,JSON.stringify(m));return spawnSync(process.execPath,[script,'validate-windows-inventory','--receipt',mpath],{encoding:'utf8'})}
 assert.equal(run(base).status,0)
 for(const mutate of [
   m=>m.files['UPSTREAM/p/other']={size:1},
   m=>m.files['upstream/P/DATA']={size:1},
   m=>m.files['C:/outside']={size:1},
   m=>m.files['upstream/CON.txt']={size:1},
   m=>m.files['upstream/CONIN$']={size:1},
   m=>m.files['upstream/conout$.txt']={size:1},
   m=>m.files['upstream/node_modules/p/extra']={size:1},
   m=>m.links['upstream/node_modules/p']='../outside',
   m=>m.links['upstream/node_modules/p']='upstream/missing',
   m=>m.linkTypes['upstream/node_modules/p']='symlink',
 ]){const m=structuredClone(base);mutate(m);assert.notEqual(run(m).status,0)}
})

test('native Windows ordinary junction/copy aliases verify, moved runtime refuses stale backlink',{skip:process.platform!=='win32'},async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-junction-'))), runtime=join(root,'runtime'), data=Buffer.from('fixture')
 mkdirSync(join(runtime,'package'),{recursive:true});writeFileSync(join(runtime,'package','data'),data)
 const m={kind:'PAIR-Web-Pi-runtime-prototype',node:process.versions.node,platform:'win32',arch:process.arch,
  files:{'package/data':{size:data.length,sha256:hash(data),mode:420}},
  links:{'modules/p':'package','data-copy':'package/data'},linkTypes:{'modules/p':'junction','data-copy':'copy'},packages:[],logicalBytes:data.length}
 writeFileSync(join(runtime,'pair-runtime-prototype.json'),JSON.stringify(m))
 const run=(cmd,path)=>spawnSync(process.execPath,[script,cmd,'--runtime',path],{encoding:'utf8'})
 const realize=run('realize-win',runtime);assert.equal(realize.status,0,realize.stderr)
 assert(lstatSync(join(runtime,'modules','p')).isSymbolicLink())
 assert.equal(readFileSync(join(runtime,'data-copy'),'utf8'),'fixture')
 const {physicalRealpath}=await import(pathToFileURL(script).href)
 const {realpath:nativePath}=await import('node:fs/promises')
 // The native binding may spell a physical path differently from the
 // original JS path walk. Measure only shape and equality, never log paths.
 for(const [kind,p] of [['file',join(runtime,'package','data')],['directory',join(runtime,'package')],['junction',join(runtime,'modules','p')],['copy',join(runtime,'data-copy')]]){
   const expected=realpathSync(p),callback=await physicalRealpath(p),native=await nativePath(p)
   const eq=(a,b)=>a.toLowerCase()===b.toLowerCase()
   assert(eq(callback,expected),'Callback realpath disagrees with original Windows path identity')
   console.log('PAIR_PATH_QA='+JSON.stringify({kind,callbackMatchesLegacy:eq(callback,expected),nativeMatchesLegacy:eq(native,expected),
     legacyHasShortSegment:/~[0-9]/.test(expected),nativeHasShortSegment:/~[0-9]/.test(native),nativeLengthDelta:native.length-expected.length,
     nativeHasExtendedPrefix:native.startsWith('\\?\\')}))
 }
 assert.equal(run('verify',runtime).status,0)
 const moved=join(root,'moved');renameSync(runtime,moved)
 assert.notEqual(run('verify',moved).status,0)
})

test('inherited local stop queues before official signal registration and exits 0 after registration; ready stop also clean', {timeout:5000}, async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-supervisor-'))), fixture=join(root,'child.mjs')
 writeFileSync(fixture,`import {installInheritedSupervisor} from ${JSON.stringify(pathToFileURL(script).href)}
 const supervisor=installInheritedSupervisor(process,5)
 let early=false
 process.on('message',msg=>{if(msg?.type==='pair-runtime-stop'&&!process.listeners('SIGTERM').length)early=true})
 setTimeout(()=>{
   process.on('SIGTERM',()=>{process.send({kind:'stopped',early},()=>process.exit(0))})
   process.send({kind:'ready'})
 },100)
 `)
 for(const beforeReady of [true,false]){
   await new Promise((resolve,reject)=>{
     const child=fork(fixture,[],{stdio:['ignore','ignore','pipe','ipc']})
     let result,stderr=''
     child.stderr.on('data',b=>stderr+=b)
     child.on('message',msg=>{if(msg.kind==='ready'&&!beforeReady)child.send({type:'pair-runtime-stop'});if(msg.kind==='stopped')result=msg})
     child.once('error',reject)
     child.once('exit',(code,signal)=>{
       try{assert.equal(code,0,stderr);assert.equal(signal,null);assert.equal(result?.early,beforeReady);resolve()}
       catch(error){reject(error)}
     })
     if(beforeReady)child.send({type:'pair-runtime-stop'})
   })
 }
})

test('bounded exact Windows tree scan checks files, copies, unexpected and missing entries; no mtime cache',async()=>{
 const {physicalWindows}=await import(pathToFileURL(script).href)
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-runtime-full-scan-')))
 const runtime=join(root,'runtime');mkdirSync(runtime)
 const bytes=Buffer.from('abc')
 mkdirSync(join(runtime,'pkg'))
 writeFileSync(join(runtime,'pkg','file'),bytes)
 writeFileSync(join(runtime,'copy'),bytes)
 const m={files:{'pkg/file':{size:3,sha256:hash(bytes)}},links:{copy:'pkg/file'},linkTypes:{copy:'copy'}}
 writeFileSync(join(runtime,'pair-runtime-prototype.json'),JSON.stringify(m))
 const progress=[]
 assert.equal(await physicalWindows(runtime,m,true,{onProgress:p=>progress.push(p)}),m)
 assert.deepEqual(progress[0],{completed:0,total:2})
 assert.deepEqual(progress.at(-1),{completed:2,total:2})
 writeFileSync(join(runtime,'copy'),'xyz')
 await assert.rejects(physicalWindows(runtime,m,true),/File alias drift/)
 writeFileSync(join(runtime,'copy'),bytes)
 writeFileSync(join(runtime,'pkg','file'),'xyz')
 await assert.rejects(physicalWindows(runtime,m,true),/Runtime file hash drift/)
 writeFileSync(join(runtime,'pkg','file'),bytes)
 writeFileSync(join(runtime,'unexpected'),'abc')
 await assert.rejects(physicalWindows(runtime,m,true),/Unexpected file\/link/)
 const drift={...m,files:{...m.files,missing:{size:3,sha256:hash(bytes)}}}
 await import('node:fs/promises').then(fs=>fs.unlink(join(runtime,'unexpected')))
 await assert.rejects(physicalWindows(runtime,drift,true),/Missing runtime file/)
 await import('node:fs/promises').then(fs=>fs.unlink(join(runtime,'copy')))
 await assert.rejects(physicalWindows(runtime,m,true),/Alias materialization state/)
 assert.equal(await physicalWindows(runtime,m,false),m)
})

test('cancel during actual file scan prevents completed receipt',async()=>{
 const {physicalWindows}=await import(pathToFileURL(script).href)
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-runtime-cancel-'))),runtime=join(root,'runtime')
 mkdirSync(runtime);writeFileSync(join(runtime,'data'),'abc')
 const m={files:{data:{size:3,sha256:hash('abc')}},links:{},linkTypes:{}}
 writeFileSync(join(runtime,'pair-runtime-prototype.json'),JSON.stringify(m))
 const abort=new AbortController()
 const progress=[]
 await assert.rejects(physicalWindows(runtime,m,true,{signal:abort.signal,onProgress:p=>{
  progress.push(p);abort.abort(Error('test stop'))
 }}),/test stop/)
 assert.deepEqual(progress,[{completed:0,total:1}])
})

test('pre-import verification stop and disconnect abort slow work, corruption is fatal, no premature verification receipt',async()=>{
 const {verifyBeforeBoot}=await import(pathToFileURL(script).href)
 const {EventEmitter}=await import('node:events')
 const {setTimeout:sleep}=await import('node:timers/promises')
 for(const stop of ['message','disconnect','SIGINT']){
  const target=new EventEmitter()
  let notified=false
  const pending=verifyBeforeBoot(target,signal=>sleep(5000,'verified',{signal}),()=>{notified=true})
  if(stop==='message')target.emit(stop,{type:'pair-runtime-stop'})
  else target.emit(stop)
  assert.deepEqual(await pending,{verified:false,interrupted:stop==='SIGINT'})
  assert.equal(notified,false)
  for(const name of ['message','disconnect','SIGINT','SIGTERM'])assert.equal(target.listenerCount(name),0)
 }
 const target=new EventEmitter(),steps=[]
 await assert.rejects(verifyBeforeBoot(target,async()=>{throw Error('corrupt')},()=>steps.push('notified')),/corrupt/)
 assert.deepEqual(steps,[])
 assert.deepEqual(await verifyBeforeBoot(target,async()=>{steps.push('verified');return 123},()=>steps.push('notified')),{verified:true,result:123})
 assert.deepEqual(steps,['verified','notified'])
})

test('verified send callback alone is insufficient: exact authorization, malformed authorization, absence and Stop',async()=>{
 const {verifyBeforeBoot,awaitVerifiedAuthorization}=await import(pathToFileURL(script).href)
 const {EventEmitter}=await import('node:events')
 const digest='a'.repeat(64)
 for(const mode of ['exact','wrong','absent','stop']){
   const target=new EventEmitter(),sent=[]
   target.connected=true
   target.send=(m,cb)=>{sent.push(m);cb(null)}
   const pending=verifyBeforeBoot(target,async()=>123,signal=>awaitVerifiedAuthorization(target,{manifestSha256:digest,signal,timeoutMs:70}))
   await Promise.resolve()
   assert.deepEqual(sent,[{type:'pair-runtime-verified',manifestSha256:digest}])
   if(mode==='exact'){target.emit('message',{type:'pair-runtime-boot-authorized',manifestSha256:digest});assert.deepEqual(await pending,{verified:true,result:123})}
   else if(mode==='wrong'){target.emit('message',{type:'pair-runtime-boot-authorized',manifestSha256:'b'.repeat(64)});await assert.rejects(pending,/manifest mismatch/)}
   else if(mode==='absent'){await assert.rejects(pending,/authorization timed out/)}
   else{
     target.emit('message',{type:'pair-runtime-stop'})
     target.emit('message',{type:'pair-runtime-boot-authorized',manifestSha256:digest})
     assert.deepEqual(await pending,{verified:false,interrupted:false})
   }
   assert.equal(target.listenerCount('message'),0)
   assert.equal(target.listenerCount('disconnect'),0)
 }
})

test('real IPC verified-then-Stop exits without boot, drains terminal cancellation frame, and releases child', {timeout:5000},async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-verify-ipc-')))
 const childPath=join(root,'child.mjs'),digest='c'.repeat(64)
 writeFileSync(childPath,`import {verifyBeforeBoot,awaitVerifiedAuthorization} from ${JSON.stringify(pathToFileURL(script).href)}
 const digest=${JSON.stringify(digest)}
 const state=await verifyBeforeBoot(process,async()=>true,signal=>awaitVerifiedAuthorization(process,{manifestSha256:digest,signal}))
 await new Promise(resolve=>process.send({type:state.verified?'boot-imported':'pair-runtime-verification-cancelled',manifestSha256:digest},()=>resolve()))
 process.disconnect()
 `)
 const {observeChildClose}=await import('../distribution/windows/pair-carrier.mjs')
 const child=fork(childPath,[],{stdio:['ignore','ignore','pipe','ipc']})
 const ended=observeChildClose(child),messages=[]
 child.on('message',m=>{
  messages.push(m)
  if(m.type==='pair-runtime-verified')child.send({type:'pair-runtime-stop'})
 })
 const outcome=await ended
 assert.equal(outcome.code,0);assert.equal(outcome.signal,null)
 assert.deepEqual(messages.map(m=>m.type),['pair-runtime-verified','pair-runtime-verification-cancelled'])
})

test('pin-launched verifier never degrades to a standalone CLI after owner loss',async()=>{
 const {requireBootOwner}=await import(pathToFileURL(script).href)
 const target={connected:true},digest='d'.repeat(64)
 assert.doesNotThrow(()=>requireBootOwner(target,digest))
 target.connected=false
 assert.throws(()=>requireBootOwner(target,digest),/supervisor disconnected/)
 assert.doesNotThrow(()=>requireBootOwner(target,undefined))
})

test('startup inventory is explicit, bounded and rejects untrusted critical path mapping',async()=>{
 const {startupInventory}=await import(pathToFileURL(script).href)
 const f={size:3,sha256:hash('abc')}, prefix='integration/paired-native-web-030/'
 const required=['pair-runtime-prototype.mjs','upstream/apps/cli/lib/bin.js',prefix+'source-dev/product.patch.yml',
 prefix+'source-dev/10-engineering.patch.yml',prefix+'source-dev/20-meeting.patch.yml',
 prefix+'release/mac-20261215/30-settings.patch.yml']
 const pnpm='upstream/node_modules/.pnpm/pnpm@11.28.5/node_modules/pnpm',alias='upstream/node_modules/pnpm'
 const m={files:Object.fromEntries([...required,pnpm+'/bin/pnpm.cjs','not-launch-critical/LICENSE'].map(n=>[n,f])),
 links:{[alias]:pnpm},linkTypes:{[alias]:'junction'}}
 const r=startupInventory(m)
 assert.equal(r.files.length,7);assert.equal(r.alias.name,alias);assert.equal(r.alias.target,pnpm);assert.equal(r.total,8)
 assert(!r.files.includes('not-launch-critical/LICENSE'))
 for(const change of [
  x=>delete x.files[required[0]], x=>x.links[alias]='../outside',x=>x.linkTypes[alias]='copy',
  x=>delete x.files[pnpm+'/bin/pnpm.cjs'],x=>x.files[required[1]]={size:3,sha256:'invalid'}]){
  const mutated=structuredClone(m);change(mutated);assert.throws(()=>startupInventory(mutated))
 }
})

test('native quick preflight checks exact eight boot entries; strict mode detects noncritical corruption',{skip:process.platform!=='win32'},async()=>{
 const {startupInventory,verifyWindowsLaunch,physicalWindows}=await import(pathToFileURL(script).href)
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-quick-start-'))),runtime=join(root,'runtime')
 mkdirSync(runtime)
 const f={size:3,sha256:hash('abc')},prefix='integration/paired-native-web-030/'
 const required=['pair-runtime-prototype.mjs','upstream/apps/cli/lib/bin.js',prefix+'source-dev/product.patch.yml',
  prefix+'source-dev/10-engineering.patch.yml',prefix+'source-dev/20-meeting.patch.yml',prefix+'release/mac-20261215/30-settings.patch.yml']
 const pnpm='upstream/node_modules/.pnpm/pnpm@11.28.5/node_modules/pnpm',alias='upstream/node_modules/pnpm',extra='other/LICENSE'
 const m={files:Object.fromEntries([...required,pnpm+'/bin/pnpm.cjs',extra].map(n=>[n,f])),links:{[alias]:pnpm},linkTypes:{[alias]:'junction'}}
 const {dirname}=await import('node:path')
 for(const name of Object.keys(m.files)){const p=join(runtime,name);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,'abc')}
 symlinkSync(join(runtime,pnpm),join(runtime,alias),'junction')
 writeFileSync(join(runtime,'pair-runtime-prototype.json'),JSON.stringify(m))
 const progress=[]
 await verifyWindowsLaunch(runtime,m,{onProgress:p=>progress.push(p)})
 assert.deepEqual(progress.map(p=>p.completed),[0,1,2,3,4,5,6,7,8])
 assert(progress.every(p=>p.total===8))
 for(const name of startupInventory(m).files){
   const p=join(runtime,name);writeFileSync(p,'xyz')
   try{await assert.rejects(verifyWindowsLaunch(runtime,m),/Startup file hash drift/)}finally{writeFileSync(p,'abc')}
 }
 // Quick mode intentionally does not claim that arbitrary noncritical bytes
 // are unchanged. This helper checks only; it never imports any application.
 writeFileSync(join(runtime,extra),'xyz')
 await verifyWindowsLaunch(runtime,m)
 await assert.rejects(physicalWindows(runtime,m,true),/Runtime file hash drift/)
 writeFileSync(join(runtime,extra),'abc')
 await physicalWindows(runtime,m,true)
 const wrong=join(root,'wrong');mkdirSync(wrong)
 renameSync(join(runtime,alias),join(runtime,alias+'-original'))
 symlinkSync(wrong,join(runtime,alias),'junction')
 await assert.rejects(verifyWindowsLaunch(runtime,m),/Startup junction backlink or drift/)
})

const macChildKind='pair-mac-runtime-verified'
const macNonce='0123456789abcdef'.repeat(2)
const macSkip=process.platform!=='darwin'
const macPin=t=>hash(readFileSync(join(t.runtime,'pair-runtime-prototype.json')))
const macChild=(t,pin=macPin(t),extras=[])=>spawnSync(process.execPath,
 [script,'verify-mac-child','--runtime',t.runtime,'--manifest-sha256',pin,'--verifier-nonce',macNonce,...extras],{encoding:'utf8',timeout:10000})
test('Mac private child performs full verification and emits only a fixed pin/nonce/component receipt, never boots',{skip:macSkip},()=>{
 const t=fixture(),pin=macPin(t),r=macChild(t,pin)
 assert.equal(r.status,0,r.stderr)
 assert.equal(r.stderr,'')
 assert.equal(r.stdout,JSON.stringify({type:macChildKind,nonce:macNonce,manifestSha256:pin,nativeLite:false,documentRuntimeManifestSha256:null})+'\n')
 // A verify-only invocation cannot acquire a start work path or divert execution.
 assert.notEqual(macChild(t,pin,['--work',join(t.root,'work')]).status,0)
 assert.notEqual(macChild(t,pin,['start']).status,0)
 assert.notEqual(macChild(t,'f'.repeat(64)).status,0)
 writeFileSync(join(t.runtime,'data'),'changed')
 assert.notEqual(macChild(t,pin).status,0)
 assert.match(macChild(t,pin).stderr,/Runtime file hash drift/)
})
test('Mac parent accepts one exact bounded receipt only from successful child close', {skip:macSkip}, async()=>{
 const {parseMacVerifierReceipt}=await import(pathToFileURL(script).href),pin='a'.repeat(64)
 const docPin='c'.repeat(64),json=JSON.stringify({type:macChildKind,nonce:macNonce,manifestSha256:pin,nativeLite:true,documentRuntimeManifestSha256:docPin})+'\n'
 const exact={stdout:json,code:0,signal:null}
 assert.deepEqual(parseMacVerifierReceipt(exact,macNonce,pin),{nativeLite:true,documentRuntimeManifestSha256:docPin})
 for(const changed of [
   {...exact,code:1}, {...exact,code:null,signal:'SIGTERM'},
   {...exact,stdout:json.replace(macNonce,'f'.repeat(32))},
   {...exact,stdout:json.replace(pin,'b'.repeat(64))},
   {...exact,stdout:json.replace('true','"true"')},
   {...exact,stdout:json.replace('true','{"pythonRel":"/other"}')},
   {...exact,stdout:json.replace('true','true,"pythonRel":"/other"')},
   {...exact,stdout:json.replace(JSON.stringify(docPin),'null')},
   {...exact,stdout:json.replace(JSON.stringify(docPin),JSON.stringify('/untrusted/path'))},
   {...exact,stdout:json+json}, {...exact,stdout:' '.repeat(513)+json},
   {...exact,stdout:json.replace('"nativeLite":true','"nativeLite":false,"nativeLite":true')},
 ])assert.throws(()=>parseMacVerifierReceipt(changed,macNonce,pin))
})
test('Mac parent launches a synthetic local CLI only after complete verified child result; pin and bytes mismatch never boot',{skip:macSkip},()=>{
 const t=fixture(),cli='upstream/apps/cli/lib/bin.js',body=Buffer.from("import('node:fs').then(fs=>fs.writeFileSync('verified-host-marker','local synthetic only'))\n")
 mkdirSync(join(t.runtime,'upstream/apps/cli/lib'),{recursive:true})
 writeFileSync(join(t.runtime,cli),body)
 t.m.files[cli]={size:body.length,sha256:hash(body),mode:420};t.save()
 const pin=macPin(t)
 const run=(name,digest)=>spawnSync(process.execPath,[script,'start','--runtime',t.runtime,'--work',join(t.root,name),
   ...(digest===undefined?[]:['--manifest-sha256',digest])],{encoding:'utf8',timeout:10000})
 for(const [name,digest] of [['pinned-work',pin],['ordinary-work',undefined]]){
   const r=run(name,digest)
   assert.equal(r.status,0,r.stderr)
   assert.equal(readFileSync(join(t.root,name,'workspace','verified-host-marker'),'utf8'),'local synthetic only')
 }
 assert.notEqual(run('wrong-pin-work','f'.repeat(64)).status,0)
 assert.throws(()=>lstatSync(join(t.root,'wrong-pin-work')),{code:'ENOENT'})
 // Same size, different content: even ordinary launch must scan every file.
 writeFileSync(join(t.runtime,'data'),'changed')
 for(const [name,digest] of [['corrupt-pinned-work',pin],['corrupt-unpinned-work',undefined]]){
   const r=run(name,digest)
   assert.notEqual(r.status,0);assert.throws(()=>lstatSync(join(t.root,name)),{code:'ENOENT'})
 }
})
test('Mac private verifier preboot cancellation settles without an authorization receipt',{skip:macSkip},async()=>{
 const {verifyMacInSubprocess}=await import(pathToFileURL(script).href)
 const t=fixture(),pin=macPin(t),abort=new AbortController()
 const pending=verifyMacInSubprocess(t.runtime,{manifestSha256:pin,signal:abort.signal})
 abort.abort(Error('cancel isolated verifier'))
 await assert.rejects(pending,/cancel isolated verifier/)
})
const docRoot='native/document-processing',docManifest=docRoot+'/runtime-manifest.json'
const docKind='PAIR-native-document-processing-Mac-local-qualification',docExe='dependencies/python/bin/python3.13'
const donorPin='3a43d3218b1f87638293cb91011bfc081e2fe592732f5a4198e58ae0635f58ae'
const docDeps={Pillow:'13.0.0',PyYAML:'6.0.3',XlsxWriter:'3.3.7','et-xmlfile':'2.0.0',lxml:'6.2.1',openpyxl:'3.1.5',pypdf:'6.21.4','python-docx':'1.2.0','python-pptx':'1.0.2',typing_extensions:'4.16.0'}
const docAliases={'dependencies/python/bin/python':'python3.13','dependencies/python/bin/python3':'python3.13'}
const docMapping={pythonPrefix:'dependencies/python/',sourceExecutable:'python/bin/python',targetExecutable:docExe}
const roster=rows=>{const tuples=Object.entries(rows).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,x])=>[p,x.mode,x.size,x.sha256]);return {memberCount:tuples.length,logicalBytes:tuples.reduce((n,x)=>n+x[2],0),rosterSha256:hash(JSON.stringify(tuples))}}
function fixtureMember(t,path,bytes=Buffer.from('fixture'),mode=420){
 const full=join(t.runtime,path);mkdirSync(full.slice(0,full.lastIndexOf('/')),{recursive:true})
 writeFileSync(full,bytes);chmodSync(full,mode);return t.m.files[path]={size:bytes.length,sha256:hash(bytes),mode}
}
function sharedFixture(t,{lite=true}={}){
 const rows={}
 for(const f of [docExe,'dependencies/python/lib/python3.13/LICENSE.txt','dependencies/python/lib/python3.13/site-packages/sample.py','licenses/notice','PROVENANCE.json']){
  rows[f]=fixtureMember(t,docRoot+'/'+f,Buffer.from('fixture'),f===docExe?365:420)
 }
 for(const [name,target] of Object.entries(docAliases)){
  symlinkSync(target,join(t.runtime,docRoot,name));t.m.links[docRoot+'/'+name]=docRoot+'/'+docExe
 }
 const donor=roster(rows),stock={desktopVersion:'PAIR-0.3.0-shared-document-runtime-local-qualification',platform:'darwin',arch:'arm64',python:'3.13.2',pythonPackages:docDeps,payloadDigest:donor.rosterSha256}
 rows['runtime.json']=fixtureMember(t,docRoot+'/runtime.json',Buffer.from(JSON.stringify(stock,null,2)+'\n'))
 const descriptor={schema:1,kind:docKind,python:{relativeExecutable:docExe,version:'3.13.2',sha256:rows[docExe].sha256,bytes:rows[docExe].size,mode:rows[docExe].mode},
  portableManifestSha256:donorPin,dependencies:docDeps,runtimeJsonSha256:rows['runtime.json'].sha256,aliases:docAliases,donorPathMapping:docMapping,...roster(rows),adHocDonor:true,releaseQualified:false}
 const saveDescriptor=()=>{
  const row=fixtureMember(t,docManifest,Buffer.from(JSON.stringify(descriptor,null,2)+'\n'))
  t.m.nativeComponents.documentProcessing={kind:docKind,manifest:docManifest,manifestSha256:row.sha256,pythonVersion:'3.13.2',portableManifestSha256:donorPin,adHocDonor:true,releaseQualified:false}
  if(lite)t.m.nativeComponents.kbLite={kind:'PAIR-native-KC-Lite-Mac-local-qualification',revision:'d79386923d6ada7de9c1deb3a5ae93e5a688bd59',pythonVersion:'3.13.2',portableManifestSha256:donorPin,documentRuntimeManifestSha256:row.sha256}
  t.save();return row.sha256
 }
 t.m.nativeComponents={}
 for(const path of ['upstream/.pair-plugins/document-processing/package.json','integration/paired-native-web-030/source-dev/35-document-processing.patch.yml',...(lite?['upstream/.pair-plugins/kb-lite/package.json',
   'upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler/LICENSE','integration/paired-native-web-030/source-dev/40-kb-lite.patch.yml','release-info/kb-lite-component.json']:[])])fixtureMember(t,path)
 return {descriptor,saveDescriptor,pin:saveDescriptor()}
}
test('Mac verifier derives optional KC and shared provider solely from matched compact sealed component and stock runtime metadata',{skip:macSkip||process.arch!=='arm64'},()=>{
 for(const lite of [true,false]){
  const t=fixture(),shared=sharedFixture(t,{lite}),r=macChild(t)
  assert.equal(r.status,0,r.stderr)
  assert.equal(r.stdout,JSON.stringify({type:macChildKind,nonce:macNonce,manifestSha256:macPin(t),nativeLite:lite,documentRuntimeManifestSha256:shared.pin})+'\n')
  assert.equal(t.verify().status,0)
  shared.descriptor.rosterSha256='0'.repeat(64);shared.saveDescriptor()
  assert.notEqual(macChild(t).status,0)
  assert.notEqual(t.verify().status,0,'explicit verify must also validate shared roster')
 }
})
test('Mac shared runtime rejects a wrong stock alias, modified bytes or duplicate plugin-owned Python despite consistent outer pin',{skip:macSkip||process.arch!=='arm64'},()=>{
 const a=fixture();sharedFixture(a);const alias=join(a.runtime,docRoot,'dependencies/python/bin/python')
 unlinkSync(alias);symlinkSync('../bin/python3.13',alias)
 // Outer path resolution is unchanged, but native RC4 requires a direct sibling alias.
 assert.notEqual(macChild(a).status,0);assert.notEqual(a.verify().status,0)
 const b=fixture();sharedFixture(b);const fakeExe=join(b.runtime,docRoot,docExe);unlinkSync(fakeExe);writeFileSync(fakeExe,'changed');chmodSync(fakeExe,0o555);assert.notEqual(macChild(b).status,0)
 const c=fixture();sharedFixture(c);fixtureMember(c,'native/kb-lite/python/bin/python');c.save();assert.notEqual(macChild(c).status,0)
 const d=fixture();sharedFixture(d);delete d.m.nativeComponents.documentProcessing;d.save();assert.notEqual(macChild(d).status,0)
 const e=fixture();sharedFixture(e);e.m.nativeComponents.kbLite.documentRuntimeManifestSha256='f'.repeat(64);e.save();assert.notEqual(macChild(e).status,0)
 const f=fixture();sharedFixture(f);chmodSync(join(f.runtime,docManifest),0o600);assert.notEqual(macChild(f).status,0)
})
test('Mac native host receives only launcher-verified shared digest and root; inherited Python selectors cannot bypass', {skip:macSkip||process.arch!=='arm64'},()=>{
 const t=fixture(),shared=sharedFixture(t,{lite:false}),cli='upstream/apps/cli/lib/bin.js',body=Buffer.from("import('node:fs').then(fs=>fs.writeFileSync('verified-host-marker',JSON.stringify({root:process.env.PAIR_RUNTIME_ROOT,digest:process.env.PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256,alternate:process.env.PAIR_DOCUMENT_RUNTIME_ROOT??null,python:process.env.PAIR_DOCUMENT_PYTHON??null,kb:process.env.PAIR_KB_LITE_PYTHON??null,home:process.env.PYTHONHOME??null,path:process.env.PATH.split(':').some(p=>p.includes('native/document-processing'))})))\n")
 fixtureMember(t,cli,body);t.save()
 const r=spawnSync(process.execPath,[script,'start','--runtime',t.runtime,'--work',join(t.root,'shared-work'),'--manifest-sha256',macPin(t)],{encoding:'utf8',timeout:10000,env:{...process.env,PAIR_DOCUMENT_RUNTIME_MANIFEST_SHA256:'f'.repeat(64),PAIR_DOCUMENT_RUNTIME_ROOT:'/untrusted',PAIR_DOCUMENT_PYTHON:'/untrusted',PAIR_KB_LITE_PYTHON:'/untrusted',PYTHONHOME:'/untrusted'}})
 assert.equal(r.status,0,r.stderr)
 const receipt=JSON.parse(readFileSync(join(t.root,'shared-work','workspace','verified-host-marker'),'utf8'))
 assert.deepEqual(receipt,{root:t.runtime,digest:shared.pin,alternate:null,python:null,kb:null,home:null,path:false})
})

test('source development binds the explicit full sealed runtime and exact nested pin, rechecks the same outer manifest before each start',{skip:macSkip||process.arch!=='arm64'},async()=>{
 const {verifySourceDocumentRuntime}=await import('../scripts/pair-web.mjs')
 const t=fixture(),shared=sharedFixture(t),work=join(t.root,'source-work')
 const admitted=await verifySourceDocumentRuntime({runtimeRoot:t.runtime,manifestSha256:shared.pin,work})
 assert.deepEqual(admitted,{runtimeRoot:t.runtime,manifestSha256:shared.pin,outerManifestSha256:macPin(t)})
 assert.deepEqual(await verifySourceDocumentRuntime({...admitted,work}),admitted)
 await assert.rejects(verifySourceDocumentRuntime({runtimeRoot:t.runtime,manifestSha256:'f'.repeat(64),work}),/manifest SHA-256/)
 await assert.rejects(verifySourceDocumentRuntime({runtimeRoot:join(t.runtime,docRoot),manifestSha256:shared.pin,work}),/complete packaged PAIR runtime/)
 const alias=join(t.root,'source-work-donor-alias');symlinkSync(t.runtime,alias)
 await assert.rejects(verifySourceDocumentRuntime({...admitted,work:join(alias,'not-created')}),/source build path must be physical/)
 fixtureMember(t,'release-info/test-drift','new manifest changes');t.save()
 await assert.rejects(verifySourceDocumentRuntime({...admitted,work}),/verified complete packaged PAIR runtime/)
})

test('canonical sealed updater resolves exact source layout and legacy helper inventory remains closed',async()=>{
 const {standardProfileProgramInventory}=await import(pathToFileURL(script).href)
 const f={size:3,sha256:hash('abc')}
 const js=['standard-profile-seeds.mjs','standard-profile-authority.mjs','standard-archive-roster.mjs','standard-profile-boot.mjs']
 const python=['standard-package-win-observer.py','win_private_storage.py','win_selected_notes.py'].map(n=>'pair-standard-profile/windows-verifier/'+n)
 const programs=['release-contract.mjs','local-source.mjs','intent-journal.mjs','startup-update.mjs','owned-profile-hook.mjs','native-admission.mjs','planned-client-handoff.mjs','update-panel-controller.mjs','windows-update-publication.mjs','windows-update-owner.mjs','native-panel/index.mjs','native-panel/package.json','native-panel/lib/client.js'].map(n=>'distribution/enterprise-update/'+n)
 for(const canonical of [false,true]){
  const expected=[...js.map(n=>(canonical?'apps/pair-web/':'pair-standard-profile/')+n),...python,...(canonical?programs:[])]
  const manifest={platformScope:canonical?'win32-x64-canonical-standard-profile-candidate':'win32-x64-rc3-standard-profile-candidate',
   files:Object.fromEntries(expected.map(n=>[n,f])),links:{}}
  assert.deepEqual(standardProfileProgramInventory(manifest),expected)
  assert.equal(expected.length,canonical?20:7)
  for(const mutate of [m=>delete m.files[expected[0]],m=>m.files['distribution/enterprise-update/untracked.mjs']=f,
   m=>m.files['distribution/windows/pair-carrier.mjs']=f,
   m=>m.links['foreign']=expected[0]]){
   const changed=structuredClone(manifest);mutate(changed)
   // A copied runtime Carrier would have a second mutable receipt map; it
   // must never be accepted by the canonical sealed update layout.
   assert.throws(()=>standardProfileProgramInventory(changed))
  }
 }
})

test('private selected update remains behind exact original boot authorization and native sealed owner',async()=>{
 const {awaitVerifiedAuthorization}=await import(pathToFileURL(script).href)
 const {EventEmitter}=await import('node:events'),digest='a'.repeat(64)
 const target=new EventEmitter();target.connected=true;target.send=(_m,cb)=>cb(null)
 const supplied={configSha256:'b'.repeat(64),base:'fixture-only',selectedUpdate:null,successor:null}
 const pending=awaitVerifiedAuthorization(target,{manifestSha256:digest,signal:new AbortController().signal})
 target.emit('message',{type:'pair-runtime-boot-authorized',manifestSha256:digest,windowsUpdateAuthorization:supplied})
 assert.deepEqual(await pending,supplied)
 const launcher=readFileSync(script,'utf8')
 assert(launcher.indexOf('selectedUpdate=windowsUpdateOwnerModule.admitWindowsChildAuthorization')<launcher.indexOf('verifyBeforeBoot(process,signal=>prepareStandardProfileBoot'))
 const owner=await import('../distribution/enterprise-update/windows-update-owner.mjs')
 const native=await import('../distribution/enterprise-update/native-admission.mjs')
 assert.throws(()=>owner.admitWindowsChildAuthorization({runtime:'not-admitted',work:'fixture-only',manifestSha256:digest,authorization:supplied}))
 assert.throws(()=>owner.windowsChildUpdatePanel())
 assert.equal(native.windowsNativeUpdateRootMatches({}),false)
})
