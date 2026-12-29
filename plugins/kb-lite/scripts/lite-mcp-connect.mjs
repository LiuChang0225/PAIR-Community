// Standard external stdio launcher, but only for an explicitly issued,
// short-lived private native PAIR invitation. POSIX only; no discovery.
import { lstat,realpath,open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname,basename,resolve,isAbsolute,join } from 'node:path'
import { createConnection } from 'node:net'
const bad=()=>{throw Error('LOCAL_CONNECTOR_REQUIRED')}
const mode=x=>Number(x.mode&0o777n)
const pin=x=>[String(x.dev),String(x.ino)]
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const owned=x=>Number(x.uid)===process.getuid()
async function directory(path){
  const s=await lstat(path,{bigint:true})
  if(await realpath(path)!==path||!s.isDirectory()||s.isSymbolicLink()||!owned(s)||mode(s)!==0o700||s.ino<=0n)bad()
  return pin(s)
}
async function descriptor(path){
  if(!['linux','darwin'].includes(process.platform)||typeof process.getuid!=='function'||!isAbsolute(path)||resolve(path)!==path||basename(path)!=='pair-kb-mcp.json'||!/^pair-kc-mcp-[A-Za-z0-9]{6}$/.test(basename(dirname(path))))bad()
  const parent=dirname(path),before=await directory(parent),s=await lstat(path,{bigint:true})
  if(!s.isFile()||s.isSymbolicLink()||!owned(s)||mode(s)!==0o600||s.nlink!==1n||s.size<1n||s.size>1024n)bad()
  const f=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  let value
  try{
    const fs=await f.stat({bigint:true})
    if(!fs.isFile()||!same(pin(fs),pin(s))||!owned(fs)||mode(fs)!==0o600||fs.nlink!==1n||fs.size!==s.size)bad()
    const bytes=Buffer.alloc(Number(s.size)),r=await f.read(bytes,0,bytes.length,0)
    if(r.bytesRead!==bytes.length||!(await directory(parent)).every((x,i)=>x===before[i]))bad()
    const after=await f.stat({bigint:true})
    if(after.size!==s.size||after.mtimeNs!==s.mtimeNs||after.ctimeNs!==s.ctimeNs||!same(pin(after),pin(s))||!owned(after)||mode(after)!==0o600)bad()
    value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  }finally{await f.close()}
  const socketPath=join(parent,'mcp.sock'),ss=await lstat(socketPath,{bigint:true})
  if(!ss.isSocket()||!owned(ss)||mode(ss)!==0o600||!value||Object.keys(value).sort().join(',')!=='expiresAt,socket,token,version'||value.version!==1||value.socket!=='mcp.sock'||typeof value.token!=='string'||!/^[a-f0-9]{64}$/.test(value.token)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=Date.now()||value.expiresAt-Date.now()>60000)bad()
  return {socketPath,token:value.token}
}
let socket
try{
  if(process.argv.length!==3)bad()
  const invite=await descriptor(process.argv[2])
  socket=createConnection(invite.socketPath)
  let timer
  try{await new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('LOCAL_CONNECTOR_REQUIRED')),5000);socket.once('connect',resolve);socket.once('error',reject)})}finally{clearTimeout(timer)}
  socket.write(invite.token+'\n');invite.token=null
  // stdio only after handing the one-use receipt to the already-owned Host.
  const stop=()=>{process.stdin.unpipe(socket);process.stdin.pause();socket.destroy()}
  process.once('SIGINT',stop);process.once('SIGTERM',stop)
  socket.on('error',stop);socket.once('close',stop)
  process.stdin.pipe(socket);socket.pipe(process.stdout,{end:false})
  await new Promise(resolve=>socket.once('close',resolve))
  process.off('SIGINT',stop);process.off('SIGTERM',stop)
}catch{
  socket?.destroy()
  process.stderr.write('PAIR KB Lite: obtain a new authorized local invitation from PAIR.\n')
  process.exitCode=2
}
