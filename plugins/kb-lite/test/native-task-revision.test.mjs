import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,isAbsolute} from 'node:path'
import {createRegistry} from '../core/registry.mjs'

const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const native=!!python&&!!upstream&&isAbsolute(python)&&isAbsolute(upstream)
test('real local registry: a returned candidate cannot be published; exact evidence versions and published content survive request for revision',{skip:!native&&'requires qualified local KC runtime'},async t=>{
 const home=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-lite-synthetic-revision-')))
 t.after(()=>fs.rm(home,{recursive:true,force:true}))
 const dataRoot=join(home,'data');await fs.mkdir(dataRoot)
 const file=join(home,'fixture.md');await fs.writeFile(file,'# Synthetic handoff\n\nThe synthetic threshold is 12.\n')
 const guard=()=>true,owner={principal:'synthetic-owner',project:'synthetic-project'}
 const registry=await createRegistry({dataRoot,python,upstream})
 const vault=await registry.createVault({...owner,label:'Synthetic revision',template:'general-v1',guard})
 const original=await vault.importFile({authorizedPath:file,fileName:'fixture.md',guard})
 const {docId,versionId}=original,source={docId,versionId},initial=await vault.publishedView()
 const base={guard,ownerTask:'task-local',docVersions:[source],baseSnapshotId:initial.snapshotId}
 await assert.rejects(vault.prepareDraft({...base,baseSnapshotId:'replaced-snapshot'}),{code:'STATE_CHANGED'})
 const first=await vault.prepareDraft(base);assert.ok(first.draftId)
 const versionRow=(await vault.listDocuments())[0].versions[0]
 const anchors=versionRow.anchors
 const anchorId=anchors.find(x=>x.anchorId!=='file')?.anchorId
 assert.ok(anchorId,'must preserve exact line anchor from the original Markdown file')
 const body=extra=>['---','title: "Synthetic measurement"','type: concept','description: "Synthetic measurement"','status: stable','generated:','  by: "synthetic-test-agent"','  at: "2026-12-26T05:00:00Z"','sources:','  - id: evidence-1','    resource: "/raw/'+docId+'/'+versionId+'.md"','x-pair-evidence:','  - docId: '+JSON.stringify(docId),'    versionId: '+JSON.stringify(versionId),'    anchorId: '+JSON.stringify(anchorId),'---','','# Synthetic measurement','','The threshold is 12. '+extra,''].join('\n')
 const submit=(id,extra)=>vault.submitDraft({draftId:id,pages:[{path:'wiki/concepts/measurement.md',markdown:body(extra)}],guard})
 await submit(first.draftId,'Provisional description.')
 const firstView=await vault.previewDraft({draftId:first.draftId,guard});assert.equal(firstView.canApprove,true,JSON.stringify(firstView.findings))
 await submit(first.draftId,'Agent submitted a new revision after the user opened the old view.')
 await assert.rejects(vault.rejectDraft({draftId:first.draftId,expectedReviewDigest:firstView.reviewDigest,guard}),{code:'APPROVAL_STALE'})
 const updated=await vault.previewDraft({draftId:first.draftId,guard});assert.ok(updated.canApprove);assert.notEqual(updated.reviewDigest,firstView.reviewDigest)
 const returned=await vault.rejectDraft({draftId:first.draftId,expectedReviewDigest:updated.reviewDigest,guard})
 assert.equal(returned.draftCommitted,true);assert.equal(returned.rejected,true)
 await assert.rejects(vault.approveDraft({draftId:first.draftId,reviewDigest:updated.reviewDigest,reviewer:owner.principal,guard}))
 const next=await vault.prepareDraft(base);assert.notEqual(next.draftId,first.draftId)
 const active=(await vault.getState()).pendingDrafts
 assert.deepEqual(active.map(c=>c.draftId),[next.draftId])
 assert.deepEqual(active[0].selectedEvidence.map(({docId,versionId})=>({docId,versionId})),[source])
 assert.equal((await vault.publishedView()).snapshotId,initial.snapshotId)
 assert.match((await vault.resolveEvidence({...source,anchorId})).snippet,/Synthetic|threshold/)
})
