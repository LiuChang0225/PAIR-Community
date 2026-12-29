import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {mkdtemp,mkdir,writeFile,readFile,realpath,lstat,readlink,symlink,readdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
const hash=b=>createHash('sha256').update(b).digest('hex')
const expectedKind='PAIR-native-document-processing-Mac-local-qualification'
const sourceModule='../apps/pair-web/document-processing-runtime.mjs'
const mac=process.platform==='darwin'&&process.arch==='arm64'
test('compact document roster uses deterministic sorted path/mode/size/hash and rejects ambiguous or unsafe members',async()=>{
 const {documentRuntimeRoster}=await import(sourceModule)
 const rows=new Map([['licenses/notice',{mode:420,size:4,sha256:hash('text')}],['dependencies/python/bin/python3.13',{mode:365,size:3,sha256:hash('abc')}]])
 const expected=hash(Buffer.from(JSON.stringify([...rows].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,x])=>[p,x.mode,x.size,x.sha256]))))
 assert.deepEqual(documentRuntimeRoster(rows),{memberCount:2,logicalBytes:7,rosterSha256:expected})
 assert.deepEqual(documentRuntimeRoster(new Map([...rows].reverse())),documentRuntimeRoster(rows))
 for(const [name,row] of [['../outside',rows.get('licenses/notice')],['dependencies/python/bin/../other',rows.get('licenses/notice')],['runtime-manifest.json',rows.get('licenses/notice')],['licenses/new',{mode:420,size:-1,sha256:hash('a')}],['licenses/new',{mode:420,size:1,sha256:'not-a-digest'}]]){
  assert.throws(()=>documentRuntimeRoster(new Map([...rows,[name,row]])))
 }
})
test('common source stage copies only explicit regular files, exact dependency and alias, rejects duplicate and linked input',{skip:!mac},async t=>{
 const {stageDocumentProcessingPlugin,verifyDocumentProcessingPlugin}=await import(sourceModule)
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-shared-stage-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const source=join(root,'source'),plugin=join(source,'plugins/document-processing'),upstream=join(root,'upstream'),cli=join(upstream,'apps/cli')
 await mkdir(join(plugin,'host'),{recursive:true});await mkdir(cli,{recursive:true});await mkdir(join(upstream,'.pair-plugins'))
 await writeFile(join(cli,'package.json'),JSON.stringify({name:'@pair/agent-runtime',version:'0.3.0'}))
 const pkg={name:'@pair/document-processing',version:'0.1.0',private:true,type:'module',exports:{'.':'./host/index.mjs'},files:['host/index.mjs','README.md']}
 await writeFile(join(plugin,'package.json'),JSON.stringify(pkg));await writeFile(join(plugin,'host/index.mjs'),'export const marker=1\n');await writeFile(join(plugin,'README.md'),'synthetic');await writeFile(join(plugin,'not-declared.txt'),'exclude')
 const receipt=await stageDocumentProcessingPlugin({source,upstream})
 assert.equal(receipt.version,'0.1.0');assert.equal(receipt.files,3)
 assert.deepEqual((await readdir(receipt.root)).sort(),['README.md','host','package.json'])
 assert.equal(await realpath(createRequire(join(cli,'package.json')).resolve(pkg.name)),join(receipt.root,'host/index.mjs'))
 assert.equal(JSON.parse(await readFile(join(cli,'package.json'),'utf8')).dependencies[pkg.name],pkg.version)
 assert.deepEqual(await verifyDocumentProcessingPlugin({source,upstream}),receipt)
 await writeFile(join(receipt.root,'host/index.mjs'),'changed')
 await assert.rejects(verifyDocumentProcessingPlugin({source,upstream}),/size drift|hash drift/)
 await writeFile(join(receipt.root,'host/index.mjs'),'export const marker=1\n')
 await writeFile(join(receipt.root,'extra.txt'),'not declared')
 await assert.rejects(verifyDocumentProcessingPlugin({source,upstream}),/roster differs/)
 await rm(join(receipt.root,'extra.txt'))
 assert.deepEqual(await verifyDocumentProcessingPlugin({source,upstream}),receipt)
 await assert.rejects(stageDocumentProcessingPlugin({source,upstream}))
 // A fresh stage with an input link cannot copy out of the declared source.
 const second=join(root,'second');await mkdir(join(second,'apps/cli'),{recursive:true});await mkdir(join(second,'.pair-plugins'))
 await writeFile(join(second,'apps/cli/package.json'),JSON.stringify({name:'@pair/agent-runtime'}))
 await symlink(join(plugin,'README.md'),join(plugin,'host/linked.mjs'));pkg.files.push('host/linked.mjs')
 await writeFile(join(plugin,'package.json'),JSON.stringify(pkg))
 await assert.rejects(stageDocumentProcessingPlugin({source,upstream:second}),/physical/i)
})
const portable=process.env.PAIR_DOCUMENT_QA_PORTABLE_ROOT,manifest=process.env.PAIR_DOCUMENT_QA_PORTABLE_MANIFEST,native=process.env.PAIR_DOCUMENT_QA_NATIVE_PREFIX
test('actual approved donor maps once into canonical stock payload, exact native resolver and preapproved modules; no developer fallback',{skip:!mac||!portable||!manifest||!native,timeout:120000},async t=>{
 const {stageSharedDocumentRuntime,documentRuntimeRoster}=await import(sourceModule)
 // Retain the physically sealed read-only donor proof; do not chmod or
 // recursively delete the copied runtime merely to make a test cleanup pass.
 const root=await realpath(await mkdtemp(join(process.env.PAIR_DOCUMENT_QA_SCRATCH||tmpdir(),'pair-shared-real-')));t.diagnostic('Retained private shared runtime proof: '+root)
 const out=join(root,'document-processing'),pin=hash(await readFile(manifest))
 const built=await stageSharedDocumentRuntime({portableRoot:portable,portableManifest:manifest,portableManifestSha256:pin,out})
 const descriptor=JSON.parse(await readFile(join(out,'runtime-manifest.json'),'utf8')),stock=JSON.parse(await readFile(join(out,'runtime.json'),'utf8'))
 assert.equal(descriptor.kind,expectedKind);assert.equal(descriptor.python.relativeExecutable,'dependencies/python/bin/python3.13')
 assert.equal(descriptor.portableManifestSha256,pin);assert.equal(descriptor.python.version,'3.13.2');assert.equal(descriptor.memberCount,2077)
 assert.equal(descriptor.runtimeJsonSha256,hash(await readFile(join(out,'runtime.json'))))
 assert.equal(built.manifestSha256,hash(await readFile(join(out,'runtime-manifest.json'))))
 assert.equal(descriptor.rosterSha256,documentRuntimeRoster(built.files).rosterSha256)
 for(const name of ['python','python3']){
  const path=join(out,'dependencies/python/bin',name)
  assert((await lstat(path)).isSymbolicLink());assert.equal(await readlink(path),'python3.13');assert.equal(await realpath(path),built.pythonPath)
 }
 const physical=await lstat(built.pythonPath);assert(physical.isFile()&&!physical.isSymbolicLink())
 assert.equal(hash(await readFile(built.pythonPath)),hash(await readFile(join(portable,'python/bin/python'))))
 assert.deepEqual(await readFile(join(out,'PROVENANCE.json')),await readFile(join(portable,'PROVENANCE.json')))
 const req=createRequire(join(native,'package.json')),mod=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')))
 const official=await mod.resolvePrimaryRuntime(out)
 assert.equal(await realpath(official.python),built.pythonPath)
 assert.equal(official.pythonPackages,join(out,'dependencies/python/lib/python3.13/site-packages'))
 assert.deepEqual(official.pythonDistributions,descriptor.dependencies)
 assert.deepEqual(stock.pythonPackages,descriptor.dependencies)
 const result=JSON.parse(execFileSync(official.python,['-I','-B','-c','import sys,pypdf,openpyxl,lxml.etree,yaml,PIL,json;print(json.dumps({"version":list(sys.version_info[:3]),"prefix":sys.prefix,"files":[pypdf.__file__,openpyxl.__file__,lxml.etree.__file__,yaml.__file__,PIL.__file__]}))'],{encoding:'utf8',env:{HOME:root,PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}}))
 assert.deepEqual(result.version,[3,13,2]);assert.equal(result.prefix,join(out,'dependencies/python'));assert(result.files.every(p=>p.startsWith(result.prefix+'/')))
})
