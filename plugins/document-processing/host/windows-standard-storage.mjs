// Observes only a live, carrier-owned ordinary local profile. Owner+effective
// access and Windows file identities are obtained on held handles by the same
// read-only primitives as existing PAIR KB storage. No policy or ACL changes.
import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join,resolve,isAbsolute,relative,sep} from 'node:path'
import {open,writeFile,lstat,realpath,readdir,unlink,rmdir} from 'node:fs/promises'
import {standardSelfAdmission} from './windows-standard-owner.mjs'
const worker=fileURLToPath(new URL('../runtime/win_profile_observer.py',import.meta.url))
const denied=()=>{throw Error('WINDOWS_STANDARD_STORAGE_UNQUALIFIED')}
const under=(a,b)=>{const r=relative(a,b);return !!r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
export async function observeWindowsStandardStorage(value,area,entries,signal){
 const a=await standardSelfAdmission('@pair/document-processing')
 if(a?.value!==value||!value||!['pair-document-processing','pair-kb-lite'].includes(area)||
    !(signal instanceof AbortSignal)||signal.aborted||!Array.isArray(entries)||entries.length<1||entries.length>384)denied()
 const base=join(value.profileRoot,area),exe=join(value.runtimeRoot,'native','document-processing','dependencies','python','python.exe')
 const seen=new Set()
 async function sample(row){
  const [path,kind]=row
  if(typeof path!=='string'||resolve(path)!==path||(![value.profileRoot,base].includes(path)&&!under(base,path))||
   (area==='pair-kb-lite'&&![value.profileRoot,base,join(base,'.pair-kc-code')].includes(path)&&!under(join(base,'.pair-kc-code'),path))||
   !['file','directory'].includes(kind)||await realpath(path)!==path)denied()
  const s=await lstat(path,{bigint:true})
  if(s.ino<=0n||s.dev<0n||s.isSymbolicLink()||(kind==='directory'?!s.isDirectory():!s.isFile()||s.nlink!==1n))denied()
  return [path,kind,String(s.dev),String(s.ino),String(s.birthtimeNs)]
 }
 const rows=[];for(const entry of entries){const row=await sample(entry);if(seen.has(row[0]))denied();seen.add(row[0]);rows.push(row)}
 if(a.query()!==value)denied();signal.throwIfAborted()
 const env={SystemRoot:process.env.SystemRoot||process.env.WINDIR}
 const result=await new Promise((yes,no)=>{
  const child=execFile(exe,['-I','-B','-X','utf8',worker],{env,cwd:value.runtimeRoot,windowsHide:true,shell:false,signal,timeout:45000,maxBuffer:4096},(e,stdout)=>{
   if(e){no(Error('WINDOWS_STANDARD_STORAGE_UNQUALIFIED'));return}try{yes(JSON.parse(stdout))}catch{no(Error('WINDOWS_STANDARD_STORAGE_UNQUALIFIED'))}
  })
  child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({profile:value.profileRoot,area,entries:rows}))
 })
 if(result?.ok!==true||result.checked!==rows.length||typeof result.tokenElevated!=='boolean'||a.query()!==value)denied()
 for(let i=0;i<entries.length;i++)if(JSON.stringify(await sample(entries[i]))!==JSON.stringify(rows[i]))denied()
 signal.throwIfAborted();return true
}

// On the new Windows route, check the empty, new file before writing user
// content, and bind the observed name to the exact still-open private file.
export async function exclusivePrivateWrite(path,bytes,observer){
 if(!observer)return writeFile(path,bytes,{flag:'wx',mode:0o600})
 const fd=await open(path,'wx',0o600)
 try{
  const initial=await fd.stat({bigint:true})
  const same=s=>s.dev===initial.dev&&s.ino===initial.ino&&s.nlink===1n&&s.isFile()
  if(!same(initial)||initial.size!==0n||await observer([[path,'file']])!==true||!same(await lstat(path,{bigint:true})))denied()
  await fd.writeFile(bytes)
  if(!same(await fd.stat({bigint:true}))||!same(await lstat(path,{bigint:true}))||await observer([[path,'file']])!==true)denied()
 }finally{await fd.close()}
}

// Only remove this operation's known, still-private, ordinary flat scratch
// members. A partial worker or changed/unknown entry is left in-place
// rather than recursively traversed, even on cancellation/restart.
export async function retirePrivateFlat(pin,names,confirm,observer){
 await confirm(pin)
 const dir=pin.path,obs=async rows=>{
  for(let i=0;i<rows.length;i+=256)if(await observer(rows.slice(i,i+256),{cleanup:true})!==true)denied()
 }
 const items=await readdir(dir,{withFileTypes:true}),rows=[[dir,'directory']],ids=[]
 for(const e of items){
  if(!names.has(e.name)||!e.isFile()||e.isSymbolicLink())denied()
  const p=join(dir,e.name),st=await lstat(p,{bigint:true})
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n)denied()
  rows.push([p,'file']);ids.push([p,st])
 }
 await obs(rows);await confirm(pin)
 for(const [p,st] of ids){
  const now=await lstat(p,{bigint:true})
  if(now.dev!==st.dev||now.ino!==st.ino||now.birthtimeNs!==st.birthtimeNs||now.ctimeNs!==st.ctimeNs||now.size!==st.size||now.nlink!==1n||!now.isFile())denied()
  await unlink(p)
 }
 await confirm(pin);await rmdir(dir)
}
