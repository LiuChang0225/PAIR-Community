// A local OS lock, shared by independent PAIR processes. The official Node
// runtime already has SQLite's cross-platform file-lock implementation; no
// tables, database contents, background service, or lock expiry heuristic.
// Merely holding BEGIN IMMEDIATE without writes leaves this inode at 0 bytes.
// Keeping the same inode (not unlinking it) avoids lock replacement races.
import {open,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {confirmDir,ensureAuthorized,fail} from './common.mjs'
export async function withBindingAdmissionLock(home,opts,publish){
  await ensureAuthorized(opts);await confirmDir(home)
  const file=join(home.path,'.kb-lite-binding-admission')
  try{const fd=await open(file,'ax',0o600);await fd.close()}catch(e){if(e.code!=='EEXIST')fail('KC_BINDING_LOCK_UNAVAILABLE')}
  async function identity(){
    const st=await lstat(file,{bigint:true})
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n||st.ino===0n||st.size!==0n)fail('KC_BINDING_LOCK_UNAVAILABLE')
    return st.dev+':'+st.ino
  }
  let db
  try{
    const id=await identity()
    try{
      const {DatabaseSync}=await import('node:sqlite')
      db=new DatabaseSync(file,{allowExtension:false,timeout:0})
      db.exec('BEGIN IMMEDIATE')
    }catch(e){fail(e.errcode===5||e.errcode===6?'KC_BUSY':'KC_BINDING_LOCK_UNAVAILABLE')}
    await confirmDir(home);if(await identity()!==id)fail('KC_BINDING_LOCK_UNAVAILABLE')
    await ensureAuthorized(opts)
    return await publish()
  }finally{
    // No SQL writes ever take place. close() releases the OS lock; process
    // death also releases it without leaving a stale owner/claim to steal.
    db?.close()
  }
}
