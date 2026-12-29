import test from 'node:test'
import assert from 'node:assert/strict'
import {sha256} from '../core/common.mjs'
import {canonicalChanges,reviewedWritebackChanges,canonicalDigest} from '../core/kc-parity-vault.mjs'
import {planWindowsRetainedWriteback,validateWindowsRetainedWriteback,observeWindowsRetainedWriteback} from '../core/windows-writeback-plan.mjs'

const file=(path,text)=>({path,sha:sha256(Buffer.from(text)),size:Buffer.byteLength(text),bytes:Buffer.from(text)})
const before={files:[file('wiki/concepts/a.md','previous'),file('wiki/concepts/old/b.md','retired'),file('wiki/concepts/untouched.md','keep')],
  directories:['wiki','wiki/concepts','wiki/concepts/old']}
const after={files:[file('wiki/concepts/a.md','revised'),file('wiki/concepts/new.md','new'),file('wiki/concepts/untouched.md','keep')],
  directories:['wiki','wiki/concepts']}
const changes=reviewedWritebackChanges(canonicalChanges(before,after),{kind:'skill-draft'}).map((c,i)=>({...c,temporary:c.directory?null:'.pair-kc-writeback-tmp_'+String(i).padStart(32,'0')}))
function relocated(tree,path,target){const entry=tree.files.find(f=>f.path===path);assert.ok(entry);return {...entry,path:target}}

test('exact original reviewed delta predeclares one same-root pending retention area before publication',()=>{
  const plan=planWindowsRetainedWriteback(changes,before,after)
  assert.deepEqual(validateWindowsRetainedWriteback(plan,changes,before,after),plan)
  assert.deepEqual(observeWindowsRetainedWriteback(before,before,after,changes,plan).live,before)
  const mod=plan.entries.find(c=>c.path==='wiki/concepts/a.md')
  const del=plan.entries.find(c=>c.path==='wiki/concepts/old/b.md')
  const directory=plan.entries.find(c=>c.path==='wiki/concepts/old/')
  assert.ok(mod.retainedBefore.startsWith(plan.retainedRoot+'/'))
  assert.ok(del.retainedBefore.startsWith(plan.retainedRoot+'/'))
  assert.ok(directory.retainedBefore.startsWith(plan.retainedRoot+'/'))
  assert.notEqual(del.retainedBefore.split('/').slice(0,-1).join('/'),'wiki/concepts/old')
  assert.throws(()=>validateWindowsRetainedWriteback({...plan,retainedRoot:'other'},changes,before,after),{code:'KC_WRITEBACK_JOURNAL_INVALID'})
})
test('normal all-applied state retains reviewed original files and original empty directory; resulting CURRENT input is only the actual candidate',()=>{
  const plan=planWindowsRetainedWriteback(changes,before,after)
  const mod=plan.entries.find(c=>c.path==='wiki/concepts/a.md'),del=plan.entries.find(c=>c.path==='wiki/concepts/old/b.md')
  const directory=plan.entries.find(c=>c.path==='wiki/concepts/old/')
  const actual={files:[...after.files,relocated(before,mod.path,mod.retainedBefore),relocated(before,del.path,del.retainedBefore)],
    directories:[...after.directories,plan.retainedRoot,directory.retainedBefore]}
  const observed=observeWindowsRetainedWriteback(actual,before,after,changes,plan)
  assert.deepEqual(observed.pendingGaps,[])
  assert.equal(canonicalDigest(observed.live),canonicalDigest(after))
  assert.equal(observed.observed.length,4)
  // Unknown content is not excluded, even inside this exact pending area.
  assert.throws(()=>observeWindowsRetainedWriteback({...actual,files:[...actual.files,file(plan.retainedRoot+'/unexpected.md','unrelated')]},before,after,changes,plan),{code:'KC_BOUND_EXTERNAL_CHANGED'})
  assert.throws(()=>observeWindowsRetainedWriteback({...actual,files:actual.files.filter(x=>x.path!==del.retainedBefore)},before,after,changes,plan),{code:'KC_BOUND_EXTERNAL_CHANGED'})
  assert.throws(()=>observeWindowsRetainedWriteback({...actual,directories:actual.directories.filter(x=>x!==directory.retainedBefore)},before,after,changes,plan),{code:'KC_BOUND_EXTERNAL_CHANGED'})
})
test('known ordinary incomplete replacement can be inspected as pending, never reported as approved candidate or arbitrary removed content',()=>{
  const plan=planWindowsRetainedWriteback(changes,before,after)
  const mod=plan.entries.find(c=>c.path==='wiki/concepts/a.md')
  const actual={files:[...before.files.filter(f=>f.path!==mod.path),relocated(before,mod.path,mod.retainedBefore),relocated(after,mod.path,mod.stage)],
    directories:[...before.directories,plan.retainedRoot]}
  const observed=observeWindowsRetainedWriteback(actual,before,after,changes,plan)
  assert.deepEqual(observed.pendingGaps,[mod.path])
  assert.ok(!observed.live.files.some(f=>f.path===mod.path))
  assert.notEqual(canonicalDigest(observed.live),canonicalDigest(after))
  assert.throws(()=>observeWindowsRetainedWriteback({...actual,files:actual.files.map(f=>f.path===mod.stage?file(mod.stage,'unknown'):f)},before,after,changes,plan),{code:'KC_BOUND_EXTERNAL_CHANGED'})
})

test('added stages start under the actual destination parent, carrying a whole new subtree with exact descendants',()=>{
  const next={...after,files:[...after.files,file('wiki/concepts/new/first.md','first'),file('wiki/concepts/new/deep/second.md','second')],
    directories:[...after.directories,'wiki/concepts/new','wiki/concepts/new/deep']}
  const delta=reviewedWritebackChanges(canonicalChanges(before,next),{kind:'skill-draft'}).map((c,i)=>({...c,temporary:c.directory?null:'.pair-kc-writeback-tmp_'+String(i).padStart(32,'0')}))
  const plan=planWindowsRetainedWriteback(delta,before,next)
  const root=plan.entries.find(c=>c.path==='wiki/concepts/new/'),nested=plan.entries.find(c=>c.path==='wiki/concepts/new/deep/')
  const file1=plan.entries.find(c=>c.path==='wiki/concepts/new/first.md'),file2=plan.entries.find(c=>c.path==='wiki/concepts/new/deep/second.md')
  const mod=plan.entries.find(c=>c.path==='wiki/concepts/a.md'),added=plan.entries.find(c=>c.path==='wiki/concepts/new.md')
  assert.equal(root.stage.split('/').slice(0,-1).join('/'),'wiki/concepts')
  assert.equal(nested.stage,root.stage+'/deep')
  assert.equal(file1.stage,root.stage+'/first.md')
  assert.equal(file2.stage,root.stage+'/deep/second.md')
  for(const entry of [mod,added])assert.equal(entry.stage.split('/').slice(0,-1).join('/'),'wiki/concepts')
  const prepared={files:[...before.files,...plan.entries.filter(c=>!c.directory&&c.stage).map(c=>relocated(next,c.path,c.stage))],
    directories:[...before.directories,plan.retainedRoot,...plan.entries.filter(c=>c.directory&&c.stage).map(c=>c.stage)]}
  assert.equal(canonicalDigest(observeWindowsRetainedWriteback(prepared,before,next,delta,plan).live),canonicalDigest(before))
  assert.throws(()=>observeWindowsRetainedWriteback({...prepared,files:[...prepared.files,file(root.stage+'/unexpected.md','unrelated')]},before,next,delta,plan),{code:'KC_BOUND_EXTERNAL_CHANGED'})
})
