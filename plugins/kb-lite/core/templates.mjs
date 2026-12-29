import { fail, objectId, sha256, jsonBytes } from './common.mjs'
const validId=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(s)
const label=s=>typeof s==='string'&&s.trim().length>0&&s.length<=160&&!/[\x00-\x1f]/.test(s)
export const stockTemplates=[
 {templateId:'general-v1',version:1,label:'General Wiki',levels:[],fields:[],stock:true},
 {templateId:'product-v1',version:1,label:'Product Wiki',levels:[],fields:['product','variant','topic','conditions'].map(id=>({id,label:id,type:'text',required:true})),stock:true}
]
export function allTemplates(state){return [...stockTemplates,...(state.templates??[])].map(x=>structuredClone(x))}
export function resolveTemplate(state,templateId,version){
 if(!validId(templateId)||!Number.isSafeInteger(version)||version<1)fail('TEMPLATE_UNSUPPORTED')
 const t=allTemplates(state).find(x=>x.templateId===templateId&&x.version===version)
 if(!t)fail('TEMPLATE_UNSUPPORTED')
 return t
}
export function normalizeTemplate(state,schema,baseVersion=0){
 if(!schema||!validId(schema.templateId)||!label(schema.label)||stockTemplates.some(t=>t.templateId===schema.templateId))fail('TEMPLATE_INVALID')
 const prior=(state.templates??[]).filter(t=>t.templateId===schema.templateId).sort((a,b)=>b.version-a.version)[0]
 if(baseVersion!==(prior?.version??0))fail('TEMPLATE_VERSION_CHANGED')
 if(!Array.isArray(schema.levels)||schema.levels.length<1||schema.levels.length>8||!Array.isArray(schema.fields)||schema.fields.length>32)fail('TEMPLATE_INVALID')
 const seenLevels=new Set(),seenFields=new Set()
 const levels=schema.levels.map(x=>{
  if(!x||!validId(x.id)||!label(x.label)||seenLevels.has(x.id))fail('TEMPLATE_INVALID')
  seenLevels.add(x.id);return {id:x.id,label:x.label.trim()}
 })
 const fields=schema.fields.map(x=>{
  if(!x||!validId(x.id)||!label(x.label)||seenFields.has(x.id)||!['text','enum'].includes(x.type)||typeof x.required!=='boolean')fail('TEMPLATE_INVALID')
  seenFields.add(x.id);const f={id:x.id,label:x.label.trim(),type:x.type,required:x.required}
  if(x.type==='enum'){
   if(!Array.isArray(x.options)||x.options.length<1||x.options.length>40||x.options.some(y=>!label(y))||new Set(x.options).size!==x.options.length)fail('TEMPLATE_INVALID')
   f.options=x.options.map(x=>x.trim())
   if(new Set(f.options).size!==f.options.length)fail('TEMPLATE_INVALID')
  }
  return f
 })
 return {prior:prior?structuredClone(prior):null,schema:{templateId:schema.templateId,version:(prior?.version??0)+1,label:schema.label.trim(),levels,fields,stock:false}}
}
export const templatePointer=t=>({templateId:t.templateId,version:t.version})
export const templateEqual=(a,b)=>a?.templateId===b?.templateId&&a?.version===b?.version
