// A real host-owned metadata lease/cut in a disposable test profile.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {persistence} from './native-fixture.mjs'
import {acquireMetadataLease,planMetadataActivation,stageMetadataActivation} from './index.mjs'
const [leaf,mode]=process.argv.slice(2),fixture=process.env.PAIR_B21C_FIXTURE_ROOT
assert.ok(fixture);assert.match(leaf,/^metadata-[a-zA-Z0-9]+$/)
assert.ok(['hold','stage','contend'].includes(mode))
const root=join(fixture,leaf)
if(mode==='contend'){
  await assert.rejects(acquireMetadataLease(root),{code:'PAIR_METADATA_LEASE_BUSY'})
  console.log('busy')
}else{
  const lease=await acquireMetadataLease(root)
  const ctx=await persistence(root)
  try{
    if(mode==='stage'){
      const plan=await planMetadataActivation(lease,ctx.sessionPersistence)
      const staged=await stageMetadataActivation(lease,plan)
      process.send({activationId:staged.activationId})
    }else process.send({held:true})
    await new Promise(()=>setInterval(()=>{},1000))
  }finally{await ctx.fiber.dispose();await lease.release()}
}
