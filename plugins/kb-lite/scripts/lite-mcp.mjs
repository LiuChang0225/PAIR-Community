// Private child of the trusted native PAIR Host. No standalone root picker,
// local socket, account/config discovery, or credential-bearing CLI flags.
const MAX_INPUT=3*1024*1024,MAX_OUTPUT=12*1024*1024
if(typeof process.send!=='function'||!process.connected||process.argv.length!==2){
  process.stderr.write('PAIR KB Lite: an authorized native Host connection is required.\n')
  process.exitCode=2
}else{
  let pending=null,sequence=0,stopped=false
  const failResponse=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}})
  const stop=()=>{
    if(stopped)return
    stopped=true
    process.stdin.destroy()
    if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error('SCOPE_REVOKED'))}
    if(process.connected)process.disconnect()
  }
  process.on('disconnect',stop)
  process.once('SIGINT',stop);process.once('SIGTERM',stop)
  process.stdin.once('end',()=>{if(pending)stop()})
  process.on('message',msg=>{
    if(stopped||!pending||!msg||msg.type!=='mcp-response'||msg.seq!==pending.seq){stop();return}
    const p=pending;pending=null;clearTimeout(p.timer);p.resolve({response:msg.response,retire:msg.retire===true})
  })
  function relay(request){
    if(stopped||!process.connected||pending)return Promise.reject(Error('SCOPE_REVOKED'))
    return new Promise((resolve,reject)=>{
      const seq=++sequence,timer=setTimeout(()=>{stop()},120000);timer.unref()
      pending={seq,resolve,reject,timer}
      process.send({type:'mcp-request',seq,request},e=>{if(e)stop()})
    })
  }
  async function output(message){
    if(stopped||message===null)return
    let text=JSON.stringify(message)
    if(Buffer.byteLength(text)>MAX_OUTPUT)text=JSON.stringify(failResponse(message?.id??null,-32001,'RESULT_TOO_LARGE'))
    await new Promise(resolve=>process.stdout.write(text+'\n',resolve))
  }
  let chunks=[],count=0,oversize=false
  async function add(piece){
    if(oversize)return
    count+=piece.length
    if(count>MAX_INPUT){chunks=[];oversize=true}else if(piece.length)chunks.push(piece)
  }
  async function line(){
    if(oversize){await output(failResponse(null,-32600,'REQUEST_TOO_LARGE'));stop();return}
    const raw=Buffer.concat(chunks,count);chunks=[];count=0
    if(!raw.length)return
    let req
    try{const value=new TextDecoder('utf-8',{fatal:true}).decode(raw);req=JSON.parse(value)}
    catch{await output(failResponse(null,-32700,'INVALID_REQUEST'));return}
    try{const answer=await relay(req);await output(answer.response);if(answer.retire)stop()}
    catch{if(!stopped)await output(failResponse(req?.id??null,-32001,'SCOPE_REVOKED'));stop()}
  }
  try{
    for await(const data of process.stdin){
      if(stopped)break
      let start=0,at
      while((at=data.indexOf(10,start))>=0){await add(data.subarray(start,at));await line();if(stopped)break;start=at+1}
      if(stopped)break
      await add(data.subarray(start))
      if(oversize){await output(failResponse(null,-32600,'REQUEST_TOO_LARGE'));break}
    }
  }catch{/* transport closed; never log request content or secrets */}
  finally{stop()}
}
