import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const [root, repo, gitExe] = process.argv.slice(2)
const rev='44221b4f755bfac8cd7ec7dbce57e9d3271f87b5'
const run=(file,args)=>{const r=spawnSync(file,args,{maxBuffer:64*1024*1024});if(r.status!==0)throw Error('command failed: '+file);return r.stdout}
const src='vendor/dsh/packages/experimental/speech-to-text-sensevoice/src'
const files=[...['worker','config','inference','input','process-server'].map(n=>src+'/'+n+'.ts'),'vendor/dsh/packages/experimental/speech-to-text/src/wave.ts','vendor/dsh/packages/util/timeout/src/index.ts','vendor/dsh/vendor/schemastery/src/index.ts',...['index','array','misc','string','time','types','volatile'].map(n=>'vendor/dsh/vendor/cosmokit/src/'+n+'.ts')]
const receipt={}
for(const f of files){const b=run(gitExe,['-C',repo,'show',rev+':'+f]);const out=path.join(root,f);fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,b);receipt[f]=createHash('sha256').update(b).digest('hex')}
fs.writeFileSync(path.join(root,'package.json'),'{"type":"module"}\n')
fs.writeFileSync(path.join(root,'source-roster.json'),JSON.stringify(receipt))
console.log(JSON.stringify({sourceRevision:rev,sourceRoster:receipt}))
