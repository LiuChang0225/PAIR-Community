// Final Community packaging policy: preserve the original source checkout,
// but do not distribute its one encrypted, test-only Office fixture. This is
// not a parser exemption. Any other encrypted ZIP remains a fatal audit error.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,realpathSync,unlinkSync} from 'node:fs'
import {join,relative,isAbsolute,sep} from 'node:path'
import {canonicalStandardProfileInventory} from '../../apps/pair-web/canonical-product-cohort.mjs'

const packagePath='packages/skill/skill-office'
export const officePackage=Object.freeze({name:'@deepseek-ai/dsh-skill-office',version:'0.4.0-rc.1',path:packagePath})
export const officeManifestPath='upstream/'+packagePath+'/package.json'
const packageManifestSha256='cca16f3eb8797a5923b182ebdc6e701f9dae83316582444b0e176eee20e0fb57'
const packageManifestSize=1606
const publishedFiles=Object.freeze(['locale/*.json','lib/index.js','assets','lib/types/**/*.d.ts','lib/types/**/*.d.ts.map','lib/**/*.js.map','src'])
export const officeFixtureOmission=Object.freeze({
 path:packagePath+'/tests/fixtures/encrypted.xlsx',
 reason:'Pinned upstream Office test-only fixture outside published package files',
 size:224,
 sha256:'c77b1106480e52879f95d446df8f2e901a70ce46cd925e098632383d29b83027',
 packageManifestSha256
})
export const officeFixturePath='upstream/'+officeFixtureOmission.path
const sha=b=>createHash('sha256').update(b).digest('hex')
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const inTree=(parent,child)=>{const r=relative(parent,child);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const stamp=s=>[s.dev,s.ino,s.size,s.nlink,s.mtimeNs,s.ctimeNs,s.birthtimeNs,s.mode]
function physicalRoot(p){
 assert(isAbsolute(p)&&realpathSync(p)===p&&lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink(),'Expected physical build/source root')
 return p
}
function physicalInfo(p,size){
 const s=lstatSync(p,{bigint:true})
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&s.ino>0n&&realpathSync(p)===p,'Expected physical single-link fixture/source member')
 if(size!==undefined)assert.equal(s.size,BigInt(size),'Pinned member size changed')
 return s
}
function readPinned(p,expected,size){
 const before=physicalInfo(p,size)
 const bytes=readFileSync(p)
 assert.equal(sha(bytes),expected,'Pinned member bytes changed')
 assert.deepEqual(stamp(physicalInfo(p,size)),stamp(before),'Pinned member changed during read')
 return {bytes,before}
}
function assertOfficePackage(m){
 if(m.platformScope==='win32-x64-canonical-standard-profile-candidate')canonicalStandardProfileInventory(m.profileStandardBundles,'win32-x64')
 else assert.equal(m.platformScope,'win32-x64-rc3-standard-profile-candidate')
 assert.equal(m.platform,'win32');assert.equal(m.arch,'x64');assert.equal(m.releaseQualified,false)
 assert(Array.isArray(m.packages)&&Array.isArray(m.omissions)&&m.files&&m.links)
 const selected=m.packages.filter(p=>p.name===officePackage.name)
 assert.equal(selected.length,1,'Expected exact native Office package')
 for(const [k,v] of Object.entries(officePackage))assert.equal(selected[0][k],v,'Office package identity changed')
 assert.equal(m.files[officeManifestPath]?.sha256,packageManifestSha256,'Staged Office manifest identity changed')
 assert.equal(m.files[officeManifestPath]?.size,packageManifestSize,'Staged Office manifest size changed')
 assert(!Object.entries(m.links).some(([p,t])=>same(p,officeManifestPath)||same(p,officeFixturePath)||same(t,officeFixturePath)),'Unexpected fixture or package-manifest alias')
}
const omissionRows=m=>m.omissions.filter(x=>typeof x.path==='string'&&same(x.path,officeFixtureOmission.path))
export function verifyCommunityOfficeFixtureOmitted(m){
 assertOfficePackage(m)
 assert.deepEqual(omissionRows(m),[officeFixtureOmission],'Pinned production fixture omission missing or changed')
 assert(!Object.keys(m.files).some(p=>same(p,officeFixturePath)),'Omitted Office fixture is still listed')
 assert(!Object.values(m.files).some(row=>row.sha256===officeFixtureOmission.sha256),'Omitted Office fixture bytes still listed elsewhere')
 return true
}
// Called only after the existing complete native stage verification and
// preliminary package/notice inventory. The source and prepared source tree
// are never modified; delete solely this actual stage file before final seal.
export function omitCommunityOfficeFixture({runtimeRoot,sourceRoot,manifest:m}){
 const stage=physicalRoot(runtimeRoot),source=physicalRoot(sourceRoot)
 assert(!inTree(source,stage)&&!inTree(stage,source),'Stage and source must be separate physical trees')
 assertOfficePackage(m)
 assert.equal(omissionRows(m).length,0,'Fixture already omitted')
 const stageManifest=join(stage,'pair-runtime-prototype.json')
 const manifestStat=physicalInfo(stageManifest)
 assert(manifestStat.size>0n&&manifestStat.size<=64n*1024n*1024n,'Initial manifest size outside native receipt bound')
 assert.deepEqual(JSON.parse(readFileSync(stageManifest,'utf8')),m,'Initial staged manifest changed')
 assert.deepEqual(stamp(physicalInfo(stageManifest)),stamp(manifestStat),'Initial stage manifest changed during read')
 const sourceManifest=readPinned(join(source,'vendor/dsh',packagePath,'package.json'),packageManifestSha256,packageManifestSize).bytes
 const declared=JSON.parse(sourceManifest)
 assert.equal(declared.name,officePackage.name);assert.equal(declared.version,officePackage.version)
 assert.deepEqual(declared.files,publishedFiles,'Original published files declaration changed')
 assert(readPinned(join(stage,officeManifestPath),packageManifestSha256,packageManifestSize).bytes.equals(sourceManifest),'Stage package manifest differs from pristine source')
 const sourceBytes=readPinned(join(source,'vendor/dsh',officeFixtureOmission.path),officeFixtureOmission.sha256,officeFixtureOmission.size).bytes
 const row=m.files[officeFixturePath]
 assert(row&&row.sha256===officeFixtureOmission.sha256&&row.size===officeFixtureOmission.size,'Fixture manifest pin differs')
 assert.equal(Object.keys(m.files).filter(p=>same(p,officeFixturePath)).length,1,'Ambiguous fixture path')
 assert.equal(Object.values(m.files).filter(x=>x.sha256===officeFixtureOmission.sha256).length,1,'Fixture bytes duplicated in runtime')
 const stagedPath=join(stage,officeFixturePath),actual=readPinned(stagedPath,officeFixtureOmission.sha256,officeFixtureOmission.size)
 assert(actual.bytes.equals(sourceBytes),'Stage fixture differs from pristine source')
 const before=Object.keys(m.files).length,total=Object.values(m.files).reduce((n,x)=>n+x.size,0)
 assert(Number.isSafeInteger(total)&&total===m.logicalBytes,'Initial logical-byte inventory differs')
 assert.deepEqual(stamp(physicalInfo(stagedPath,officeFixtureOmission.size)),stamp(actual.before),'Staged fixture identity changed before omission')
 unlinkSync(stagedPath)
 assert.throws(()=>lstatSync(stagedPath),{code:'ENOENT'})
 delete m.files[officeFixturePath]
 m.omissions.push({...officeFixtureOmission})
 m.logicalBytes=Object.values(m.files).reduce((n,x)=>n+x.size,0)
 assert.equal(Object.keys(m.files).length,before-1);assert.equal(m.logicalBytes,total-officeFixtureOmission.size)
 assert(verifyCommunityOfficeFixtureOmitted(m))
 return officeFixtureOmission
}
