import { createOwner } from '../host/bridge.mjs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const lab=fileURLToPath(new URL('../',import.meta.url)), peer={},scope={principal:'local',project:'demo',session:'demo'}
const o=createOwner({python:process.env.PAIR_KC_PYTHON||join(lab,'.lab/py',process.platform==='win32'?'Scripts/python.exe':'bin/python'),upstream:process.env.PAIR_KC_UPSTREAM||join(lab,'.lab/deps/kc'),catalog:[{id:'synthetic',label:'合成演示',root:join(lab,'test/fixtures/demo'),principals:['local'],projects:['demo']}],resolveScope:p=>p===peer?scope:null})
try{await o.select(peer,'synthetic');const query=await o.request(peer,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'kc_query_vault',arguments:{query:'violet gauge'}}});const graph=await o.graph(peer);console.log(JSON.stringify({firstNote:query.result.structuredContent.results[0]?.rel_path,nodes:graph.nodes,edges:graph.edges,htmlBytes:Buffer.byteLength(graph.html)},null,2))}finally{await o.close()}
