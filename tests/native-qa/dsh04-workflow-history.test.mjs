/** Read-only renderer projection qualification against actual RC1 retired-event
 * evidence. This is not an execution or rendered browser test.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {workflowHistoryDefinition as history,workflowPhaseKey} from '../../plugins/workflow-history/src/client/workflow-definition.ts'
import {zh,en,ja,es,fr,de,ru,pt} from '../../plugins/workflow-history/src/client/locales.ts'
const snapshot=(await readFile(new URL('../../vendor/dsh/snapshots/session/workflow-run/session.v4.jsonl',import.meta.url),'utf8')).trim().split('\n').map(JSON.parse).filter(x=>x.type.startsWith('tool-workflow/'))
assert.equal(snapshot.length,4)
function project(records,reason){
  const location={kind:'turn',turn:{...(reason?{end:{data:{reason:{kind:reason}}}}:{})}}
  const matches=records.map((event,i)=>{
    const m=history.match(event);assert(m,'historical event must match')
    return {event:{...event,seq:i+1},location,...m}
  })
  const first=matches[0]
  assert.equal(first.role,'start')
  let context={id:first.id,key:'workflow-history:'+first.id,start:first,state:undefined}
  context.state=history.start(context,first)
  for(const m of matches.slice(1))context.state=history.update(context,m)
  return history.buildViewNode(context)
}
test('actual RC1 historical snapshot retains recorded parent/member outcome and phase',()=>{
  const node=project(snapshot)
  assert.equal(node.kind,'workflow-history')
  assert.equal(node.data.name,snapshot[0].data.name)
  assert.equal(node.data.status,'completed')
  assert.equal(node.data.phases[0].phase,'Run')
  assert.equal(node.data.phases[0].members[0].childId,snapshot[1].data.childId)
  assert.equal(node.data.phases[0].members[0].status,'completed')
})
test('missing terminal records are unrecorded, never represented as a running retired workflow',()=>{
  const pending=project(snapshot.slice(0,2),'completed')
  assert.equal(pending.data.status,'unrecorded')
  assert.equal(pending.data.phases[0].members[0].status,'unrecorded')
  const interrupted=project(snapshot.slice(0,2),'interrupted')
  assert.equal(interrupted.data.status,'interrupted')
  assert.equal(interrupted.data.phases[0].members[0].status,'interrupted')
  const recordedChild=project(snapshot.slice(0,3))
  assert.equal(recordedChild.data.status,'unrecorded')
  assert.equal(recordedChild.data.phases[0].members[0].status,'completed')
})
test('real records distinguish missing and empty phase, recorded failures and cancellation',()=>{
  const run=snapshot[0].data.runId
  const node=project([snapshot[0],
    {type:'tool-workflow/agent-start',data:{runId:run,seq:4,label:'absent phase',childId:'child4'}},
    {type:'tool-workflow/agent-start',data:{runId:run,seq:5,label:'empty phase',phase:'',childId:'child5'}},
    {type:'tool-workflow/agent-end',data:{runId:run,seq:4,outcome:'failed'}},
    {type:'tool-workflow/agent-end',data:{runId:run,seq:5,outcome:'cancelled'}},
    {type:'tool-workflow/run-end',data:{runId:run,stopReason:'cancelled'}}])
  assert.equal(node.data.status,'cancelled')
  assert.deepEqual(node.data.phases.map(p=>[p.phase,p.members[0].status]),[[null,'failed'],['','cancelled']])
  assert.notEqual(workflowPhaseKey(null),workflowPhaseKey(''))
  assert.equal(history.match({type:'tool/call',data:{name:'workflow'}}),null)
})
test('all eight dictionaries identify history and missing evidence; browser contains no live workflow action',async()=>{
  for(const dict of [zh,en,ja,es,fr,de,ru,pt]){
    assert.deepEqual(Object.keys(dict).sort(),Object.keys(zh).sort())
    assert.ok(dict['run.title'].includes('{name}'))
    assert.ok(dict['status.unrecorded'])
    assert.equal(dict['status.running'],undefined)
  }
  const entry=await readFile(new URL('../../plugins/workflow-history/src/client/index.ts',import.meta.url),'utf8')
  const panel=await readFile(new URL('../../plugins/workflow-history/src/client/WorkflowRunPanel.tsx',import.meta.url),'utf8')
  assert.match(entry,/export const inject = \['uiConversation', 'slots', 'locale'\]/)
  assert.doesNotMatch(entry+panel,/openSession|useSessionStatus|useSessions|tool-workflow\/types|workflow\/types/)
})
