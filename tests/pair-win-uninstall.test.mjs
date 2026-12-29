import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { uninstallLocal } from '../distribution/windows/pair-uninstall.mjs'
import {communityIdentity,communityRuntimeMarkerRecord,communityOwnership} from '../distribution/windows/pair-carrier.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const stableNames=['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','pair-carrier.mjs','Start.bat','Stop.bat','pair.ico','pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair-uninstall.mjs','carrier.json']
function put(path,bytes){mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes)}
function fixture(t){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-uninstall-QA-')))
 t.after(()=>rmSync(root,{recursive:true,force:true})) // Test-owned synthetic fixture only.
 const base=join(root,'PAIR-C'),runtimeRoot=join(base,'r'),runtime=join(runtimeRoot,'123abcd')
 const profile=join(base,'data','workspace','original.txt'),old=join(runtimeRoot,'old-unowned','original.txt'),outside=join(root,'shared','original.txt')
 for(const p of [profile,old,outside])put(p,'USER ORIGINAL')
 const files={'pair-runtime-prototype.mjs':'// synthetic launcher','pkg/a.txt':'A','pkg/deeper/b.txt':'B'}
 for(const [name,body] of Object.entries(files))put(join(runtime,name),body)
 mkdirSync(join(runtime,'aliases'))
 symlinkSync(join(runtime,'pkg'),join(runtime,'aliases','pkg'),process.platform==='win32'?'junction':'dir')
 put(join(runtime,'aliases','copy.txt'),'A')
 const release={pair:'fixture-pair',dsh:'fixture-dsh',provider:'fixture-provider',node:'24.22.3',platform:'win32',arch:'x64',version:'123abcd',archiveSha256:'a'.repeat(64)}
 const m={schema:1,kind:'PAIR-Web-Pi-runtime-prototype',...release,
   files:Object.fromEntries(Object.entries(files).map(([name,body])=>[name,{size:Buffer.byteLength(body),sha256:sha(body)}])),
   links:{'aliases/pkg':'pkg','aliases/copy.txt':'pkg/a.txt'},linkTypes:{'aliases/pkg':'junction','aliases/copy.txt':'copy'}}
 const manifest=join(runtime,'pair-runtime-prototype.json'),pointer=join(base,'current.json'),marker=join(base,'carrier-owner.json')
 const writeManifest=()=>{
   const bytes=JSON.stringify(m)+'\n';put(manifest,bytes);release.manifestSha256=sha(bytes)
   put(pointer,JSON.stringify({kind:communityIdentity.pointerKind,carrierVersion:'fixture-carrier',carrierDescriptorSha256:sha('fixture stable carrier.json'),runtime,runtimeRoot,...release,
     installVerification:{schema:1,policy:'full-install-verification',manifestSha256:release.manifestSha256,archiveSha256:release.archiveSha256,launcherSha256:m.files['pair-runtime-prototype.mjs'].sha256,files:Object.keys(m.files).length,aliases:Object.keys(m.links).length}})+'\n')
 }
 put(join(runtimeRoot,communityIdentity.runtimeMarker),JSON.stringify(communityRuntimeMarkerRecord(base,runtimeRoot))+'\n')
 writeManifest();put(marker,JSON.stringify({kind:communityIdentity.ownerKind,schema:1})+'\n')
 const expectedStableFiles={}
 for(const name of stableNames){const body='fixture stable '+name;put(join(base,name),body);expectedStableFiles[name]={bytes:Buffer.byteLength(body),sha256:sha(body)}}
 const trace=[]
 const common={base,confirm:true,release,carrierVersion:'fixture-carrier',expectedStableFiles,ownership:communityOwnership,
   physicalPath:p=>realpathSync(p),stop:async()=>{trace.push('stop')},lock:async()=>{trace.push('lock');return async()=>trace.push('unlock')},
   removeShortcut:async()=>{trace.push('shortcut');return true}}
 return {root,base,runtimeRoot,runtime,profile,old,outside,m,writeManifest,pointer,marker,trace,common}
}
function originalIntact(f){
 for(const p of [f.profile,f.old,f.outside])assert.equal(readFileSync(p,'utf8'),'USER ORIGINAL')
}
test('worker does not infer missing Community ownership authority',async t=>{
 const f=fixture(t)
 await assert.rejects(uninstallLocal({...f.common,ownership:undefined}),/ownership validators/)
 assert.deepEqual(f.trace,[]);assert(existsSync(f.pointer));originalIntact(f)
})
test('source uninstall removes only selected pinned inventory and matching stable files; retains profile, marker, old versions and outside workspace',async t=>{
 const f=fixture(t)
 const receipt=await uninstallLocal(f.common)
 assert.equal(receipt.uninstalled,true);assert.equal(receipt.runtimeRemoved,true)
 assert.equal(receipt.removedRuntimeFiles,6);assert.equal(receipt.retainedProfile,true)
 assert.deepEqual(receipt.removedStableFiles.sort(),stableNames.sort())
 assert.deepEqual(f.trace,['stop','lock','shortcut','unlock'])
 assert(!existsSync(f.runtime));assert(!existsSync(f.pointer));assert(existsSync(f.marker));originalIntact(f)
})
test('local worker preserves executable and uninstall tools; source can later remove only exact local tool leftovers',async t=>{
 const f=fixture(t)
 const local=await uninstallLocal({...f.common,localCarrier:true})
 assert(local.runtimeRemoved);assert.deepEqual(local.removedStableFiles.sort(),['Start.bat','Stop.bat'])
 assert(existsSync(join(f.base,'node.exe')));assert(existsSync(join(f.base,'Uninstall.bat')))
 assert.equal(local.retainedStableFiles.length,10);assert(!existsSync(f.pointer));originalIntact(f)
 const source=await uninstallLocal(f.common)
 assert(source.alreadyUninstalled);assert.equal(source.removedStableFiles.length,10)
 assert(!existsSync(join(f.base,'node.exe')));originalIntact(f)
})
test('uninstall requires confirmation before any Stop or mutation',async t=>{
 const f=fixture(t)
 await assert.rejects(uninstallLocal({...f.common,confirm:false}),/confirmation/)
 assert.deepEqual(f.trace,[]);assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
})
test('stop or ownership lock failure refuses uninstall and preserves selection',async t=>{
 const f=fixture(t)
 await assert.rejects(uninstallLocal({...f.common,stop:async()=>{throw Error('normal stop unconfirmed')}}),/unconfirmed/)
 await assert.rejects(uninstallLocal({...f.common,lock:async()=>{throw Error('busy')}}),/busy/)
 assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
})
test('remaining active status after stop refuses uninstall',async t=>{
 const f=fixture(t);put(join(f.base,'status.json'),'{}')
 await assert.rejects(uninstallLocal(f.common),/not confirmed/)
 assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
})
test('modified runtime byte or foreign runtime file refuses all deletion before deselection',async t=>{
 const f=fixture(t);put(join(f.runtime,'pkg/a.txt'),'X')
 await assert.rejects(uninstallLocal(f.common),/checksum/)
 assert(existsSync(f.pointer));assert(existsSync(f.runtime))
 put(join(f.runtime,'pkg/a.txt'),'A');put(join(f.runtime,'pkg','user-added.txt'),'MY FILE')
 await assert.rejects(uninstallLocal(f.common),/Unknown/)
 assert(existsSync(f.pointer));assert.equal(readFileSync(join(f.runtime,'pkg/user-added.txt'),'utf8'),'MY FILE')
 originalIntact(f)
})
test('unapproved changed manifest, forged pointer to sibling or traversal inventory refuse deletion',async t=>{
 const f=fixture(t);const initial=readFileSync(f.pointer)
 const forged=JSON.parse(initial);forged.runtime=dirname(f.old)
 put(f.pointer,JSON.stringify(forged))
 await assert.rejects(uninstallLocal(f.common),/version directory/)
 assert.deepEqual(f.trace,[]);put(f.pointer,initial)
 put(join(f.runtime,'pair-runtime-prototype.json'),'{}')
 await assert.rejects(uninstallLocal(f.common),/checksum/)
 f.m.files['../evil']={size:0,sha256:sha('')};f.writeManifest()
 await assert.rejects(uninstallLocal(f.common),/Unsafe/)
 assert(existsSync(f.pointer));originalIntact(f)
})
test('changed junction pointing outside fails closed; no alias traversal or outside unlink',async t=>{
 const f=fixture(t)
 const p=join(f.runtime,'aliases','pkg')
 const {unlinkSync}=await import('node:fs');unlinkSync(p)
 symlinkSync(dirname(f.outside),p,process.platform==='win32'?'junction':'dir')
 await assert.rejects(uninstallLocal(f.common),/junction target mismatch/)
 assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
})
test('copy alias tamper fails closed; unknown empty directory is retained without recursive delete',async t=>{
 const f=fixture(t);put(join(f.runtime,'aliases','copy.txt'),'X')
 await assert.rejects(uninstallLocal(f.common),/checksum/)
 put(join(f.runtime,'aliases','copy.txt'),'A')
 mkdirSync(join(f.runtime,'pkg','unowned-empty'))
 const receipt=await uninstallLocal(f.common)
 assert(receipt.uninstalled);assert(!receipt.runtimeRemoved);assert(receipt.retainedRuntimeEntries>=1)
 assert(existsSync(join(f.runtime,'pkg','unowned-empty')));assert(!existsSync(join(f.runtime,'pkg/a.txt')))
 assert(!existsSync(f.pointer));originalIntact(f)
})
test('stable mismatch and unrelated shortcut are preserved, not force-deleted',async t=>{
 const f=fixture(t);put(join(f.base,'Start.bat'),'OTHER')
 const receipt=await uninstallLocal({...f.common,removeShortcut:async()=>false})
 assert(receipt.uninstalled);assert.equal(receipt.shortcutRemoved,false)
 assert(receipt.skippedStableFiles.includes('Start.bat'));assert.equal(readFileSync(join(f.base,'Start.bat'),'utf8'),'OTHER')
 originalIntact(f)
})
test('selection moves aside before destructive phase; partial failure stops without claim of completion',async t=>{
 const f=fixture(t)
 await assert.rejects(uninstallLocal({...f.common,onProgress:p=>{
   if(p.phase==='remove'&&p.completed===0)put(join(f.runtime,'pkg/a.txt'),'tampered after audit')
 }}),e=>e.uninstallPartial===true)
 assert(!existsSync(f.pointer));assert(existsSync(join(f.runtime,'pkg/a.txt')))
 assert(readdirSync(f.base).some(name=>name.startsWith('.pair-uninstall-record-')))
 await assert.rejects(uninstallLocal(f.common),/Previous uninstall incomplete/)
 assert(existsSync(join(f.base,'Start.bat')))
 originalIntact(f)
})
test('profile-overlapping runtime and linked runtime root cannot be selected for deletion',async t=>{
 const f=fixture(t)
 const initial=readFileSync(f.pointer),record=JSON.parse(initial),fakeRoot=join(f.base,'data','r')
 mkdirSync(fakeRoot)
 const {renameSync}=await import('node:fs')
 const fakeRuntime=join(fakeRoot,f.common.release.version);renameSync(f.runtime,fakeRuntime)
 record.runtimeRoot=fakeRoot;record.runtime=fakeRuntime
 put(f.pointer,JSON.stringify(record))
 await assert.rejects(uninstallLocal(f.common),/profile overlap/)
 assert(existsSync(fakeRuntime));assert.deepEqual(f.trace,[]);originalIntact(f)
 renameSync(fakeRuntime,f.runtime);put(f.pointer,initial)
 // Link at the permitted canonical Community root: the physical identity
 // gate must reject it even when it passes the product-name/path check.
 const actualRoot=join(f.root,'linked-target');renameSync(f.runtimeRoot,actualRoot)
 symlinkSync(actualRoot,f.runtimeRoot,process.platform==='win32'?'junction':'dir')
 put(f.pointer,initial)
 await assert.rejects(uninstallLocal(f.common),/not a direct physical/)
 assert(existsSync(join(actualRoot,f.common.release.version)));assert.deepEqual(f.trace,[]);originalIntact(f)
})
test('stable link and non-exact expected stable inventory are not deletion authority',async t=>{
 const f=fixture(t)
 const {unlinkSync}=await import('node:fs');const p=join(f.base,'Stop.bat');unlinkSync(p)
 // A directory junction is permitted in fixtures without Windows symlink developer mode.
 symlinkSync(dirname(f.outside),p,process.platform==='win32'?'junction':'dir')
 const incomplete={...f.common.expectedStableFiles};delete incomplete['node.exe']
 await assert.rejects(uninstallLocal({...f.common,expectedStableFiles:incomplete}),/Exact approved stable launcher inventory/)
 assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
 const receipt=await uninstallLocal(f.common)
 assert(receipt.skippedStableFiles.includes('Stop.bat'));assert(existsSync(p));originalIntact(f)
})
test('partial-uninstall record prevents an already-uninstalled claim or further stable removal',async t=>{
 const f=fixture(t)
 const {renameSync}=await import('node:fs');renameSync(f.pointer,join(f.base,'.pair-uninstall-record-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'))
 await assert.rejects(uninstallLocal(f.common),/Previous uninstall incomplete/)
 assert(existsSync(join(f.base,'Start.bat')));assert(existsSync(f.runtime));assert.deepEqual(f.trace,[]);originalIntact(f)
})

test('pending uninstall record appearing before lock or retained after repair refuses uninstall',async t=>{
 const f=fixture(t),pending=join(f.base,'.pair-uninstall-record-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json')
 await assert.rejects(uninstallLocal({...f.common,stop:async()=>put(pending,'partial evidence')}),/Previous uninstall incomplete/)
 assert(existsSync(f.pointer));assert(existsSync(f.runtime));assert(existsSync(join(f.base,'Start.bat')))
 await assert.rejects(uninstallLocal(f.common),/Previous uninstall incomplete/)
 assert.equal(readFileSync(pending,'utf8'),'partial evidence');originalIntact(f)
})

test('same runtime in a different carrier envelope cannot stop, deselect or remove the selected install',async t=>{
 const f=fixture(t),other={...f.common.expectedStableFiles,'carrier.json':{bytes:1,sha256:sha('x')}}
 await assert.rejects(uninstallLocal({...f.common,expectedStableFiles:other}),/descriptor checksum mismatch/)
 const p=JSON.parse(readFileSync(f.pointer));p.carrierDescriptorSha256=sha('other envelope');put(f.pointer,JSON.stringify(p))
 await assert.rejects(uninstallLocal(f.common),/Selected carrier descriptor checksum mismatch/)
 assert.deepEqual(f.trace,[]);assert(existsSync(f.pointer));assert(existsSync(f.runtime));assert(existsSync(join(f.base,'node.exe')));originalIntact(f)
})
test('residual cleanup needs matching descriptor and does not partially remove common Node on mismatch',async t=>{
 const f=fixture(t)
 await uninstallLocal({...f.common,localCarrier:true});f.trace.length=0
 const path=join(f.base,'carrier.json'),node=join(f.base,'node.exe'),before=readFileSync(path)
 put(path,'foreign source descriptor')
 await assert.rejects(uninstallLocal(f.common),/descriptor checksum mismatch/)
 const {unlinkSync}=await import('node:fs');unlinkSync(path)
 await assert.rejects(uninstallLocal(f.common),/Missing installed carrier descriptor/)
 assert.deepEqual(f.trace,[]);assert(existsSync(node));originalIntact(f)
 put(path,before);await uninstallLocal(f.common);f.trace.length=0
 const again=await uninstallLocal(f.common);assert(again.alreadyUninstalled);assert.deepEqual(f.trace,[]);originalIntact(f)
})
test('installed envelope change after stop but before lock is detected without deletion',async t=>{
 const f=fixture(t)
 await assert.rejects(uninstallLocal({...f.common,stop:async()=>put(join(f.base,'carrier.json'),'other build')}),/descriptor checksum mismatch/)
 assert.deepEqual(f.trace,['lock','unlock']);assert(existsSync(f.runtime));assert(existsSync(f.pointer));originalIntact(f)
})

test('external partially-skipped stable cleanup keeps envelope proof for a later exact retry',async t=>{
 const f=fixture(t),stable=join(f.base,'Stop.bat'),original=readFileSync(stable)
 put(stable,'FOREIGN');const first=await uninstallLocal(f.common)
 assert.deepEqual(first.skippedStableFiles,['Stop.bat']);assert(first.retainedStableFiles.includes('carrier.json'))
 assert(existsSync(join(f.base,'carrier.json')));assert.equal(readFileSync(stable,'utf8'),'FOREIGN')
 put(stable,original);const second=await uninstallLocal(f.common)
 assert(second.alreadyUninstalled);assert.deepEqual(second.removedStableFiles.sort(),['Stop.bat','carrier.json'].sort())
 assert(!existsSync(join(f.base,'carrier.json')));originalIntact(f)
})

test('explicit web uninstall rejects a stale selected pointer before Stop or mutation',async t=>{
 const f=fixture(t)
 await assert.rejects(uninstallLocal({...f.common,expectedSelection:'0'.repeat(64)}),/Selected installation changed/)
 assert.deepEqual(f.trace,[]);assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
})


test('foreign PAIR marker and other Community owner runtime marker refuse uninstall before Stop',async t=>{
 const f=fixture(t),old=readFileSync(f.marker)
 put(f.marker,JSON.stringify({kind:'PAIR-local-carrier',schema:1}))
 await assert.rejects(uninstallLocal(f.common),/owned PAIR/);assert.deepEqual(f.trace,[])
 put(f.marker,old)
 put(join(f.runtimeRoot,communityIdentity.runtimeMarker),JSON.stringify(communityRuntimeMarkerRecord(f.base,f.outside)))
 await assert.rejects(uninstallLocal(f.common),/owned Community/);assert.deepEqual(f.trace,[])
 assert(existsSync(f.pointer));assert(existsSync(f.runtime));originalIntact(f)
})
