import {join} from 'node:path'
import assert from 'node:assert/strict'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {persistence} from './native-fixture.mjs'
import {ownerContext} from './owner-fixture.mjs'
import {acquireMetadataLease,stageVersionedSessionRoot} from './index.mjs'
const [mode,leaf,id,bindingJson]=process.argv.slice(2),fixture=process.env.PAIR_B21E_FIXTURE_ROOT
assert.ok(fixture);assert.match(leaf,/^owner-[a-zA-Z0-9]+$/)
const root=join(fixture,leaf)
if(mode==='legacy-lock'){
  const ctx=await persistence(root),h=await ctx.sessionPersistence.open(id,'write')
  try{process.send({held:true});await new Promise(resolve=>process.once('message',resolve))}
  finally{await h.close();await ctx.fiber.dispose()}
}else{
  const lease=await acquireMetadataLease(root)
  try{
    if(mode==='root-stage'){
      const staged=await stageVersionedSessionRoot(lease)
      process.send({activationId:staged.activationId})
      await new Promise(resolve=>process.once('message',resolve))
    }else if(mode==='durable-unassigned'){
      const ctx=await ownerContext(root,lease,{workspace:false})
      try{
        const owned=await ctx.sessionPersistence.createOwnedV5(buildSessionHeader(id),JSON.parse(bindingJson))
        process.send({owner:owned.owner})
        await new Promise(resolve=>process.once('message',resolve))
        await owned.handle.close()
      }finally{await ctx.fiber.dispose()}
    }else throw Error('unknown fixture mode')
  }finally{await lease.release()}
}
