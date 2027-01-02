import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
const [root,repo]=process.argv.slice(2)
const rev='44221b4f755bfac8cd7ec7dbce57e9d3271f87b5'
const rootPath=path.resolve(root),repoPath=path.resolve(repo)
let phase='SOURCE_PINS'
try{
 const pins=JSON.parse(fs.readFileSync(new URL('./source-pins.json',import.meta.url),'utf8'))
 if(pins.sourceRevision!==rev||Object.keys(pins.sourceRoster).length!==15)throw Error()
 const receipt={}
 for(const [f,expected] of Object.entries(pins.sourceRoster)){
  phase='SOURCE_PATH'
  if(!f.startsWith('vendor/dsh/')||!f.endsWith('.ts')||f.includes('..')||!/^[a-f0-9]{64}$/.test(expected))throw Error()
  const src=path.join(repoPath,f),out=path.join(rootPath,f)
  phase='SOURCE_FILE_MISSING'
  if(!fs.existsSync(src))throw Error()
  phase='SOURCE_FILE_TYPE'
  const st=fs.lstatSync(src)
  if(!st.isFile()||st.isSymbolicLink()||(process.platform==='win32'?fs.realpathSync(src).toLowerCase()!==src.toLowerCase():fs.realpathSync(src)!==src))throw Error()
  phase='SOURCE_SHA_MISMATCH'
  const b=fs.readFileSync(src),sha=createHash('sha256').update(b).digest('hex')
  if(sha!==expected)throw Error()
  phase='SOURCE_WRITE'
  fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,b,{flag:'wx'});receipt[f]=sha
 }
 phase='SOURCE_RECEIPT'
 fs.writeFileSync(path.join(rootPath,'package.json'),'{"type":"module"}\n',{flag:'wx'})
 fs.writeFileSync(path.join(rootPath,'source-roster.json'),JSON.stringify(receipt),{flag:'wx'})
 console.log(JSON.stringify({sourceRevision:rev,sourceRoster:receipt}))
}catch{console.log(JSON.stringify({status:'HOLD',code:phase}));process.exitCode=1}
