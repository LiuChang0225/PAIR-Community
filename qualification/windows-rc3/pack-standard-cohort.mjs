// A distinct RC3 builder: all packages come from the exact current source
// and freshly compiled native fixture, never a previous installation or ZIP.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {resolve,join,dirname,basename,relative,isAbsolute} from 'node:path'
import {parseArgs} from 'node:util'
import {fileURLToPath} from 'node:url'
import {packCanonicalProvider} from '../../packages/host-integration/provider/pack-canonical-provider.mjs'
import {canonicalLock} from '../../packages/host-integration/provider/canonical-runtime.mjs'

const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
const hash=b=>createHash('sha256').update(b).digest('hex')
const json=p=>JSON.parse(readFileSync(p))
const git=(p,args)=>execFileSync('git',['-C',p,...args],{encoding:'utf8',windowsHide:true}).trim()
const isWithin=(p,r)=>{const d=relative(r,p);return d&&!d.startsWith('..')&&!isAbsolute(d)}
function pinArchive(path,name,version){
 assert.equal(basename(path),'pair-'+name.slice(6)+'-'+version+'.tgz','Archive name mismatch')
 const f=lstatSync(path);assert(f.isFile()&&!f.isSymbolicLink()&&realpathSync(path)===path)
 const bytes=readFileSync(path);return {name,version,path,bytes:bytes.length,sha256:hash(bytes)}
}
function npmCli(){
 const node=dirname(process.execPath)
 for(const p of [process.env.npm_execpath,join(node,'node_modules/npm/bin/npm-cli.js'),join(node,'../lib/node_modules/npm/bin/npm-cli.js'),join(node,'../node_modules/npm/bin/npm-cli.js')]){
  if(p&&basename(p)==='npm-cli.js'&&existsSync(p)&&lstatSync(p).isFile())return resolve(p)
 }
 throw Error('Pinned Node npm CLI is unavailable')
}
function packNpmPackage(source,out){
 mkdirSync(out)
 const rows=JSON.parse(execFileSync(process.execPath,[npmCli(),'pack','--offline','--ignore-scripts','--json','--pack-destination',out],{cwd:source,windowsHide:true,encoding:'utf8',maxBuffer:16*1024*1024}))
 assert.equal(rows.length,1)
 return pinArchive(join(out,rows[0].filename),rows[0].name,rows[0].version)
}
function copyOnlyBuildArtifact(build,dir,stem){
 // Feature builders have their own exact native compiler/closure gate and
 // dedicated new version; require the receipt from the current source run.
 const receiptSet=json(join(dir,'feature-plugin-receipt.json'))
 assert.equal(receiptSet.sourceCommit,git(root,['rev-parse','HEAD']))
 assert.equal(receiptSet.platform,'win32');assert.equal(receiptSet.arch,'x64');assert.equal(receiptSet.node,'24.22.3')
 assert.equal(receiptSet.scope,'native-source-build-and-offline-package-only')
 assert.equal(receiptSet.sourceMarkerSha256,hash(readFileSync(join(build,'pair-source-build.json'))))
 const receipt=receiptSet.packages.find(x=>x.name==='@pair/'+stem)
 assert.equal(receipt.name,'@pair/'+stem)
 assert.equal(receipt.version,'0.4.0-rc.1-community.1')
 const expected='pair-'+stem+'-'+receipt.version+'.tgz'
 assert.equal(receipt.file,expected)
 const path=join(dir,expected)
 assert(isWithin(path,build))
 const row=pinArchive(path,receipt.name,receipt.version)
 assert.equal(row.sha256,receipt.sha256)
 assert.equal(row.bytes,receipt.bytes)
 return row
}
export async function packStandardCohort({source,build}){
 source=realpathSync(source);build=realpathSync(build)
 assert.equal(source,root);assert(!isWithin(build,source)&&!isWithin(source,build),'Use an independent build root')
 assert.equal(git(source,['status','--porcelain','--untracked-files=all']),'','Source checkout must be clean')
 assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3','Native Windows candidate toolchain required')
 execFileSync(process.execPath,[join(source,'plugins/kb-lite/scripts/check-windows-standard-launcher-pin.mjs'),join(source,'scripts/pair-runtime-prototype.mjs')],{windowsHide:true,stdio:'inherit'})
 const marker=json(join(build,'pair-source-build.json'))
 assert.equal(marker.status,'staged-components');assert.equal(marker.product,'PAIR-Web-0.4.0-rc.3/native-source')
 assert.equal(marker.commit,git(source,['rev-parse','HEAD']));assert.equal(marker.platform,'win32');assert.equal(marker.arch,'x64');assert.equal(marker.node,process.versions.node)
 const origin=json(join(build,'upstream/.pair-upstream-origin.json')),dsh=json(join(source,'vendor/dsh-origin.json'))
 assert.equal(origin.commit,dsh.commit);assert.equal(origin.tree,dsh.tree)
 const output=join(build,'pair-standard-seeds'),scratch=join(build,'rc3-cohort-pack')
 mkdirSync(output);mkdirSync(scratch)
 const {standardArchiveMemberRosterBytes}=await import('../../apps/pair-web/standard-archive-roster.mjs')
 const canonical=await packCanonicalProvider({root:source,sourceStage:join(build,'upstream/node_modules/@pair/llm-provider-canonical'),output:join(scratch,'provider')})
 const p=pinArchive(canonical.archive,canonical.receipt.name,canonical.receipt.version)
 // Single exact platform-neutral archive digest on the new version. The
 // historical alpha.13 was never republished or allowed with a second hash.
 assert.equal(p.version,canonicalLock.canonicalVersion);assert.equal(p.sha256,canonicalLock.archive.sha256,'Normalized canonical archive identity differs');assert.equal(p.bytes,canonicalLock.archive.sizeBytes)
 const doc=packNpmPackage(join(source,'plugins/document-processing'),join(scratch,'document'))
 assert.equal(doc.name,'@pair/document-processing')
 assert.equal(doc.version,'0.1.3-community.1','Windows-admitted toolbox requires a new reviewed version')
 const kbRoot=join(source,'plugins/kb-lite'),kbOut=join(scratch,'kb')
 mkdirSync(kbOut)
 const python=process.env.PAIR_RC3_PACK_PYTHON
 assert(python&&isAbsolute(python)&&existsSync(python),'Explicit qualified CI Python executable required')
 execFileSync(python,['-B',join(kbRoot,'scripts/pack-standard.py'),'--out',kbOut],{windowsHide:true,stdio:'inherit'})
 const kbManifest=json(join(kbRoot,'package.json'))
 assert.equal(kbManifest.name,'@pair/kb-lite')
 assert.equal(kbManifest.version,'0.1.0-community.1','Windows-admitted KB requires a new reviewed version')
 const kb=pinArchive(join(kbOut,'pair-kb-lite-'+kbManifest.version+'.tgz'),kbManifest.name,kbManifest.version)
 const meeting=copyOnlyBuildArtifact(build,join(build,'feature-cordis'),'meeting-notes')
 const skill=copyOnlyBuildArtifact(build,join(build,'feature-cordis'),'skill-center')
 const rows=[p,doc,kb,meeting,skill].map(row=>{
   const archive=basename(row.path),stem=row.name.slice(6),memberRoster=stem+'.members.json'
   const bytes=readFileSync(row.path);assert.equal(hash(bytes),row.sha256)
   const roster=standardArchiveMemberRosterBytes({archiveBytes:bytes,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256})
   writeFileSync(join(output,archive),bytes,{flag:'wx'});writeFileSync(join(output,memberRoster),roster,{flag:'wx'})
   return {name:row.name,version:row.version,archive:'pair-standard-seeds/'+archive,sha256:row.sha256,bytes:row.bytes,platforms:['win32-x64'],memberRoster:'pair-standard-seeds/'+memberRoster,memberRosterSha256:hash(roster),memberCount:JSON.parse(roster).memberCount}
 })
 const c={schema:1,cohort:'pair-v0.4.0-rc.3',packages:rows},blob=Buffer.from(JSON.stringify(c,null,2)+'\n')
 writeFileSync(join(output,'catalog.json'),blob,{flag:'wx'})
 const descriptor={schema:1,catalog:'pair-standard-seeds/catalog.json',catalogSha256:hash(blob),packages:rows}
 writeFileSync(join(output,'descriptor.json'),JSON.stringify(descriptor,null,2)+'\n',{flag:'wx'})
 return descriptor
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {values}=parseArgs({options:{source:{type:'string'},build:{type:'string'}}})
 assert(values.source&&values.build,'--source and --build required')
 console.log(JSON.stringify(await packStandardCohort(values)))
}
