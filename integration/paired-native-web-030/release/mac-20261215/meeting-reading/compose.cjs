#!/usr/bin/env node
/** Generate two sealed Meeting assets without writing into the input product. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const A='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function decode(mapping){
 const state=[0,0,0,0,0]
 return mapping.split(';').map(line=>{
  state[0]=0
  return line ? line.split(',').map(token=>{
   let i=0,p=0,shift=0; const seg=[]
   for(const c of token){
    const x=A.indexOf(c);assert(x>=0&&shift<32)
    p+=(x&31)*2**shift
    if(x&32){shift+=5;continue}
    state[i]+=(p%2?-1:1)*Math.floor(p/2);seg.push(state[i++]);p=shift=0
   }
   assert(!shift&&[1,4,5].includes(i));return seg
  }):[]
 })
}
function encode(rows){
 const state=[0,0,0,0,0]
 return rows.map(row=>{
  state[0]=0
  return row.map(seg=>seg.map((x,i)=>{
   const n=x-state[i];state[i]=x;let v=Math.abs(n)*2+(n<0?1:0),s=''
   do{const k=v%32;v=Math.floor(v/32);s+=A[k+(v?32:0)]}while(v)
   return s
  }).join('')).join(',')
 }).join(';')
}
const dir=__dirname, lock=JSON.parse(fs.readFileSync(path.join(dir,'lock.json'),'utf8'))
const [arg0,arg1,arg2,arg3]=process.argv.slice(2)
assert(process.argv.length===6&&arg0==='--carrier'&&arg2==='--output'&&path.isAbsolute(arg1||'')&&path.isAbsolute(arg3||''),
 'usage: node compose.cjs --carrier /absolute/product --output /absolute/new-output')
const carrier=fs.realpathSync(arg1),out=path.resolve(arg3)
assert(fs.realpathSync(path.dirname(out))===path.dirname(out)&&!fs.existsSync(out)&&out!==carrier&&!out.startsWith(carrier+path.sep),'output must be new and outside carrier')
const rel='packages/pair-meeting-notes/lib/client.js',mrel=rel+'.map'
const sha=b=>createHash('sha256').update(b).digest('hex')
for(const [r,h] of Object.entries(lock.before)){
 const f=path.join(carrier,r);assert.equal(fs.realpathSync(f),f)
 assert.equal(sha(fs.readFileSync(f)),h,'unexpected native Meeting input: '+r)
}
for(const n of ['meeting-reading-source.patch','meeting-reading.css'])assert.equal(sha(fs.readFileSync(path.join(dir,n))),lock.inputs[n],n)
const original=fs.readFileSync(path.join(carrier,rel),'utf8'),oldMapBytes=fs.readFileSync(path.join(carrier,mrel))
const m0=JSON.parse(oldMapBytes)
assert.equal(sha(m0.sourcesContent[m0.sources.indexOf('../src/client/views.tsx')]),lock.inputs['views.tsx'],'native views.tsx source drift')
const edits=[]
const a=original.indexOf('function RecordDetail(props)'), b=original.indexOf('function MeetingWorkspace(props)')
assert(a>0&&b>a)
function replace(old,text,start=a,end=b){
 const pos=original.indexOf(old,start)
 assert(pos>=start&&pos+old.length<=end,old.slice(0,100))
 const alt=original.indexOf(old,pos+old.length)
 assert(alt<0||alt>=end,'duplicate: '+old.slice(0,70))
 assert(!old.includes('\n')&&!text.includes('\n'),'one-line source map adjustment only')
 edits.push({pos,len:old.length,text})
}
replace('const[tab,setTab]=(0,react.useState)(`transcript`);',
 'const[tabs]=(0,react.useState)(()=>record.phase!==`recording`&&record.phase!==`paused`&&record.notes.trim()?[`notes`,`transcript`]:[`transcript`,`notes`]);const[tab,setTab]=(0,react.useState)(tabs[0]);')
const review='(0,react_jsx_runtime.jsx)(MeetingActionReview,{record,busy:busy||editing!==null,t,seek,save:request=>commands.retainAction(record.id,request)})'
replace('return(0,react_jsx_runtime.jsxs)(`section`,{className:meeting_module_css_default.detail,children:',
 'const actionReview='+review+';return(0,react_jsx_runtime.jsxs)(`section`,{className:meeting_module_css_default.detail,"data-pair-meeting-ready":tabs[0]===`notes`?``:void 0,children:')
replace('className:meeting_module_css_default.detailHeading,children:',
 'className:meeting_module_css_default.detailHeading,"data-pair-meeting-heading":``,children:')
replace('className:meeting_module_css_default.playback,children:',
 'className:meeting_module_css_default.playback,"data-pair-meeting-playback":``,children:')
replace(','+review+',',',tabs[0]===`transcript`&&actionReview,')
replace('event.key===`Home`?`transcript`:event.key===`End`?`notes`:tab===`notes`?`transcript`:`notes`',
 'event.key===`Home`?tabs[0]:event.key===`End`?tabs[1]:tab===tabs[0]?tabs[1]:tabs[0]')
replace('children:[`transcript`,`notes`].map(key=>','children:tabs.map(key=>')
replace('className:meeting_module_css_default.document,role:',
 'className:meeting_module_css_default.document,"data-pair-meeting-doc":tab===`notes`&&record.notes.trim()?`minutes`:void 0,role:')
replace('className:meeting_module_css_default.bookmarks,children:',
 'className:meeting_module_css_default.bookmarks,"data-pair-meeting-marks":``,children:')
replace('),(0,react_jsx_runtime.jsxs)(`div`,{className:meeting_module_css_default.detailFooter,children:',
 '),tabs[0]===`notes`&&actionReview,(0,react_jsx_runtime.jsxs)(`div`,{className:meeting_module_css_default.detailFooter,children:')
const sheet=fs.readFileSync(path.join(dir,'meeting-reading.css'),'utf8')
assert(!/[`\\]|\$\{|<\/style|@import/i.test(sheet),'unsafe browser style literal')
const cssStart=original.indexOf('meeting.module.css":{text:context=>`')
assert(cssStart>b)
const cssEnd=original.indexOf('`}',cssStart+'meeting.module.css":{text:context=>`'.length)
assert(cssEnd>cssStart&&cssEnd<=original.length)
edits.push({pos:cssEnd,len:0,text:sheet.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*\n\s*/g,'')})
edits.sort((x,y)=>x.pos-y.pos)
for(let i=1;i<edits.length;i++)assert(edits[i-1].pos+edits[i-1].len<=edits[i].pos,'projection edits overlap')
const bundle=edits.slice().reverse().reduce((body,e)=>body.slice(0,e.pos)+e.text+body.slice(e.pos+e.len),original)
new Function(bundle)
const map=JSON.parse(oldMapBytes)
const rows=decode(map.mappings);
const lineEdits=new Map()
for(const e of edits){
 const prefix=original.slice(0,e.pos), line=prefix.split('\n').length-1, col=e.pos-(prefix.lastIndexOf('\n')+1)
 assert(rows[line], 'no source-map line for patch')
 const out=lineEdits.get(line) || []
 out.push({...e,col})
 lineEdits.set(line,out)
}
for(const [line,items] of lineEdits){
 const out=[]
 for(const seg of rows[line]){
  const col=seg[0]
  let delta=0, retired=false
  for(const e of items){
   if(col<e.col) break
   if(col<e.col+e.len){retired=true;break}
   delta+=e.text.length-e.len
  }
  if(!retired)out.push([col+delta,...seg.slice(1)])
 }
 let delta=0
 for(const e of items){
  if(e.text.length)out.push([e.col+delta])
  delta+=e.text.length-e.len
 }
 rows[line]=out.sort((a,b)=>a[0]-b[0])
}
map.mappings=encode(rows)
const mapped=JSON.stringify(map)+'\n'

assert.equal(sha(bundle),lock.after[rel],'client differs from acceptance')
assert.equal(sha(mapped),lock.after[mrel],'source map differs from acceptance')
fs.mkdirSync(out)
for(const [r,b] of [[rel,bundle],[mrel,mapped]]){
 const f=path.join(out,r);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b,{flag:'wx'})
}
console.log(JSON.stringify({inputs:lock.before,emitted:lock.after,carrierWritten:false},null,2))
