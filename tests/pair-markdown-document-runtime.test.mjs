import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {verifyDocumentBundle} from '../apps/pair-web/markdown-document-runtime.mjs'

const files=['index.ts','markdown/MarkdownText.tsx','markdown/render.tsx'].map(p=>'packages/client/ui-primitives/src/client/'+p)
const sha=t=>createHash('sha256').update(t).digest('hex')
const lock=Object.fromEntries(files.map((p,i)=>[p,[sha('before:'+i),sha('candidate:'+i)]]))
const map=()=>({version:3,sources:files.map(f=>'../../../'+f),sourcesContent:files.map((_,i)=>'candidate:'+i)})
const sealed=JSON.stringify({...map(),sourcesContent:files.map((_,i)=>'before:'+i)})
const bundle='exports.MarkdownDocumentV1 = MarkdownText;'
test('accept exactly one candidate native source-map member for each of the three locked sources',()=>{
  assert.doesNotThrow(()=>verifyDocumentBundle(bundle,JSON.stringify(map()),lock,sealed))
  for(const makeBad of [m=>{m.sourcesContent[1]='donor'},m=>{m.sources=m.sources.map(x=>x.replace('packages/client','wrong/client'))},m=>{m.sources.push(m.sources[0]);m.sourcesContent.push(m.sourcesContent[0])}]){
    const m=map();makeBad(m);assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(m),lock,sealed),/source/)
  }
  const oldMap=JSON.parse(sealed),candidate=map()
  for(const m of [oldMap,candidate]){m.sources.push('../../../other.ts');m.sourcesContent.push('unchanged')}
  assert.doesNotThrow(()=>verifyDocumentBundle(bundle,JSON.stringify(candidate),lock,JSON.stringify(oldMap)))
  candidate.sourcesContent[3]='foreign'
  assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(candidate),lock,JSON.stringify(oldMap)),/Unreviewed change/)
})
test('reject the old host bundle, mismatched locks and unreviewed source-roster expansion',()=>{
  assert.throws(()=>verifyDocumentBundle('exports.MarkdownText=MarkdownText',JSON.stringify(map()),lock,sealed),/export/)
  assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(map()),{...lock,[files[0]]:[lock[files[0]][0],lock[files[0]][0]]},sealed),/lock/)
  assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(map()),{...lock,'else.ts':[sha('a'),sha('b')]},sealed),/roster/)
})
