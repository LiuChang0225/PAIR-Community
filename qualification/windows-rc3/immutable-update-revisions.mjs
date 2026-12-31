// Synthetic qualification store logic. No product authority or migration.
import {createHash} from 'node:crypto'
const sha=b=>createHash('sha256').update(b).digest('hex')
const assert=(v,code='PAIR_UPDATE_REVISION_INVALID')=>{if(!v)throw Object.assign(Error(code),{code})}
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const encode=x=>Buffer.from(JSON.stringify(x))
const decode=raw=>{assert(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=1024*1024);let x;try{x=JSON.parse(raw)}catch{assert(false)}assert(encode(x).equals(raw));return x}
const roles=['high-water','intent']
const MAX=32
const advance=(role,prior,bytes)=>{
 if(role!=='high-water')return
 const current=decode(bytes),old=prior?decode(prior.bytes):null
 assert(Number.isSafeInteger(current.sequence)&&current.sequence>0&&(!old||current.sequence>old.sequence),'PAIR_UPDATE_ROLLBACK')
}
const name=(role,n,phase)=>role+'-'+String(n).padStart(4,'0')+'-'+phase+'.json'
export function revisionStore(io,admission,{freshAdmission=false}={}){
 assert(hex(admission)&&typeof freshAdmission==='boolean')
 const originBytes=encode({schema:'pair-update-revision-probe/v2',admission})
 function inspect(){
  const entries=io.list()
  assert(entries.length<=1+roles.length*MAX*2&&new Set(entries).size===entries.length)
  assert(entries.includes('origin.json'),'PAIR_UPDATE_REVISION_ORIGIN')
  assert(io.read('origin.json').equals(originBytes),'PAIR_UPDATE_REVISION_ORIGIN')
  const expected=new Set(['origin.json']), result={}
  for(const role of roles){
   let prior=null
   for(let n=1;n<=MAX;n++){
    const p=name(role,n,'pending'),c=name(role,n,'commit')
    if(!entries.includes(p)&&!entries.includes(c))break
    assert(entries.includes(p)&&entries.includes(c),'PAIR_UPDATE_REVISION_PENDING')
    expected.add(p);expected.add(c)
    const pendingRaw=io.read(p),pending=decode(pendingRaw),raw=io.read(c),commit=decode(raw)
    const predecessor=prior?.digest??null
    assert(encode({role,generation:n,predecessor,rawDigest:pending.rawDigest}).equals(pendingRaw)&&hex(pending.rawDigest))
    assert(typeof commit.raw==='string')
    const bytes=Buffer.from(commit.raw,'base64')
    assert(bytes.length>0&&bytes.length<=512*1024&&bytes.toString('base64')===commit.raw&&sha(bytes)===pending.rawDigest)
    assert(encode({role,generation:n,predecessor,pendingDigest:sha(pendingRaw),raw:commit.raw}).equals(raw))
    advance(role,prior,bytes)
    prior={generation:n,digest:sha(raw),bytes}
   }
   result[role]=prior
  }
  assert(entries.every(x=>expected.has(x)),'PAIR_UPDATE_REVISION_INVENTORY')
  assert(io.list().slice().sort().join('\n')===entries.slice().sort().join('\n'),'PAIR_UPDATE_REVISION_INVENTORY')
  return result
 }
 return Object.freeze({
  // Only explicit first-admission fixture, not automatic initialization.
  admitFresh(){assert(freshAdmission&&io.list().length===0,'PAIR_UPDATE_REVISION_ORIGIN');freshAdmission=false;io.create('origin.json',originBytes);inspect()},
  inspect,
  append(role,bytes,expected,{interrupt=false}={}){
   assert(roles.includes(role)&&Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=512*1024&&(expected===null||hex(expected)))
   const current=inspect()[role]
   assert((current?.digest??null)===expected,'PAIR_UPDATE_STARTUP_CONFLICT')
   if(current?.bytes.equals(bytes))return current
   advance(role,current,bytes)
   const generation=(current?.generation??0)+1
   assert(generation<=MAX,'PAIR_UPDATE_REVISION_LIMIT')
   const pending=encode({role,generation,predecessor:expected,rawDigest:sha(bytes)})
   const commit=encode({role,generation,predecessor:expected,pendingDigest:sha(pending),raw:bytes.toString('base64')})
   io.create(name(role,generation,'pending'),pending)
   if(interrupt)throw Object.assign(Error('PAIR_UPDATE_REVISION_PENDING'),{code:'PAIR_UPDATE_REVISION_PENDING'})
   io.create(name(role,generation,'commit'),commit)
   const selected=inspect()[role]
   assert(selected.generation===generation&&selected.digest===sha(commit)&&selected.bytes.equals(bytes))
   return selected
  }
 })
}
