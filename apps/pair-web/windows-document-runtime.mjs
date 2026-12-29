// Build the one physical shared Windows Python from audited W0 input. Runtime
// code does not download a parser. This internal component is not an installer
// and cannot enable Windows KB Lite or change the existing product launch gate.
import assert from 'node:assert/strict'
import {constants} from 'node:fs'
import {copyFile,lstat,mkdir,readFile,readdir,realpath,writeFile} from 'node:fs/promises'
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {W0_PTH,WIN_PTH,WIN_PY_PREFIX,WIN_DISTS,WIN_SIGNED,WIN_PAYLOAD_ROSTER,WIN_W0_LOCK,WIN_W0_ROSTER,sha256,windowsDocumentMetadata} from '../../plugins/document-processing/host/windows-runtime-contract.mjs'

const byPath=([a],[b])=>a<b?-1:a>b?1:0
function under(parent,child){const r=relative(parent,child);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
async function physical(path,dir=false){
 assert(isAbsolute(path)&&await realpath(path)===resolve(path),'Expected an explicit physical path')
 const s=await lstat(path);assert(!s.isSymbolicLink()&&(dir?s.isDirectory():s.isFile()&&s.nlink===1),'Expected physical member');return s
}
async function inventory(root,skip=[]){
 const out=[]
 async function walk(p,parts){
  for(const e of await readdir(p,{withFileTypes:true})){
   const path=join(p,e.name),name=[...parts,e.name].join('/')
   assert(!e.isSymbolicLink()&&!e.name.includes('\\')&&!e.name.includes(':'),'Unexpected linked or non-portable member')
   if(e.isDirectory()){await physical(path,true);await walk(path,[...parts,e.name])}
   else{
    const st=await physical(path)
    if(!skip.includes(name)){const b=await readFile(path);assert.equal(b.length,st.size);out.push([name,b.length,sha256(b)])}
   }
  }
 }
 await walk(root,[]);return out.sort(byPath)
}
const digest=rows=>sha256(JSON.stringify(rows))
export function windowsPayloadPath(member){
 // Only called for paths from the exact, already pinned W0 physical list.
 assert(typeof member==='string'&&!member.includes('\\')&&!member.includes(':')&&member.split('/').every(p=>p&&p!=='.'&&p!=='..'))
 // Wheel RECORD's ../scripts/vba_extract.py stays relative to site-packages.
 return WIN_PY_PREFIX+(/^(site-packages|scripts)\//.test(member)?'Lib/'+member:member)
}
export async function verifyWindowsDocumentComponent(root){
 await physical(root,true)
 const {stockBytes,descriptorBytes,manifestSha256,descriptor}=windowsDocumentMetadata()
 assert.deepEqual(await readFile(await checkedFile(root,'runtime-manifest.json')),descriptorBytes)
 assert.deepEqual(await readFile(await checkedFile(root,'runtime.json')),stockBytes)
 const rows=await inventory(root,['runtime.json','runtime-manifest.json'])
 assert.equal(rows.length,descriptor.payload.memberCount)
 assert.equal(rows.reduce((sum,r)=>sum+r[1],0),descriptor.payload.logicalBytes)
 assert.equal(digest(rows),WIN_PAYLOAD_ROSTER,'Full relocated Windows payload differs')
 return {manifestSha256,descriptor,physicalFiles:rows.length+2}
}
async function checkedFile(root,name){const p=join(root,name);await physical(p);return p}
export async function stageWindowsDocumentComponent({w0Root,w0Receipt,out}){
 await physical(w0Root,true);await physical(w0Receipt);assert(isAbsolute(out));await physical(dirname(out),true)
 assert(!under(w0Root,out)&&!under(out,w0Root)&&!under(out,w0Receipt))
 const receipt=JSON.parse(await readFile(w0Receipt))
 assert.equal(receipt.schema,'pair-win-document-runtime-w0-stage/v1')
 assert.equal(receipt.lockSha256,WIN_W0_LOCK);assert.equal(receipt.pythonVersion,'3.14.11');assert.equal(receipt.releaseQualified,false)
 assert.equal(receipt.interpreterPath,'python.exe');assert.equal(receipt.sitePackagesPath,'site-packages')
 assert.equal(receipt.nativeExecutionQualified,false);assert.deepEqual(receipt.packages,WIN_DISTS)
 assert.equal(receipt.pythonExeSha256,WIN_SIGNED['python.exe'].sha256)
 const expected=Object.entries(receipt.files).map(([p,v])=>[p,v.size,v.sha256]).sort(byPath)
 assert.equal(expected.length,927);assert.equal(digest(expected),WIN_W0_ROSTER,'Not the approved W0 inventory')
 assert.deepEqual(await inventory(w0Root),expected,'Physical W0 closure differs')
 // mkdir is exclusive. Do not overwrite installed, incomplete, or user data.
 // A partial copy never receives a descriptor and must not be used.
 await mkdir(out)
 const expectedResult=[]
 for(const [p,size,hash] of expected){
  const rel=windowsPayloadPath(p),source=await checkedFile(w0Root,p),path=join(out,rel)
  await mkdir(dirname(path),{recursive:true})
  if(p==='python314._pth'){
   assert.equal(await readFile(source,'utf8'),W0_PTH)
   await writeFile(path,WIN_PTH,{flag:'wx'});expectedResult.push([rel,Buffer.byteLength(WIN_PTH),sha256(WIN_PTH)])
  }else{
   await copyFile(source,path,constants.COPYFILE_EXCL);expectedResult.push([rel,size,hash])
  }
 }
 expectedResult.sort(byPath);assert.equal(digest(expectedResult),WIN_PAYLOAD_ROSTER)
 assert.deepEqual(await inventory(out),expectedResult,'Relocated document payload differs from pinned bytes')
 const {stockBytes,descriptorBytes}=windowsDocumentMetadata()
 await writeFile(join(out,'runtime.json'),stockBytes,{flag:'wx'})
 await writeFile(join(out,'runtime-manifest.json'),descriptorBytes,{flag:'wx'})
 return verifyWindowsDocumentComponent(out)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [command,...args]=process.argv.slice(2)
 let result
 if(command==='stage'&&args.length===3)result=await stageWindowsDocumentComponent({w0Root:resolve(args[0]),w0Receipt:resolve(args[1]),out:resolve(args[2])})
 else if(command==='verify'&&args.length===1)result=await verifyWindowsDocumentComponent(resolve(args[0]))
 else throw Error('Usage: stage <W0-root> <W0-stage.json> <new-component-directory> | verify <component-directory>')
 console.log(JSON.stringify({kind:result.descriptor.kind,manifestSha256:result.manifestSha256,physicalFiles:result.physicalFiles,payload:result.descriptor.payload,releaseQualified:false}))
}
