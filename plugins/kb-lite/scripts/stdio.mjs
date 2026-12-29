import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { createOwner, Fault } from '../host/bridge.mjs'
const [root, python, upstream]=process.argv.slice(2)
if(!root || !python || !upstream || process.argv.length!==5){console.error('Usage: node scripts/stdio.mjs <selected-vault> <approved-python> <pinned-kc-source>');process.exitCode=2}
else {
 const peer=Object.freeze({}), scope=Object.freeze({principal:'external-user',project:'external-project',session:'stdio-session'})
 const owner=createOwner({python:resolve(python),upstream:resolve(upstream),catalog:[{id:'selected',label:'Project Wiki',root:resolve(root),principals:[scope.principal],projects:[scope.project]}],resolveScope:async p=>p===peer?scope:null})
 let rl,stopping=false
 const stop=()=>{stopping=true;rl?.close();process.stdin.pause();void owner.close()}
 process.once('SIGINT',stop);process.once('SIGTERM',stop)
 try{await owner.select(peer,'selected');if(stopping)throw new Fault('SCOPE_REVOKED');rl=createInterface({input:process.stdin,crlfDelay:Infinity})
  for await(const line of rl){if(stopping)break;let req;try{if(Buffer.byteLength(line)>32768)throw new Fault('REQUEST_TOO_LARGE');req=JSON.parse(line);if(req.method==='notifications/initialized'&&req.id===undefined)continue;const v=await owner.request(peer,req);console.log(JSON.stringify(v))}
  catch(e){console.log(JSON.stringify({jsonrpc:'2.0',id:req?.id??null,error:{code:-32602,message:e instanceof Fault?e.code:'INVALID_REQUEST'}}))}}
 }catch(e){console.error(e instanceof Fault?e.code:'FAILED_TO_OPEN_VAULT');process.exitCode=2}finally{await owner.close();process.off('SIGINT',stop);process.off('SIGTERM',stop)}
}
