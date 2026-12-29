import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, readFile, writeFile, mkdir, symlink, cp } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createOwner } from '../host/bridge.mjs'
const lab=fileURLToPath(new URL('../',import.meta.url)), demo=join(lab,'test/fixtures/demo')
const defaultPython=join(lab,'.lab/py',process.platform==='win32'?'Scripts/python.exe':'bin/python')
export const python=process.env.PAIR_KC_PYTHON||defaultPython, upstream=process.env.PAIR_KC_UPSTREAM||join(lab,'.lab/deps/kc')
const principal='tester',project='demo',session='one', selected='selected';const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params})
const call=(o,peer,name,args={})=>o.request(peer,rpc(2,'tools/call',{name,arguments:args}))
const notes=['kc_list_notes','kc_query_vault','kc_read_note','kc_lint_vault','kc_get_graph_summary']
const digest=async p=>createHash('sha256').update(await readFile(p)).digest('hex')
test('upstream initialize, 5 real methods, scoped results and offline graph; source unchanged; jobs removed',async t=>{
 const tempRoot=await mkdtemp(join(tmpdir(),'kc-grant-')), tmpVault=await mkdtemp(join(tmpdir(),'kc-vault-'))
 const canonical=(await import('node:fs/promises')).realpath;const fixture=join(await canonical(tmpVault),'demo');await cp(demo,fixture,{recursive:true})
 const peer={}, s={principal,project,session},other={}, scope=new Map([[peer,s],[other,{...s,project:'other-project'}]])
 const o=createOwner({python,upstream,tempRoot,catalog:[{id:selected,label:'Synthetic Wiki',root:fixture,principals:[principal],projects:[project]},{id:'bad',label:'Missing test',root:join(fixture,'no-such'),principals:[principal],projects:[project]}], resolveScope:p=>scope.get(p)})
 t.after(async()=>{await o.close();await rm(tempRoot,{recursive:true,force:true});await rm(tmpVault,{recursive:true,force:true})})
 const original=await digest(join(fixture,'wiki/gauge-c.md'))
 assert.equal((await o.list(peer)).length,2);assert.deepEqual(await o.list(other),[])
 await assert.rejects(o.select(other,selected),{code:'NOT_AUTHORIZED'});await assert.rejects(o.request(peer,rpc(1,'tools/list')),{code:'VAULT_NOT_SELECTED'})
 await assert.rejects(o.select(peer,'bad'),{code:'INVALID_VAULT'})
 await o.select(peer,selected)
 assert.equal((await o.request(peer,rpc(1,'initialize'))).result.serverInfo.version,'1.4.7')
 assert.deepEqual((await o.request(peer,rpc(2,'tools/list'))).result.tools.map(t=>t.name).sort(),[...notes].sort())
 const list=(await call(o,peer,'kc_list_notes')).result.structuredContent
 assert.ok(JSON.stringify(list).includes('wiki/gauge-c.md'))
 const search=(await call(o,peer,'kc_query_vault',{query:'violet gauge'})).result.structuredContent
 assert.equal(search.results[0].rel_path,'wiki/gauge-c.md')
 const doc=(await call(o,peer,'kc_read_note',{path:search.results[0].rel_path})).result.structuredContent
 assert.ok(JSON.stringify(doc).includes('VIOLET-37'))
 const lint=(await call(o,peer,'kc_lint_vault')).result.structuredContent;assert.equal(typeof lint.is_healthy,'boolean')
 const sum=(await call(o,peer,'kc_get_graph_summary')).result.structuredContent;assert.ok(sum.node_count>=1)
 const graph=await o.graph(peer);assert.ok(graph.nodes>=1);assert.ok(graph.html.includes('VIOLET-37'));assert.doesNotMatch(graph.html,/<(?:script|link)\b[^>]+(?:src|href)="https?:/i)
 for(const deny of ['RAW_ONLY_MUST_NOT_APPEAR_51C9','OTHER_PROJECT_MUST_NOT_APPEAR_34C1','PRIVATE_FILE_MUST_NOT_APPEAR_B864',fixture,tempRoot])assert.ok(!graph.html.includes(deny),deny)
 assert.equal(await digest(join(fixture,'wiki/gauge-c.md')),original)
 await assert.rejects(call(o,peer,'kc_read_note',{path:'raw/private.md'}),{code:'NOTE_OUTSIDE_SCOPE'})
 await assert.rejects(call(o,peer,'kc_query_vault',{query:'test',include_raw:true}),{code:'READ_SCOPE_ONLY'})
 await assert.rejects(call(o,peer,'kc_write_note',{path:'wiki/x.md'}),{code:'READ_SCOPE_ONLY'})
 await o.revoke(peer);await assert.rejects(o.graph(peer),{code:'VAULT_NOT_SELECTED'})
 assert.deepEqual(await readdir(tempRoot),[]);assert.deepEqual(o.diagnostics(),{grants:0,outstanding:0,children:0})
 // Retire old context when the authenticated host switches projects.
 await o.select(peer,selected);scope.set(peer,{...s,project:'other-project'})
 await assert.rejects(o.graph(peer),{code:'VAULT_NOT_SELECTED'});scope.set(peer,s)
 await assert.rejects(o.graph(peer),{code:'VAULT_NOT_SELECTED'})
 // A linked note is not an invitation to read outside.
 if(process.platform!=='win32'){await symlink(join(lab,'test/fixtures/other/wiki/unrelated.md'),join(fixture,'wiki/link.md'));await o.select(peer,selected);await assert.rejects(o.graph(peer),{code:'FILE_NOT_ALLOWED'});await o.revoke(peer)}
 await o.close();await assert.rejects(o.list(peer),{code:'SCOPE_REQUIRED'})
})
test('revoke active request retires child and scratch files',async t=>{
 const tempRoot=await mkdtemp(join(tmpdir(),'kc-revoke-')),peer={};const o=createOwner({python,upstream,tempRoot,catalog:[{id:selected,label:'Fixture',root:demo,principals:[principal],projects:[project]}],resolveScope:()=>({principal,project,session})})
 t.after(async()=>{await o.close();await rm(tempRoot,{recursive:true,force:true})})
 await o.select(peer,selected);const req=o.graph(peer);const rejection=assert.rejects(req,{code:'SCOPE_REVOKED'})
 const deadline=Date.now()+3000;while(o.diagnostics().children===0 && Date.now()<deadline)await new Promise(r=>setTimeout(r,1))
 assert.equal(o.diagnostics().children,1,'worker demonstrably started before revoke')
 await o.revoke(peer);await rejection;await o.close();assert.deepEqual(await readdir(tempRoot),[])
})
