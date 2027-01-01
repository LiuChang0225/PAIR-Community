import {Context} from '@deepseek-ai/cordis'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const [root,idsJson,legacyJson]=process.argv.slice(2),ids=JSON.parse(idsJson),legacy=JSON.parse(legacyJson)
const ctx=new Context()
await ctx.plugin(Jsonl,{root:join(root,'sessions'),compression:'none'})
try {
  const owner=ctx.sessionPersistence
  assert.deepEqual((await owner.list()).map(x=>x.header.id).sort(),legacy.slice().sort())
  for(const sid of legacy){
    assert.equal((await owner.stat(sid)).header.id,sid)
    const reader=await owner.open(sid,'read');try{assert.equal((await reader.read()).events.length,1)}finally{await reader.close()}
  }
  for(const sid of ids){
    assert.equal(await owner.stat(sid),undefined)
    await assert.rejects(owner.open(sid,'read'));await assert.rejects(owner.open(sid,'write'))
    const deletion=await owner.reserveDeletion(sid);try{await deletion.delete()}finally{await deletion.release()}
    assert.equal(await owner.stat(sid),undefined)
  }
  console.log(JSON.stringify({legacyRead:true,legacyList:legacy.length,v5Miss:ids.length,v5DeleteNoEffect:ids.length}))
}finally{await ctx.fiber.dispose()}
