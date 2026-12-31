/** One physical intent record, durable replacement, caller-held owner lease. */
import {createHash,randomUUID} from 'node:crypto'
import {closeSync,constants,fsyncSync,lstatSync,openSync,renameSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {readUpdatePhysical,updatePhysicalDirectory} from './local-source.mjs'
import {requireWindowsUpdatePublication,rejectWindowsUpdateMetadataResidue} from './windows-update-publication.mjs'
export const digestIntent=b=>createHash('sha256').update(b).digest('hex')
export const intentAbsent=p=>{try{lstatSync(p);return false}catch(e){if(e?.code==='ENOENT')return true;throw e}}
export const syncIntentDirectory=p=>{updatePhysicalDirectory(p);const fd=openSync(p,constants.O_RDONLY);try{fsyncSync(fd)}finally{closeSync(fd)}}
const fail=code=>{throw Object.assign(Error(code),{code})}
export function readIntent(root,validate,readMeter){
 if(intentAbsent(join(root,'intent.json')))return null
 const raw=readUpdatePhysical(root,'intent.json',1024*1024,undefined,readMeter);let value
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{fail('PAIR_UPDATE_STARTUP_METADATA')}
 if(!validate(value))fail('PAIR_UPDATE_STARTUP_JOURNAL')
 return {v:value,digest:digestIntent(raw)}
}
export function replaceIntent(root,value,expected,validate,readMeter,windowsPublication){
 if(windowsPublication!==undefined){
  const profileRoot=dirname(root),writer=requireWindowsUpdatePublication(windowsPublication,profileRoot)
  if(root!==join(profileRoot,'.enterprise-update-qualification'))fail('PAIR_UPDATE_WIN_OWNER_REQUIRED')
  rejectWindowsUpdateMetadataResidue(profileRoot)
  const prior=readIntent(root,validate,readMeter)
  if((prior?.digest??null)!==expected||!validate(value))fail('PAIR_UPDATE_STARTUP_CONFLICT')
  const bytes=Buffer.from(JSON.stringify(value)),published=writer.publish('intent',bytes,expected)
  rejectWindowsUpdateMetadataResidue(profileRoot)
  const committed=readIntent(root,validate,readMeter)
  if(published.digest!==digestIntent(bytes)||committed?.digest!==published.digest)fail('PAIR_UPDATE_STARTUP_JOURNAL')
  return committed
 }

 const prior=readIntent(root,validate,readMeter)
 if((prior?.digest??null)!==expected||!validate(value))fail('PAIR_UPDATE_STARTUP_CONFLICT')
 const p=join(root,'intent.json'),tmp=join(root,'.intent-'+randomUUID()+'.partial'),b=Buffer.from(JSON.stringify(value))
 const fd=openSync(tmp,'wx',0o600);try{writeFileSync(fd,b);fsyncSync(fd)}finally{closeSync(fd)}
 if((readIntent(root,validate,readMeter)?.digest??null)!==expected)fail('PAIR_UPDATE_STARTUP_CONFLICT')
 renameSync(tmp,p);syncIntentDirectory(root)
 const committed=readIntent(root,validate,readMeter);if(committed?.digest!==digestIntent(b))fail('PAIR_UPDATE_STARTUP_JOURNAL')
 return committed
}
