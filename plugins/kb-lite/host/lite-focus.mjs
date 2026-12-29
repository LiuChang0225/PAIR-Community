import {createHash} from 'node:crypto'
const marks=new Map([['related',0],['selected',1],['retrieved',2],['read',3],['cited',4]])
const actions=['selected','retrieved','read','cited']
const MAX_NODES=40,MAX_EDGES=120,MAX_RECEIPTS=128
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x)
const notePath=x=>typeof x==='string'&&x.startsWith('wiki/')&&x.endsWith('.md')&&x.length<=240&&!x.includes('\\')&&!x.includes('\0')&&x.split('/').every(p=>p&&!p.startsWith('.'))
const identity=r=>JSON.stringify([r.docId,r.versionId,r.anchorId??'file'])
const focusKey=e=>e.path?'note:'+e.path:'doc:'+identity(e.ref)
const h=x=>createHash('sha256').update(x).digest('hex').slice(0,32)
const keyOf=(scope,vault,snapshotId,epoch)=>JSON.stringify([scope.project,scope.task,scope.session,scope.turnId??'',scope.grantGeneration,vault,snapshotId,epoch])
const safeLabel=x=>typeof x==='string'&&x.trim()?x.slice(0,160):undefined
const displayFields=e=>Object.fromEntries(['displayName','versionLabel'].flatMap(k=>safeLabel(e[k])?[[k,safeLabel(e[k])]]:[]))
/** Only host-verified events. The replay ring retains identity/mark/sequence, never text or tool payloads. */
export function createFocusState(){
  let marker='',sequence=0,generation=0,records=new Map(),journal=[],truncated=false
  const clear=()=>{records=new Map();journal=[];truncated=false;sequence++;generation++}
  return {
    reset(scope,vault,snapshotId,epoch){
      const next=keyOf(scope,vault,snapshotId,epoch)
      if(marker!==next){marker=next;clear()}
    },
    clear(){marker='';clear()},
    matches(scope,vault,snapshotId,epoch){return marker===keyOf(scope,vault,snapshotId,epoch)},
    get generation(){return generation}, get size(){return records.size},
    record(e){
      const {mark,callId,path,ref}=e
      if(!actions.includes(mark)||(mark!=='selected'&&!validId(callId))||
          (path!==undefined&&!notePath(path))||(!path&&(!ref||![ref.docId,ref.versionId,ref.anchorId??'file'].every(validId))))return false
      const key=focusKey(e),old=records.get(key)
      // Selection is a state, not a new action on every scope refresh. A repeated
      // genuine search can be observed after reading without downgrading that node.
      if(old?.calls.has(mark)&&old.calls.get(mark)===callId)return false
      if(!old&&records.size>=MAX_NODES){
        const [low]=[...records.entries()].sort((a,b)=>marks.get(a[1].value.mark)-marks.get(b[1].value.mark))
        if(marks.get(low[1].value.mark)>=marks.get(mark)){
          if(truncated)return false
          truncated=true;sequence++;return true
        }
        records.delete(low[0]);truncated=true
      }
      const calls=old?.calls??new Map();calls.set(mark,callId)
      const activity=actions.filter(k=>calls.has(k))
      const value={...old?.value,mark:activity.at(-1),activity,...(path?{path}:{}),
        ...(safeLabel(e.label)?{label:safeLabel(e.label)}:{}),...displayFields(e),
        ...(!path&&ref?{ref:{docId:ref.docId,versionId:ref.versionId,anchorId:ref.anchorId??'file'}}:{})}
      records.set(key,{calls,value})
      journal.push({sequence:++sequence,key,mark})
      if(journal.length>MAX_RECEIPTS){journal.shift();truncated=true}
      return true
    },
    limit(){if(truncated)return false;truncated=true;sequence++;return true},
    entries(){return [...records.values()].map(e=>e.value)},
    history(){return {events:journal.slice(),truncated}},
    get sequence(){return sequence}
  }
}
export function pathsFromToolResult(name,args,result){
  if(!result||result.isError===true||!result.structuredContent||result.structuredContent.error)return []
  if(name==='kc_read_note'){
    const n=result.structuredContent
    if(!notePath(n.path)||n.path!==args?.path||n.plane!=='local'||typeof n.content!=='string'||!n.content.trim())return []
    return [{path:n.path,label:typeof n.frontmatter?.title==='string'?n.frontmatter.title.slice(0,160):undefined}]
  }
  if(name!=='kc_query_vault')return []
  const rows=result?.structuredContent?.results
  if(!Array.isArray(rows))return []
  return rows.slice(0,25).filter(r=>notePath(r?.rel_path)).map(r=>({path:r.rel_path,label:typeof r.title==='string'?r.title.slice(0,160):undefined}))
}
/** Pure projection from already scoped inputs; an edge or a UI preview is not an Agent receipt. */
export function composeMiniGraph({records,replay,graph,scope,vaultId,snapshotId,selectionEpoch,noteRefs,sequence}){
  const lookup=new Map((noteRefs??[]).filter(n=>notePath(n.path)).map(n=>[n.path,n]))
  const nodes=[],edges=[],visible=new Map(),sourceNodes=[],receiptNodes=new Map()
  const activityFields=f=>{const displayMark=f?.mark??'related';return {
    // The legacy four-state renderer understood read results as retrieved. The
    // current renderer and independent counts use only the actual activity bits.
    mark:displayMark==='read'?'retrieved':displayMark,displayMark,
    activity:f?.activity??(actions.includes(displayMark)?[displayMark]:[])
  }}
  const addNote=(path,f)=>{
    if(nodes.length>=MAX_NODES||visible.has(path)||!lookup.has(path))return
    const id=h(JSON.stringify([vaultId,snapshotId,path])),data=lookup.get(path)
    nodes.push({id,label:String(data.title??'Wiki').slice(0,160),kind:'wiki',...activityFields(f),notePath:path})
    visible.set(path,id)
    if(f)receiptNodes.set(focusKey(f),id)
  }
  // Prioritize genuine activity before adjacent/related Wiki nodes.
  for(const f of [...records].sort((a,b)=>marks.get(b.mark)-marks.get(a.mark))){
    if(nodes.length>=MAX_NODES)break
    if(f.path){addNote(f.path,f);continue}
    if(!f.ref)continue
    const id=h(JSON.stringify([vaultId,f.ref.docId,f.ref.versionId,f.ref.anchorId??'file']))
    if(sourceNodes.some(n=>n.id===id))continue
    const node={id,label:String(f.label??'Original source').slice(0,160),kind:'document',...activityFields(f),...displayFields(f),ref:f.ref}
    nodes.push(node);sourceNodes.push(node);receiptNodes.set(focusKey(f),id)
  }
  for(const n of graph?.nodes??[]){if(nodes.length>=MAX_NODES)break;if(notePath(n.path))addNote(n.path)}
  const edgeKeys=new Set(),addEdge=(from,to,relation)=>{
    if(edges.length>=MAX_EDGES||!from||!to||typeof relation!=='string')return
    const key=JSON.stringify([from,to,relation]);if(edgeKeys.has(key))return
    edgeKeys.add(key);edges.push({from,to,relation:relation.slice(0,32)})
  }
  for(const source of sourceNodes)for(const [path,note] of lookup){
    if(edges.length>=MAX_EDGES)break
    if(visible.has(path)&&(note.refs??[]).some(r=>r.docId===source.ref.docId&&r.versionId===source.ref.versionId))addEdge(source.id,visible.get(path),'SOURCE_FOR')
  }
  for(const e of graph?.edges??[])if(visible.has(e.from)&&visible.has(e.to))addEdge(visible.get(e.from),visible.get(e.to),e.relation)
  const counts=Object.fromEntries(actions.map(k=>[k,nodes.filter(n=>n.activity.includes(k)).length]))
  const retained=replay?.events??[],events=retained.flatMap(e=>receiptNodes.has(e.key)?[{sequence:e.sequence,nodeId:receiptNodes.get(e.key),mark:e.mark}]:[])
  const limited=replay?.truncated===true||events.length<retained.length
  return {scope:{projectId:scope.project,sessionId:scope.session,taskId:scope.task,turnId:scope.turnId,grantGeneration:scope.grantGeneration,selectionEpoch,snapshotId},
    selectedVaultId:vaultId,snapshotId,sequence,nodes,edges,counts,replay:{events,truncated:limited},truncated:limited||graph?.truncated===true||nodes.length>=MAX_NODES||edges.length>=MAX_EDGES}
}
