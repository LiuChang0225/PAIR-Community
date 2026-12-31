import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,realpathSync,rmSync,symlinkSync,linkSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fixtureArchive,syntheticTar} from './fixtures/standard-roster-tar.mjs'
import {standardArchiveMemberRosterBytes,readStandardArchiveMemberRoster,verifyInstalledStandardPackage,createWindowsStandardObserver,witnessInstalledStandardPackageManifest} from '../apps/pair-web/standard-archive-roster.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex'),version='0.1.0'
const generate=(archiveBytes,name='@pair/kb-lite')=>standardArchiveMemberRosterBytes({archiveBytes,expectedName:name,expectedVersion:version,expectedArchiveSha256:hash(archiveBytes)})
function fixture(t,{name='@pair/kb-lite',members=[]}={}){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-roster-')));t.after(()=>rmSync(root,{recursive:true,force:true}))
 const profileDir=join(root,'profiles','web'),packageDir=join(profileDir,'node_modules',name);mkdirSync(packageDir,{recursive:true})
 const archive=fixtureArchive(name,version,members)
 const rosterBytes=generate(archive,name), expectedArchiveSha256=hash(archive),roster=readStandardArchiveMemberRoster({rosterBytes,expectedName:name,expectedVersion:version,expectedArchiveSha256,expectedRosterSha256:hash(rosterBytes),expectedMemberCount:JSON.parse(rosterBytes).memberCount})
 const files={'package.json':JSON.stringify({name,version,dsh:{bundle:{patch:'./cordis.patch.yml'}}}),'cordis.patch.yml':'[]\n',...Object.fromEntries(members.map(x=>[x.name.slice(8),x.data]))}
 for(const [rel,data] of Object.entries(files)){const path=join(packageDir,rel);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data)}
 const check=overrides=>verifyInstalledStandardPackage({profileDir,packageDir,roster,expectedName:name,expectedVersion:version,expectedArchiveSha256,...overrides})
 return {root,profileDir,packageDir,roster,check,archive,rosterBytes}
}
test('archive roster exact identity, deterministic sorted files, digest verification',()=>{
 const a=fixtureArchive('@pair/kb-lite',version,[{name:'package/z',data:'z'},{name:'package/a',data:'a'}])
 const b=generate(a),r=JSON.parse(b);assert.deepEqual(Object.keys(r.files),['a','cordis.patch.yml','package.json','z']);assert.equal(r.memberCount,4)
 assert.deepEqual(b,generate(a))
 assert.throws(()=>generate(a,'@pair/document-processing'),/identity/)
 assert.throws(()=>readStandardArchiveMemberRoster({rosterBytes:b,expectedName:r.name,expectedVersion:r.version,expectedArchiveSha256:r.archiveSha256,expectedRosterSha256:'0'.repeat(64),expectedMemberCount:r.memberCount}),/digest/)
})
test('tar traversal, reserved names, case collision and non-ordinary type refused',()=>{
 for(const n of ['package/../bad','package/CON.txt','package/a:stream','package/a\\good','package/file.','outside/x']){
  assert.throws(()=>generate(fixtureArchive('@pair/kb-lite',version,[{name:n,data:'x'}])),/member/)
 }
 assert.throws(()=>generate(fixtureArchive('@pair/kb-lite',version,[{name:'package/X',data:'a'},{name:'package/x',data:'b'}])),/colliding/)
 assert.throws(()=>generate(fixtureArchive('@pair/kb-lite',version,[{name:'package/link',type:'2'}])),/non-ordinary/)
})
test('bounded local PAX path accepted; other metadata denied',()=>{
 const value='path=package/'+('a'.repeat(110))+'\n';let row=value
 for(let i=0;i<4;i++)row=String(Buffer.byteLength(row)+1)+' '+value // recalculate below
 const make=v=>{let length=v.length+3;while(length!==String(length).length+1+v.length)length=String(length).length+1+v.length;return length+' '+v}
 const a=fixtureArchive('@pair/kb-lite',version,[{name:'PaxHeader',type:'x',data:make(value)},{name:'unused',data:'payload'}])
 assert.ok(Object.hasOwn(JSON.parse(generate(a)).files,'a'.repeat(110)))
 assert.throws(()=>generate(fixtureArchive('@pair/kb-lite',version,[{name:'PaxHeader',type:'x',data:make('linkpath=package/x\n')},{name:'package/x',data:'x'}])),/PAX field/)
})
test('verify complete physical program tree, including immutable public hardlink',async t=>{
 const f=fixture(t,{members:[{name:'package/core/index.js',data:'export {}'}]})
 const original=join(f.packageDir,'core/index.js'),outside=join(f.root,'program-link')
 linkSync(original,outside)
 const checked=await f.check();assert.equal(checked.scope,'complete');assert.equal(checked.memberCount,3)
 writeFileSync(outside,'altered!!')
 await assert.rejects(f.check(),/SHA-256|size differs/)
})
test('missing, extra, linked or modified members fail closed',async t=>{
 const f=fixture(t,{members:[{name:'package/core/index.js',data:'export {}'}]})
 const path=join(f.packageDir,'core/index.js')
 rmSync(path);await assert.rejects(f.check(),/missing/)
 const outside=join(f.root,'outside.js');writeFileSync(outside,'export {}');symlinkSync(outside,path)
 await assert.rejects(f.check(),/unexpected installed member/)
 rmSync(path);writeFileSync(path,'export {}');writeFileSync(join(f.packageDir,'extra.js'),'export {}')
 await assert.rejects(f.check(),/unexpected installed package file/)
})
test('root-only scope only for nonprivileged package; bundled subtree not implied checked',async t=>{
 const privileged=fixture(t);await assert.rejects(privileged.check({rootOnly:true}),/privileged package/)
 const normal=fixture(t,{name:'@pair/meeting-notes',members:[{name:'package/node_modules/x/index.js',data:'export {}'}]})
 writeFileSync(join(normal.packageDir,'node_modules/x/index.js'),'changed!!')
 assert.equal((await normal.check({rootOnly:true})).scope,'root-only')
 await assert.rejects(normal.check(),/SHA-256|size differs/)
})
test('native Windows observer never manufactures qualification on Mac/Linux',()=>{
 if(process.platform!=='win32')assert.throws(()=>createWindowsStandardObserver({runtimeRoot:'/none',profileRoot:'/none/profile',pythonPath:'/none/python',outerManifest:{files:{}}}),/unavailable/)
})
test('native Windows shim normalization replaces exact verified profile spellings only',async ()=>{
 const {normalizedManagedWindowsShim}=await import('../apps/pair-web/standard-archive-roster.mjs')
 const a='D:\\PAIR\\profile\\profiles\\web',b='D:\\PAIR\\profile\\pair-standard-shim-reference\\run-ABC123\\profiles\\web'
 const sample=p=>Buffer.from(['node '+p+'\\node_modules\\scope\\bin.js','node '+p.replaceAll('\\','/')+'/node_modules/scope/bin.js','node /mnt/d/'+p.slice(3).replaceAll('\\','/')+'/node_modules/scope/bin.js'].join('\n'))
 assert.deepEqual(normalizedManagedWindowsShim(sample(a),a),normalizedManagedWindowsShim(sample(b),b))
 assert.notDeepEqual(normalizedManagedWindowsShim(Buffer.from(sample(a).toString().replace('bin.js','other.js')),a),normalizedManagedWindowsShim(sample(b),b))
 assert.throws(()=>normalizedManagedWindowsShim(Buffer.from('bad'),'D:\\weird%root\\profiles\\web'),/unsupported/)
 assert.throws(()=>normalizedManagedWindowsShim(Buffer.from('node\0bad'),a),/invalid/)
})


test('selected immutable manifest witnesses exact program hardlinks without admitting private metadata or stale bytes',async t=>{
 const f=fixture(t,{name:'@pair/document-processing'}),{profileDir,packageDir,roster}=f
 const args={profileDir,name:roster.name,version:roster.version,archiveSha256:roster.archiveSha256,roster}
 const manifest=join(packageDir,'package.json'),bytes=readFileSync(manifest),alias=join(f.root,'program-store-member')
 const {readUpdatePhysical}=await import('../distribution/enterprise-update/local-source.mjs')
 const one=witnessInstalledStandardPackageManifest(args);assert.equal(one.nlink,'1')
 linkSync(manifest,alias)
 assert.throws(()=>readUpdatePhysical(packageDir,'package.json',1024*1024),{code:'PAIR_UPDATE_LOCAL_PATH'})
 const two=witnessInstalledStandardPackageManifest(args)
 assert.equal(two.nlink,'2');assert.equal(two.sha256,hash(bytes));assert.equal(two.ino,one.ino);assert.notDeepEqual(two,one)
 for(const changes of [{name:'@pair/kb-lite'},{version:'0.1.1'},{archiveSha256:'a'.repeat(64)},{roster:{...roster}}])assert.throws(()=>witnessInstalledStandardPackageManifest({...args,...changes}))
 writeFileSync(alias,Buffer.from(bytes.toString().replace('0.1.0','0.1.9')))
 assert.throws(()=>witnessInstalledStandardPackageManifest(args),/SHA-256/)
 writeFileSync(alias,bytes);assert.equal(witnessInstalledStandardPackageManifest(args).sha256,hash(bytes))
 unlinkSync(alias)
 const privateFile=join(f.root,'intent.json');writeFileSync(privateFile,'{}')
 assert(readUpdatePhysical(f.root,'intent.json',1024).length>0)
 linkSync(privateFile,join(f.root,'intent-alias.json'))
 assert.throws(()=>readUpdatePhysical(f.root,'intent.json',1024),{code:'PAIR_UPDATE_LOCAL_PATH'})
 if(process.platform!=='win32'){
  unlinkSync(manifest);writeFileSync(alias,bytes);symlinkSync(alias,manifest)
  assert.throws(()=>witnessInstalledStandardPackageManifest(args),/type\/size/)
 }
})
