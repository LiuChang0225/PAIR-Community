// Called *inside* the real Windows acceptance runner, after its stock owner
// connection opened, before/after a cold restart. No public/remote URL,
// credential, profile override or alternate authority.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {lstat,readFile,realpath} from 'node:fs/promises'
import {inspectStandardProgram} from '../host/windows-standard-source.mjs'
export async function verifyWindowsStandardHost({page,profileRoot}){
 assert.equal(process.platform,'win32','requires actual Windows');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
 assert.equal(await realpath(profileRoot),profileRoot)
 const origin=new URL(page.url())
 assert.equal(origin.protocol,'http:');assert.ok(['127.0.0.1','[::1]'].includes(origin.hostname))
 const data=await page.evaluate(async()=>{
  const a=await fetch('/api/pair-kc/standard/status'),b=await fetch('/api/pair-kc/v1/authority/status')
  if(a.status!==200||b.status!==200)throw Error('Actual protected native KB status is required')
  return {standard:await a.json(),native:await b.json()}
 })
 assert.equal(data.native.supported,true);assert.equal(data.native.profileLibraries,true);assert.equal(data.standard.ready,true);assert.equal(data.standard.reason,null)
 assert.deepEqual(data.standard.qualification,{kind:'windows-standard-kc-v1',kbVersion:'0.1.0-community.1',toolboxVersion:'0.1.3-community.1',kcVersion:'1.4.7',sourceMembers:165,pythonVersion:'3.14.11'})
 const web=join(profileRoot,'profiles','web','node_modules')
 for(const [name,expected] of [['@pair/kb-lite','0.1.0-community.1'],['@pair/document-processing','0.1.3-community.1']]){
  const path=await realpath(join(web,name));assert.ok(path.startsWith(web+'\\'))
  const pkg=JSON.parse(await readFile(join(path,'package.json'),'utf8'));assert.equal(pkg.name,name);assert.equal(pkg.version,expected)
 }
 const projected=join(profileRoot,'pair-kb-lite','.pair-kc-code','kc147-ea3dcc0314a4')
 assert.equal(await realpath(projected),projected);assert.ok((await lstat(projected)).isDirectory())
 const audit=await inspectStandardProgram(projected,{privateProjection:true,signal:AbortSignal.timeout(30000)})
 assert.equal(audit.files,165)
 return {ready:true,realWindows:true,privateSingleLinkKcFiles:audit.files,host:data.standard.qualification}
}
