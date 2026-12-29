import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
const context={window:{__ModuleLoader__:{load(info){this.run=info.factory}}},document:{},Map,Set,URL,JSON,DOMException}
vm.runInNewContext(source.replace('  function ManagerScope(', '  window.taskUx={KbTaskActions,TaskChoices,RawRegistrationReceipt,exactBatchReceipt,exactVersionsIn,targetInScope,familyCacheMark,taskFingerprint,Review};\n  function ManagerScope('),context)
context.window.__ModuleLoader__.run(()=>({Fragment:'Fragment',createElement:(tag,props,...children)=>({tag,props,children}),useState:init=>[init,()=>{}]}))
const {KbTaskActions,TaskChoices,RawRegistrationReceipt,exactBatchReceipt,exactVersionsIn,targetInScope,taskFingerprint,familyCacheMark,Review}=context.window.taskUx
const sourceA={path:'raw/design.md',sha256:'a'.repeat(64)},sourceB={path:'raw/attachment',sha256:'b'.repeat(64)}
const ref={docId:'A',versionId:'V1'},data={selectedVaultId:'K',scope:{projectId:'P',sessionId:'B',grantGeneration:'1',selectionEpoch:2},vault:{label:'工程样例',snapshotId:'S',documents:[{docId:'A',activeVersionId:'V1',title:'fixture',versions:[{versionId:'V1',displayName:'依据.md',sha256:sourceA.sha256}]}]}}
const raw={vaultId:'K',snapshotId:'S',committed:true,rows:[{...sourceA,...ref,status:'registered',displayName:'依据.md'},{...sourceB,status:'excluded',reason:'NOT_ORIGINAL'}],docVersions:[ref]}
const guard={expectedVaultId:'K'},target={vaultId:'K',projectId:'P',sessionId:'B',snapshotId:'S',grantGeneration:'1',selectionEpoch:2,taskKind:'compile',docVersions:[ref]}
const text=x=>Array.isArray(x)?x.map(text).join(''):x&&typeof x==='object'?text(x.children):typeof x==='string'?x:''
const nodes=(t,p)=>Array.isArray(t)?t.flatMap(v=>nodes(v,p)):t&&typeof t==='object'?[...(p(t)?[t]:[]),...nodes(t.children,p)]:[]
const btn=(tree,name)=>nodes(tree,n=>n.tag?.name==='B'&&text(n)===name)[0]
test('registration ownership and exact receipt set: never infer refs by basename or accept unexpected sources',()=>{
 const ok=exactBatchReceipt(raw,[sourceA,sourceB],guard)
 assert.equal(ok.docVersions.length,1);assert.equal(ok.docVersions[0].docId,'A')
 for(const x of [{...raw,scopeCurrent:false},{...raw,vaultId:'K2'},{...raw,rows:raw.rows.slice(0,1)},{...raw,rows:[raw.rows[0],raw.rows[0]]},{...raw,rows:[{...raw.rows[0],sha256:sourceB.sha256},raw.rows[1]]},{...raw,docVersions:[{docId:'B',versionId:'V1'}]},{...raw,docVersions:[ref,ref]},{...raw,rows:[raw.rows[0],{...raw.rows[1],...ref}]}])assert.throws(()=>exactBatchReceipt(x,[sourceA,sourceB],guard))
 const outcome=RawRegistrationReceipt({receipt:ok,use:()=>{},blocked:false})
 assert.match(text(outcome),/尚未发送给 Agent/);assert.match(text(outcome),/附件或派生文件/);assert.equal(btn(outcome,'使用这 1 个版本').props.disabled,false)
})
test('a task cannot run with a different actor, vault, snapshot, document version, or new grant',()=>{
 assert.equal(targetInScope(target,data,'B'),true)
 for(const changed of [{sessionId:'A'},{snapshotId:'T'},{projectId:'X'},{grantGeneration:'2'},{selectionEpoch:3},{vaultId:'X'},{taskKind:'unexpected'},{docVersions:[{...ref,versionId:'V2'}]}])assert.equal(targetInScope({...target,...changed},data,'B'),false)
 assert.equal(exactVersionsIn({...data,vault:{...data.vault,documents:[{...data.vault.documents[0],archived:true}]}},[ref]),false)
 assert.notEqual(taskFingerprint(target),taskFingerprint({...target,taskKind:'query'}))
})
test('task choices and detail are intent UI, never a second conversation; read/check do not invoke write, distill requires selected excerpts',()=>{
 const chosen=[],choices=TaskChoices({choose:k=>chosen.push(k)});nodes(choices,n=>n.tag==='button').forEach(x=>x.props.onClick());assert.deepEqual(chosen,['compile','check','query','distill'])
 const calls=[],base={data,target,active:true,canCompile:true,canDistill:true,templateLabel:'产品知识',compile:()=>calls.push('compile'),stageRead:()=>calls.push('stage'),distill:()=>calls.push('pick')};
 for(const kind of ['compile','check','query','distill','free']){
  const el=KbTaskActions({...base,target:{...target,taskKind:kind}});assert.equal(nodes(el,n=>n.tag==='textarea'||n.tag==='input'||n.props?.contentEditable).length,0)
  if(kind==='query'||kind==='check'){assert.equal(btn(el,'生成待审草稿'),undefined);btn(el,kind==='query'?'将查询放入对话':'将核查任务放入对话').props.onClick()}
  if(kind==='compile'){assert.match(text(el),/依据.md/);btn(el,'生成待审草稿').props.onClick()}
  if(kind==='distill')btn(el,'选择本次会话片段').props.onClick()
  if(kind==='free')assert.equal(nodes(el,n=>n.tag?.name==='B').length,0)
 }
 assert.deepEqual(calls,['compile','stage','stage','pick'])
 assert.equal(btn(KbTaskActions({...base,data:{...data,vault:{...data.vault,kcBound:true}}}),'生成待审草稿'),undefined)
 assert.equal(btn(KbTaskActions({...base,existing:'draft-1'}),'生成待审草稿'),undefined)
 const missing={...data,vault:{...data.vault,documents:[{...data.vault.documents[0],versions:[{...data.vault.documents[0].versions[0],parseState:'unparsed',coverage:{kind:'unavailable'}}]}]}}
 const blocked=KbTaskActions({...base,data:missing});assert.equal(btn(blocked,'生成待审草稿').props.disabled,true);assert.match(text(blocked),/没有能读取这些原件/)
 assert.equal(btn(KbTaskActions({...base,data:{...missing,capabilities:{nativeSourceTools:true}}}),'生成待审草稿').props.disabled,false)

 assert.equal(familyCacheMark({parseState:'unparsed',coverage:{kind:'unavailable'}},true),'未预提取 · 可交给 Agent')
})
test('review shows every changed candidate page, both sides and exact source anchors',()=>{
 const anchor={...ref,anchorId:'anchor-1'},open=[]
 const tree=Review({docs:data.vault.documents,canApprove:true,canReject:true,locate:r=>open.push(r),onRevise(){},preview:{draftId:'D',canApprove:true,reviewDigest:'f'.repeat(64),changes:[{path:'wiki/a.md',before:'A1',after:'A2'},{path:'wiki/b.md',before:'B1',after:'B2'},{path:'index.md',before:'I1',after:'I2'}],notes:[{path:'wiki/a.md',evidence:[anchor]},{path:'wiki/b.md',evidence:[anchor]}]}})
 for(const content of ['A1','A2','B1','B2','I1','I2','wiki/a.md','wiki/b.md','index.md'])assert.ok(text(tree).includes(content))
 const links=nodes(tree,n=>n.tag?.name==='B'&&n.props?.title?.includes('anchor-1'))
 assert.equal(links.length,2);links.forEach(b=>b.props.onClick());assert.deepEqual(open.map(x=>x.anchorId),['anchor-1','anchor-1']);assert.ok(btn(tree,'要求 Agent 修改'))
})
