import test from 'node:test'
import assert from 'node:assert/strict'
import {createFocusState,pathsFromToolResult,composeMiniGraph} from '../host/lite-focus.mjs'
const scope={project:'project-one',task:'task-one',session:'session-one',turnId:'turn-one',grantGeneration:'grant-one'}
const note=n=>({path:'wiki/n-'+n+'.md',title:'Note '+n,refs:[]})
test('only the actual successful note/result can be marked retrieved',()=>{
 assert.deepEqual(pathsFromToolResult('kc_read_note',{path:'wiki/n-1.md'},{isError:true,structuredContent:{error:'not_found'}}),[])
 assert.deepEqual(pathsFromToolResult('kc_read_note',{path:'wiki/n-1.md'},{structuredContent:{path:'wiki/n-2.md',plane:'local',content:'Something else'}}),[])
 assert.deepEqual(pathsFromToolResult('kc_read_note',{path:'wiki/n-1.md'},{structuredContent:{path:'wiki/n-1.md',plane:'local',frontmatter:{title:'Verified result'},content:'Actual content'}}),[{path:'wiki/n-1.md',label:'Verified result'}])
})
test('bounded right graph always retains highest-priority actual evidence ahead of related nodes',()=>{
 const focus=createFocusState();focus.reset(scope,'vault-one','snap-one',1)
 const all=Array.from({length:50},(_,i)=>note(i))
 for(let i=0;i<40;i++)focus.record({path:all[i].path,mark:'retrieved',callId:'call-'+i})
 const r={docId:'d:version',versionId:'one',anchorId:'file'}
 assert.equal(focus.record({ref:r,mark:'cited',callId:'actual-cite',label:'Actual cited source'}),true)
 assert.equal(focus.entries().length,40)
 assert.equal(focus.entries().some(n=>n.mark==='cited'),true)
 const graph={nodes:all.map(n=>({path:n.path})),edges:[]}
 const v=composeMiniGraph({records:focus.entries(),graph,scope,vaultId:'vault-one',snapshotId:'snap-one',selectionEpoch:1,noteRefs:all,sequence:focus.sequence})
 assert.equal(v.nodes.length,40);assert.equal(v.nodes[0].mark,'cited');assert.equal(v.nodes[0].label,'Actual cited source')
 assert.ok(v.nodes.some(n=>n.ref?.docId===r.docId))
})
