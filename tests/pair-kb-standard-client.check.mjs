import assert from 'node:assert/strict'
import { createHash, webcrypto } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'

const pkg = new URL('../packages/pair-kb-standard/', import.meta.url)
const original = await readFile(new URL('client.js',pkg),'utf8')
const source = original.replace('return { inject, apply }',
  'return { inject, apply, mountCatalog, mountStandardDocuments, requestRead, readCatalog, verifiedPDF, openVerifiedPdf }')
assert.notEqual(source,original)
const project = {id:'local',name:'QA Project',libraries:[{id:'fixture',name:'QA Standard'}]}
const page = { page:1, pageSize:30, folderPath:'', total:1, rows:[{
  reference:'opaque-root',title:'Synthetic Root.pdf',fileType:'pdf',status:'completed',
}], folderTree:{ root_document_count:1,folders:[{path:'QA',document_count:1}] } }
const folder = {...page,folderPath:'QA',rows:[{...page.rows[0],reference:'opaque-folder'}]}
const denied = { message:'KNOWLEDGE_RETRIEVE_SCOPE_DENIED' }
const scope = { viewId:'7b1fd374-573e-4692-a0ac-bcb2ad80c89a',epoch:1,projectId:'local',libraryId:'fixture' }

function harness(fetch = () => assert.fail('unexpected network')) {
  let bundle
  const win = { __ModuleLoader__:{ load(registration){bundle=registration} } }
  runInNewContext(source,{ window:win,URL,Response,Blob,atob,crypto:webcrypto,fetch,
    location:{ href:'http://127.0.0.1:55555/' } })
  assert.equal(bundle.id,'@pair/kb-standard')
  return bundle.factory(id=>{
    assert.equal(id,'react')
    return { createElement:(tag,props,...children)=>({tag,props,children}) }
  })
}
function frame(mount,path='/pair/knowledge-native/index.html') {
  return { contentWindow:{ location:{ href:'http://127.0.0.1:55555'+path },mountPairWorkspace:mount } }
}

test('the 0.3 dual-face module exposes a single native sidebar entry and panel',async()=>{
  const meta = JSON.parse(await readFile(new URL('package.json',pkg),'utf8'))
  assert.equal(meta.name,'@pair/kb-standard')
  assert.equal(meta.exports['.'],'./cordis.mjs')
  assert.equal(meta.exports['./cordis'],'./cordis.mjs')
  assert.equal(meta.exports['./client'],'./client.js')
  assert.equal(meta.dsh.client.platform,'web')
  const overlay = await readFile(new URL('../pair-overlays/30-knowledge.patch.yml',import.meta.url),'utf8')
  assert.match(overlay,/id: pair-kb-standard\s+name: '@pair\/kb-standard'/)
  const registered = []
  let label
  const mod=harness()
  mod.apply({effect:fn=>fn(),locale:{
    register:(ns,values)=>{assert.equal(ns,'pair-kb-standard');label=values.zh.title},
    bind:()=>()=>label,
  },slots:{inject:(_slot,fn)=>fn(),register:(...args)=>registered.push(args)}})
  assert.deepEqual(registered.map(([slot])=>[slot.name,slot.id??slot.key]),
    [['main','pair-kb-standard'],['sidebar.panellist','pair-kb-standard']])
  assert.equal(registered[1][0].label(),'知识库')
})

test('original same-origin catalog and documents keep exactly the scoped read contract',async()=>{
  const calls=[]
  const mod=harness(async (url,init)=>{
    calls.push({url,body:JSON.parse(init.body),init})
    return new Response(JSON.stringify(calls.length===1?page:folder))
  })
  assert.equal(mod.readCatalog({mode:'unconfigured',projects:[]}),null)
  assert.throws(()=>mod.readCatalog({mode:'fixture',projects:[project]}),denied)
  const signal=new AbortController().signal
  await assert.rejects(mod.mountCatalog(frame(()=>assert.fail(),'/fake'),project,signal,()=>true,assert.fail),denied)
  let view, choice
  await mod.mountCatalog(frame(x=>{view=x;return {standardCatalog:true}}),project,signal,()=>true,id=>{choice=id})
  assert.equal(view.standardCatalog,true)
  assert.ok(!('creation' in view))
  assert.equal(view.catalog[0].id,'fixture')
  assert.throws(()=>view.select('another'),denied)
  view.select('fixture');assert.equal(choice,'fixture')

  let selected
  const paints=[]
  await mod.mountStandardDocuments(frame(x=>{
    view=x
    return {previewVerifiedPdf:(data,title,lifetime)=>{paints.push({data,title,lifetime});return true}}
  }),{
    scope,current:()=>true,name:'QA Standard',projectName:project.name,
    back:()=>{},fail:assert.fail,open:(row,current,openPdf)=>{selected={row,current,openPdf}},
  },signal)
  assert.equal(view.documentImport,false)
  assert.equal(view.wikiAvailable,false)
  assert.equal(view.actions.length,0)
  assert.equal(view.folders('fixture').data.folders[0].path,'QA')
  assert.throws(()=>view.folders('another'),denied)
  assert.throws(()=>view.openDocument('not-a-current-row'),denied)
  const query={page:1,folder_path:'',page_size:30,sort_by:'created_at',sort_order:'desc'}
  assert.equal((await view.documents('fixture',query)).data[0].id,'opaque-root')
  assert.equal(calls.length,1,'reuse only the original root response once; no per-file refresh')
  view.openDocument('opaque-root')
  const original=selected
  assert.equal(original.row.reference,'opaque-root')
  assert.equal(original.current(),true)
  const paintSignal=new AbortController().signal
  const raw=Buffer.from('%PDF-1.4\n% known controlled original\n')
  const pdf={state:'verified-file',format:'pdf',base64:raw.toString('base64'),
    sha256:createHash('sha256').update(raw).digest('hex')}
  await original.openPdf(pdf,paintSignal)
  assert.equal(paints.length,1)
  assert.equal(paints[0].title,'Synthetic Root.pdf')
  assert.equal(paints[0].lifetime,paintSignal)
  assert.deepEqual(Buffer.from(new Uint8Array(paints[0].data)),raw)
  assert.equal((await view.documents('fixture',{...query,folder_path:'QA'})).data[0].id,'opaque-folder')
  assert.equal(original.current(),false)
  await assert.rejects(original.openPdf(pdf,paintSignal),denied)
  assert.equal(paints.length,1)
  assert.equal(calls.length,2)
  assert.equal(calls.every(c=>c.url==='/api/pair-knowledge/project-workbench/documents' &&
    c.init.headers['x-pair-knowledge']==='1' && c.body.viewId===scope.viewId && c.body.libraryId===scope.libraryId),true)
  assert.throws(()=>view.openDocument('opaque-root'),denied)
  await assert.rejects(mod.requestRead('create',{},signal),denied)
  assert.equal(calls.length,2)
})

test('the original PDF source viewer fails closed on stale scope, bad bytes or old assets',async()=>{
  const mod=harness()
  const controller=new AbortController(),{signal}=controller
  const raw=Buffer.from('%PDF-1.4\n% test fixture\n')
  const value={state:'verified-file',format:'pdf',base64:raw.toString('base64'),
    sha256:createHash('sha256').update(raw).digest('hex')}
  const forbidden={previewVerifiedPdf:()=>assert.fail('unauthorized bytes sent to viewer')}
  await assert.rejects(mod.openVerifiedPdf({},'test.pdf',value,()=>true,signal),denied)
  await assert.rejects(mod.openVerifiedPdf(forbidden,'test.pdf',{...value,state:'changed'},()=>true,signal),denied)
  await assert.rejects(mod.openVerifiedPdf(forbidden,'test.pdf',{...value,sha256:'0'.repeat(64)},()=>true,signal),denied)
  let current=true
  const loading=mod.openVerifiedPdf(forbidden,'test.pdf',value,()=>current,signal)
  current=false
  await assert.rejects(loading,denied)
  const aborted=mod.openVerifiedPdf(forbidden,'test.pdf',value,()=>true,signal)
  controller.abort()
  await assert.rejects(aborted,{name:'AbortError'})
  assert.doesNotMatch(original,/URL\.createObjectURL/)
})
