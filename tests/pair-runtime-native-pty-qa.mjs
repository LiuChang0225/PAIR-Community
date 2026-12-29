/** Native direct PTY regression: load from the same anchor as subprocess-local. */
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {readFileSync,realpathSync,existsSync,mkdirSync} from 'node:fs'
import {join,sep,resolve,delimiter} from 'node:path'
import assert from 'node:assert/strict'
assert.equal(process.versions.node,'24.22.3')
const target=process.platform+'-'+process.arch
assert(['darwin-arm64','win32-x64'].includes(target))
const [runtimeArg,workArg,expected]=process.argv.slice(2)
assert(runtimeArg&&workArg&&/^[a-f0-9]{64}$/.test(expected??''))
const root=realpathSync(runtimeArg),work=resolve(workArg)
assert(!existsSync(work)&&!work.startsWith(root+sep));mkdirSync(work)
const manifestBytes=readFileSync(join(root,'pair-runtime-prototype.json'))
const digest=createHash('sha256').update(manifestBytes).digest('hex')
assert.equal(digest,expected)
const m=JSON.parse(manifestBytes);assert.equal(m.platform+'-'+m.arch,target)
const req=createRequire(join(root,'upstream/packages/subprocess/subprocess-local/package.json'))
assert(realpathSync(req.resolve('node-pty')).startsWith(root+sep))
const {spawn}=req('node-pty')
const w=process.platform==='win32'
const sys=process.env.SystemRoot??'C:\\Windows'
const shell=w?join(sys,'System32','cmd.exe'):'/bin/zsh'
const env=w?{SystemRoot:sys,COMSPEC:shell,PATH:join(sys,'System32')+delimiter+sys,USERPROFILE:work,HOME:work,TEMP:work,TMP:work}:
 {PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:work,HISTFILE:'/dev/null',TERM:'xterm-256color',PS1:'qa> '}
const term=spawn(shell,w?['/d','/q']:['-f'],{name:'xterm-256color',cols:80,rows:24,cwd:work,env})
const marker='PAIR_LEAN_NATIVE_1702_OK', resizedMarker='PAIR_LEAN_RESIZED_1702_OK'
const cmd=w?"set QA_MARK=1702\r":"printf '%s%s\\n' 'PAIR_LEAN_NATIVE_' '1702_OK'\r"
let rolling='',stage=0,closed=false
const start=Date.now()
const timer=setTimeout(()=>{if(!closed)term.kill();process.exitCode=1},15000)
term.onData(chunk=>{
 try{
 rolling=(rolling+chunk).slice(-8192)
 if(stage===0&&rolling.includes(marker)){
   stage=1
   term.resize(100,30)
   assert.equal(term.cols,100);assert.equal(term.rows,30)
   term.write(w?'echo PAIR_LEAN_RESIZED_%QA_MARK%_OK\r':"printf '%s%s\\n' 'PAIR_LEAN_RESIZED_' '1702_OK'\r")
 }else if(stage===1&&rolling.includes(resizedMarker)){
   stage=2;term.write('exit\r')
 }
 }catch(e){process.exitCode=1;console.error(e.message);term.kill()}
})
term.onExit(e=>{
 clearTimeout(timer);closed=true
 assert.equal(e.exitCode,0);assert.equal(stage,2,'Terminal did not complete marker and resize round trip')
 assert.equal(process.exitCode??0,0)
 console.log(JSON.stringify({kind:'pair-lean-direct-native-pty',manifestSha256:digest,pair:m.pair,platform:target,node:process.versions.node,
   insideArtifact:true,markerReceived:true,resizeAndSecondCommand:true,normalExit:true,elapsedMs:Date.now()-start,scope:'Direct native PTY, not browser terminal'}))
})
setTimeout(()=>{term.write(cmd);if(w)term.write('echo PAIR_LEAN_NATIVE_%QA_MARK%_OK\r')},300)
