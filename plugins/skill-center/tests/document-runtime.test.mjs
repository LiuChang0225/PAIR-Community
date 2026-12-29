import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { documentSkillDependency, documentRuntimeAvailable, resolveDocumentRuntime, withDocumentRuntime } from '../src/document-runtime.ts'

const catalog = JSON.parse(await readFile(new URL('../content/catalog.json', import.meta.url),'utf8'))
const documents = ['pdf-processing','docx-processing','pptx-processing','xlsx-processing']
const dependency = ['pypdf','python-docx','python-pptx','openpyxl']
const runtime = {python:'/synthetic-only/absolute/python',pythonPackages:'/synthetic-only/site-packages',pythonDistributions:{pypdf:'6.21.4','python-docx':'1.2.0','python-pptx':'1.0.2',openpyxl:'3.1.5'}}
test('only four genuine published document Skill entries qualify for shared native runtime; custom installed content is unchanged',async()=>{
 for(let i=0;i<documents.length;i++){
   const id=documents[i],item=catalog.items.find(x=>x.id===id)
   assert.equal(documentSkillDependency(item),dependency[i])
   assert.equal(documentSkillDependency({...item,local:true}),undefined)
   assert.equal(documentSkillDependency({...item,install:{kind:'file',path:'other/' + id}}),undefined)
   const raw=await readFile(new URL('../content/skills/'+id+'/SKILL.md',import.meta.url),'utf8')
   const skill={name:id,provider:'pair-content',source:'custom',description:item.description,invocation:{userInvocable:true,modelInvocable:true},content:raw,resourceBase:{kind:'directory',path:'/synthetic-only/'+id}}
   const actual=withDocumentRuntime(skill,item,runtime)
   assert.ok(actual.content.startsWith(raw));assert.ok(actual.content.includes('load_workspace_dependencies'))
   assert.ok(actual.content.includes('-E -s -B'));assert.ok(actual.content.includes('不要另找系统/全局 Python'))
   assert.ok(actual.content.includes('document_render'));assert.equal(actual.resourceBase,skill.resourceBase)
   assert.deepEqual({...actual,content:raw},skill)
   assert.equal(withDocumentRuntime(skill,{...item,local:true},runtime),skill)
   assert.equal(withDocumentRuntime(skill,item,undefined),undefined)
   assert.equal(withDocumentRuntime({...skill,name:'other'},item,runtime),undefined)
   assert.equal(documentRuntimeAvailable({...runtime,pythonDistributions:{}},dependency[i]),false)
 }
})
test('shared resolver service absence/invalid paths/unqualified failure returns unavailable with no ambient Python probe',async()=>{
 assert.equal(await resolveDocumentRuntime({get:()=>undefined}),undefined)
 assert.equal(await resolveDocumentRuntime({get:()=>({resolve:async()=>{throw Error('synthetic service unavailable')}})}),undefined)
 assert.equal(await resolveDocumentRuntime({get:()=>({resolve:async()=>({...runtime,python:'python3'})})}),undefined)
 assert.equal(await resolveDocumentRuntime({get:()=>({resolve:async()=>({...runtime,pythonPackages:'site-packages'})})}),undefined)
 assert.equal(await resolveDocumentRuntime({get:()=>({resolve:async()=>({...runtime,pythonDistributions:{}})})}),undefined)
 assert.deepEqual(await resolveDocumentRuntime({get:(name,strict)=>{assert.equal(name,'pairDocumentRuntime');assert.equal(strict,false);return {resolve:()=>runtime}}}),runtime)
 const abort=new AbortController();abort.abort()
 await assert.rejects(resolveDocumentRuntime({get:()=>{throw Error('must not inspect service after revoke')}},abort.signal),{name:'AbortError'})
})
