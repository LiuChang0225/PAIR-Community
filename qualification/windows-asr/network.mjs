import net from 'node:net'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const [ip,mode]=process.argv.slice(2);assert(net.isIP(ip)&&!ip.startsWith('127.')&&ip!=='::1')
const connected=await new Promise(resolve=>{const s=net.connect(443,ip);s.setTimeout(2000);s.on('connect',()=>{s.destroy();resolve(true)});s.on('error',()=>resolve(false));s.on('timeout',()=>{s.destroy();resolve(false)})})
assert.equal(connected,mode==='allow')
const listener=net.createServer(s=>s.end('local'));await new Promise((r,j)=>{listener.once('error',j);listener.listen(0,'127.0.0.1',r)})
try{const value=await new Promise((r,j)=>{const c=net.connect(listener.address().port,'127.0.0.1');c.once('error',j);c.once('data',b=>{c.destroy();r(b.toString())});c.setTimeout(1000,()=>{c.destroy();j(Error('loopback timeout'))})});assert.equal(value,'local')}finally{await new Promise(r=>listener.close(r))}
let childConfirmed=false
if(mode==='deny-child'){const c=spawnSync(process.execPath,[process.argv[1],ip,'deny'],{timeout:6000,encoding:'utf8'});assert.equal(c.status,0);const v=JSON.parse(c.stdout);assert.equal(v.nonLoopbackConnected,false);assert.equal(v.loopbackConnected,true);childConfirmed=true}
console.log(JSON.stringify({mode,nonLoopbackConnected:connected,loopbackConnected:true,addressFamily:net.isIP(ip),childConfirmed,ipv6ConnectivityTested:false}))
