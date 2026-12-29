// Internal transaction projection for the existing reviewed KC delta.
// This plans/recognizes only transaction-owned artifacts, never grants access,
// opens files, or changes the current Windows external-write admission.
import {uuid,fail,jsonBytes} from './common.mjs'
import {canonicalChanges,assertWritebackMixed,validateCanonicalRelative} from './kc-parity-vault.mjs'

const kind='pair-windows-retained-writeback/v1'
const invalid=()=>fail('KC_WRITEBACK_JOURNAL_INVALID')
const conflict=()=>fail('KC_BOUND_EXTERNAL_CHANGED')
const key=s=>s.normalize('NFC').toLowerCase()
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const row=c=>({path:c.path,kind:c.kind,beforeSha:c.beforeSha,afterSha:c.afterSha,...(c.directory===true?{directory:true}:{})})
function paths(tree){
  if(!tree||!Array.isArray(tree.files)||!Array.isArray(tree.directories))invalid()
  const result=new Set()
  for(const name of [...tree.files.map(x=>x.path),...tree.directories]){
    validateCanonicalRelative(name)
    if(result.has(key(name)))invalid()
    result.add(key(name))
  }
  return result
}
function planFor(changes,before,after,id){
  if(!Array.isArray(changes)||!changes.length||!/^txn_[a-f0-9]{32}$/.test(id))invalid()
  const all=new Set([...paths(before),...paths(after)])
  const delta=canonicalChanges(before,after).map(row)
  // The caller supplied the already reviewed entire canonical delta. No
  // operation-specific policy is added here or inferred from a filename.
  if(!jsonBytes(changes.map(row)).equals(jsonBytes(delta)))invalid()
  const reserve=name=>{
    validateCanonicalRelative(name)
    if(all.has(key(name)))invalid()
    all.add(key(name));return name
  }
  const retainedRoot=reserve('.pair-kc-writeback-retained-'+id)
  // Same-volume moves can preserve inherited security from the original
  // parent. Prepare new objects under their actual intended parent instead
  // of a common retention directory. For a new subtree, stage its complete
  // set of descendants under one sibling of the topmost new directory.
  const addedDirs=new Map(changes.flatMap((c,index)=>c.directory===true&&c.kind==='added'?[[c.path.slice(0,-1),index]]:[]))
  const parent=name=>name.split('/').slice(0,-1).join('/')
  const join=(dir,name)=>dir?dir+'/'+name:name
  const stageRoot=path=>{
    const parts=path.split('/')
    for(let i=1;i<=parts.length;i++){
      const name=parts.slice(0,i).join('/')
      if(addedDirs.has(name))return {root:name,stage:join(parent(name),'.pair-kc-writeback-stage-'+id+'-'+addedDirs.get(name))}
    }
    return null
  }
  const entries=changes.map((change,index)=>{
    const c=row(change),n=index.toString(10)
    const dir=c.directory===true
    const path=dir?c.path.slice(0,-1):c.path
    validateCanonicalRelative(path)
    if(dir){
      if(change.temporary!==null||!['added','deleted'].includes(c.kind)||c.beforeSha!==null||c.afterSha!==null)invalid()
    }else{
      if(!/^\.pair-kc-writeback-tmp_[a-f0-9]{32}$/.test(change.temporary??'')
          ||!((c.kind==='added'&&c.beforeSha===null&&digest(c.afterSha))||(c.kind==='deleted'&&digest(c.beforeSha)&&c.afterSha===null)
          ||(c.kind==='modified'&&digest(c.beforeSha)&&digest(c.afterSha)&&c.beforeSha!==c.afterSha)))invalid()
    }
    // Keep the old physical file/empty directory under one exact same-volume
    // journal area. A backup in a deleted leaf's parent would make that parent
    // nonempty and prevent a reviewed empty-directory removal.
    const hadBefore=dir?c.kind==='deleted':c.beforeSha!==null
    const hasAfter=dir?c.kind==='added':c.afterSha!==null
    const staged=hasAfter?stageRoot(path):null
    const stagePath=hasAfter?(staged?staged.stage+path.slice(staged.root.length):join(parent(path),change.temporary)):null
    return {...c,
      stage:stagePath?reserve(stagePath):null,
      retainedBefore:hadBefore?reserve(retainedRoot+'/before-'+n):null,
      retainedAfter:hasAfter?reserve(retainedRoot+'/after-'+n):null}
  })
  return {kind,id,retainedRoot,entries}
}
// Called only with an operation-specific delta already admitted by KC/PAIR.
// The exact plan belongs in the complete durable intent before any creation.
export function planWindowsRetainedWriteback(changes,before,after){
  return planFor(changes,before,after,uuid('txn'))
}
export function validateWindowsRetainedWriteback(plan,changes,before,after){
  if(!plan||!jsonBytes(plan).equals(jsonBytes(planFor(changes,before,after,plan.id))))invalid()
  return plan
}

/**
 * Observe the visible approved tree with precise pending artifacts separated.
 * Input is the existing full selected-directory capture, after ordinary
 * native identity/data checks. This is never used for ordinary reads or to
 * delete an unknown member. A staging prefix is not guessed here; incomplete
 * staging remains pending until the native recovery worker can prove it.
 */
export function observeWindowsRetainedWriteback(actual,before,after,changes,plan,{resolved=false}={}){
  validateWindowsRetainedWriteback(plan,changes,before,after);paths(actual)
  const expected=new Map([[plan.retainedRoot,{directory:true}]])
  for(const c of plan.entries){
    if(c.stage)expected.set(c.stage,c.directory?{directory:true}:{sha:c.afterSha})
    if(c.retainedBefore)expected.set(c.retainedBefore,c.directory?{directory:true}:{sha:c.beforeSha})
    if(c.retainedAfter)expected.set(c.retainedAfter,c.directory?{directory:true}:{sha:c.afterSha})
  }
  const observed=new Set(),files=[],directories=[]
  const stageDirectories=plan.entries.filter(c=>c.stage&&c.directory).map(c=>c.stage)
  const underArtifact=s=>s.startsWith(plan.retainedRoot+'/')||stageDirectories.some(dir=>s.startsWith(dir+'/'))
  const underRetained=s=>s.startsWith(plan.retainedRoot+'/')
  for(const f of actual.files){
    const e=expected.get(f.path)
    if(e){
      if(e.directory||f.sha!==e.sha||!digest(f.sha))conflict()
      observed.add(f.path)
    }else{
      // Unknown content inside a transaction area is still real content; it
      // must never be hidden, overwritten, or removed by recovery.
      if(underArtifact(f.path))conflict()
      files.push(f)
    }
  }
  for(const dir of actual.directories){
    const e=expected.get(dir)
    if(e){
      if(!e.directory)conflict()
      observed.add(dir)
    }else{
      if(underArtifact(dir))conflict()
      directories.push(dir)
    }
  }
  if([...observed].some(underRetained)&&!observed.has(plan.retainedRoot))conflict()
  // If a reviewed old object is no longer at its canonical name, that same
  // approved complete preimage must have been retained. A primary stream hash
  // is not native metadata/identity proof; the writer verifies those separately.
  const live=new Map(files.map(f=>[f.path,f.sha])),liveDirs=new Set(directories)
  const gaps=[],validationFiles=[...files]
  for(const c of plan.entries){
    if(c.directory){
      if(!resolved&&c.kind==='deleted'&&!liveDirs.has(c.path.slice(0,-1))&&!observed.has(c.retainedBefore))conflict()
      continue
    }
    const actual=live.get(c.path)??null
    if(!resolved&&c.beforeSha!==null&&actual!==c.beforeSha&&!observed.has(c.retainedBefore))conflict()
    // A default native replace may leave known source names after failure.
    // Do not call this completed/approved content: admit a missing modified
    // live name only as a pending state when both complete reviewed images
    // remain in their exact registered artifacts.
    if(c.kind==='modified'&&actual===null){
      if(resolved)conflict()
      if(!observed.has(c.retainedBefore)||!observed.has(c.stage)&&!observed.has(c.retainedAfter))conflict()
      gaps.push(c.path);validationFiles.push({path:c.path,sha:c.beforeSha})
    }
  }
  assertWritebackMixed({files:validationFiles,directories},before,after,[])
  return {live:{...actual,files,directories},observed:[...observed].sort(),pendingGaps:gaps}
}
