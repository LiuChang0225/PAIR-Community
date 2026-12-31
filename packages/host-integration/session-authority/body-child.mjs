import { openV5BodyStore } from './body.mjs'
import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
const [mode,root,id,bindingJSON]=process.argv.slice(2)
const binding=JSON.parse(bindingJSON)
const backend=await openV5BodyStore({profileRoot:root,legacyPersistenceId:JSON.stringify(['jsonl',join(root,'sessions')]),backend:'jsonl',compression:'none'})
if(mode==='inspect'){
  const s=await backend.inspect(id)
  console.log(JSON.stringify({events:s.events,binding:s.observation.envelope.engineBinding,tornTailBytes:s.tornTailBytes,committedBytes:s.committedBytes}))
}else if(mode==='create-pending'){
  const probe=await open(join(root,'fixture-probe'),'wx')
  const proto=Object.getPrototypeOf(probe),original=proto.writeFile;await probe.close()
  proto.writeFile=async function(bytes,...args){
    if(bytes instanceof Uint8Array&&JSON.parse(bytes.toString()).id===id){
      process.send({phase:'before-publish'})
      await new Promise(resolve=>process.once('message',resolve))
    }
    return original.call(this,bytes,...args)
  }
  const writer=await backend.create({version:4,id,createdAt:1,isSeeded:false},binding)
  await writer.close();process.disconnect()
}else if(mode==='create'){
  let writer
  try{
    writer=await backend.create({version:4,id,createdAt:1,isSeeded:false},binding)
    process.send({phase:'held'})
    await new Promise(resolve=>process.once('message',resolve))
  }catch(e){process.send({phase:'error',code:e.code})}
  finally{await writer?.close();process.disconnect()}
}else if(mode==='interrupt'){
  const s=await backend.inspect(id)
  const writer=await backend.openWrite(s,binding)
  // Test-only fault injection of an interrupted *actual adapter write*.
  // Real candidate code calls FileHandle.write; allow exactly a complete
  // event row and part of the next event to be written and fsynced, then
  // notify the parent and suspend inside that same call for a hard kill.
  const probe=await open(join(root,'sessions-v5','_no-cwd',id,'session.v5.jsonl'),'r')
  const target=(await probe.stat({bigint:true})).ino
  const proto=Object.getPrototypeOf(probe), original=proto.write;await probe.close()
  proto.write=async function(buffer,offset,length,position){
    if((await this.stat({bigint:true})).ino===target&&buffer instanceof Uint8Array){
      const newline=buffer.indexOf(10,offset)
      if(newline<0||newline+4>=offset+length)throw Error('fixture requires two rows')
      const count=newline-offset+4
      const r=await original.call(this,buffer,offset,count,position)
      if(r.bytesWritten!==count)throw Error('fixture partial write failed')
      await this.sync()
      process.send({phase:'partial',written:count})
      await new Promise(resolve=>process.once('message',resolve))
    }
    return original.call(this,buffer,offset,length,position)
  }
  try{
    await writer.append([
      {type:'turn/start',seq:s.events.length,time:2,data:{turn:1}},
      {type:'turn/end',seq:s.events.length+1,time:3,data:{turn:1,reason:{kind:'completed'}}},
    ])
    process.send({phase:'unexpected-completion'})
  }finally{await writer.close();process.disconnect()}
}else throw Error('unknown fixture mode')
