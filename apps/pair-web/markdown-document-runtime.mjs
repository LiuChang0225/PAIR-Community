// Local native Mac composition only. Rebuild the ONE existing DSH UI primitives
// package from locked PAIR adapter sources; never ship a second reader/parser.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {chmod,copyFile,lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {applyMarkdownDocumentSources,readMarkdownDocumentSources} from '../../packages/host-integration/markdown-document/compose.mjs'
import {upstreamLock,verifyUpstreamInputs} from './upstream.mjs'

const pkg='packages/client/ui-primitives'
const files=['src/client/index.ts','src/client/markdown/MarkdownText.tsx','src/client/markdown/render.tsx'].map(x=>pkg+'/'+x)
const allowedArtifacts=new Set(['lib/client.js','lib/client.js.map',...files.flatMap(s=>{
  const stem=s.slice((pkg+'/src/').length).replace(/\.tsx?$/,'')
  return ['.js','.js.map','.d.ts','.d.ts.map'].map(ext=>'lib/types/'+stem+ext)
})])
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
async function bytesAt(root,rel){
  const path=join(root,rel)
  assert.equal(await realpath(path),path,'Expected physical source/artifact: '+rel)
  assert((await lstat(path)).isFile(),'Expected regular file: '+rel)
  return readFile(path)
}
function checkedRows(lock){
  assert.deepEqual(Object.keys(lock).sort(),[...files].sort(),'Unexpected native document adapter source roster')
  for(const row of Object.values(lock))assert(Array.isArray(row)&&row.length===2&&row[0]!==row[1]&&row.every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)),'Invalid document adapter source lock')
}
// A bundle containing the export name alone does not prove it was built from
// this adapter. Native source maps must embed each of the three locked sources.
export function verifyDocumentBundle(bundle,sourceMap,lock,sealedSourceMap){
  checkedRows(lock)
  assert.match(String(bundle),/\bexports\.MarkdownDocumentV1\s*=/,'Missing native document renderer export')
  const map=JSON.parse(sourceMap),sealed=JSON.parse(sealedSourceMap)
  for(const m of [map,sealed])assert(m.version===3&&Array.isArray(m.sources)&&Array.isArray(m.sourcesContent)&&m.sources.length===m.sourcesContent.length&&new Set(m.sources).size===m.sources.length,'Malformed source map or duplicate source')
  assert.deepEqual([...map.sources].sort(),[...sealed.sources].sort(),'Native source roster differs from sealed UI')
  const original=new Map(sealed.sources.map((p,i)=>[p,sealed.sourcesContent[i]]))
  for(const [i,p] of map.sources.entries()){
    if(!files.some(f=>p==='../../../'+f))assert.equal(map.sourcesContent[i],original.get(p),'Unreviewed change to native source: '+p)
  }
  for(const file of files){
    const entries=map.sources.map((p,i)=>p==='../../../'+file?i:-1).filter(i=>i>=0)
    assert.equal(entries.length,1,'Missing or duplicate native source: '+file)
    const index=entries[0],source=map.sourcesContent[index],old=original.get(map.sources[index])
    assert(typeof old==='string'&&sha(old)===lock[file][0],'Sealed bundle source differs from locked baseline: '+file)
    assert(typeof source==='string'&&sha(source)===lock[file][1],'Stale or foreign bundled source: '+file)
  }
}
async function physicalFiles(dir){
  const out=[]
  async function walk(at,prefix){for(const ent of await readdir(at,{withFileTypes:true})){
    const name=prefix+ent.name
    if(ent.isDirectory())await walk(join(at,ent.name),name+'/')
    else{assert(ent.isFile(),'Unexpected linked or special build artifact: '+name);out.push(name)}
  }}
  await walk(dir,'')
  return out.sort()
}
export async function stageMarkdownDocumentHost({src,sourceRevision,buildUpstream,output,parent,baseManifest}){
  assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(process.versions.node,upstreamLock.node)
  assert(/^[a-f0-9]{40}$/.test(sourceRevision))
  await verifyUpstreamInputs(buildUpstream)
  const origin=JSON.parse(await bytesAt(buildUpstream,'.pair-upstream-origin.json'))
  assert.deepEqual(origin,{source:'vendored-git-tree',commit:upstreamLock.commit,tree:upstreamLock.tree,lock:upstreamLock.pnpmLockSha256})
  const {lock:sourceLock,lockBytes,rows}=await readMarkdownDocumentSources(src)
  const lock=Object.fromEntries(rows.map(row=>[row.target,[row.before,row.expected]]))
  checkedRows(lock)
  const vendor=join(src,'vendor/dsh'),prefix='upstream/'+pkg+'/'
  // Compare inputs to the source archive as well as the sealed baseline. The
  // prepared workspace supplies tools, not an alternative patched renderer.
  for(const file of files){
    assert.equal(sha(await bytesAt(vendor,file)),lock[file][0])
    assert.equal(baseManifest.files['upstream/'+file]?.sha256,lock[file][0],'Incompatible donor source: '+file)
    assert([lock[file][0],lock[file][1]].includes(sha(await bytesAt(buildUpstream,file))),'Unexpected prepared renderer source: '+file)
  }
  for(const rel of ['packages/client/tsdown.client.ts',pkg+'/tsdown.config.ts',pkg+'/tsconfig.json',pkg+'/package.json','scripts/tsc-compat/bin.ts','scripts/typescript-compiler.ts'])
    assert.equal(sha(await bytesAt(buildUpstream,rel)),sha(await bytesAt(vendor,rel)),'Unpinned build input: '+rel)
  const scratch=await mkdtemp(join(parent,'ui-primitives-build-'))
  try{
    const tree=join(scratch,'upstream'),home=join(scratch,'home'),tmp=join(scratch,'tmp')
    for(const dir of [tree,home,tmp])await mkdir(dir,{mode:0o700})
    const inputs=['node_modules','packages','scripts','vendor','package.json','pnpm-lock.yaml','pnpm-workspace.yaml',...(await readdir(buildUpstream)).filter(p=>/^tsconfig[.\w-]*\.json$/.test(p))]
    execFileSync('/bin/cp',['-cRp',...inputs.map(p=>join(buildUpstream,p)),tree],{timeout:180000})
    await applyMarkdownDocumentSources(tree,{sourceRoot:src})
    // Release builds read lib/types, not src. Re-emit types/JS first with a
    // fresh tsbuildinfo; reusing a donor's prebuilt client would silently drop
    // the adapter. Build-only toolchain never enters the runtime.
    const cwd=join(tree,pkg),env={PATH:dirname(process.execPath)+':/usr/bin:/bin',HOME:home,TMPDIR:tmp,CI:'true',NPM_CONFIG_OFFLINE:'true',DSH_TYPESCRIPT_COMPILER:'typescript6',DSH_CLIENT_COMMIT_HASH:upstreamLock.commit.slice(0,7)}
    const run=args=>execFileSync(process.execPath,args,{cwd,env,timeout:120000,stdio:'pipe',maxBuffer:8*1024*1024})
    run([join(tree,'scripts/tsc-compat/bin.ts'),'-p','tsconfig.json','--tsBuildInfoFile',join(scratch,'ui.tsbuildinfo')])
    run([join(tree,'node_modules/tsdown/dist/run.mjs'),'--config-loader','native','--env.DSH_BUILD_FACE','client'])
    const built=(await physicalFiles(join(cwd,'lib'))).filter(p=>p!=='tsconfig.tsbuildinfo').map(p=>'lib/'+p)
    const expected=Object.keys(baseManifest.files).filter(p=>p.startsWith(prefix+'lib/')).map(p=>p.slice(prefix.length)).sort()
    assert.deepEqual(built,expected,'Native UI package artifact roster changed')
    verifyDocumentBundle(await bytesAt(cwd,'lib/client.js'),await bytesAt(cwd,'lib/client.js.map'),lock,await bytesAt(output,prefix+'lib/client.js.map'))
    const changed=[],artifacts={}
    for(const rel of [...files.map(p=>p.slice(pkg.length+1)),...built]){
      const name=prefix+rel,row=baseManifest.files[name],data=await bytesAt(cwd,rel),digest=sha(data)
      if(digest===row.sha256)continue
      assert(allowedArtifacts.has(rel)||files.includes(pkg+'/'+rel),'Unexpected changed native UI member: '+rel)
      assert.equal(sha(await bytesAt(output,name)),row.sha256,'Target is not the sealed baseline: '+name)
      await copyFile(join(cwd,rel),join(output,name));await chmod(join(output,name),row.mode)
      assert.equal(sha(await bytesAt(output,name)),digest)
      changed.push(name);artifacts[rel]={sha256:digest,size:data.length}
    }
    assert(changed.includes(prefix+'lib/client.js')&&changed.includes(prefix+'lib/client.js.map'))
    return {kind:'rebuilt-existing-native-ui-primitives',sourceRevision,upstreamRevision:upstreamLock.commit,packagePath:pkg,
      historicalPatchSha256:sourceLock.historicalPatchSha256,sourceLockSha256:sha(lockBytes),node:process.versions.node,sourceLocks:lock,
      packageJsonSha256:sha(await bytesAt(cwd,'package.json')),compiledArtifactCount:built.length,addedRuntimePackages:0,artifacts,changed}
  }finally{await rm(scratch,{recursive:true,force:true})}
}
