import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {lstat, mkdir, mkdtemp, realpath, rm, writeFile, readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname, join, parse, relative, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createOwner,parseReadObservationReceipt} from '../host/bridge.mjs'

const python=process.env.PAIR_KC_PYTHON
const modules=fileURLToPath(new URL('../runtime',import.meta.url))
const check=(script,args) => {
  assert.ok(python, 'Set PAIR_KC_PYTHON to the same approved interpreter shipped with PAIR.')
  const res=spawnSync(python,['-I','-B','-X','utf8','-c',
    'import sys\nsys.path.insert(0,sys.argv[1])\n'+script,modules,...args],
    {encoding:'utf8',timeout:30000,windowsHide:true})
  assert.equal(res.status,0,res.stderr||res.error?.message)
  return JSON.parse(res.stdout)
}

test('normal Win32 directory records preserve UTF-16 names and the entire 128-bit file ID',()=>{
 const records=check(`
import json, struct
from win_selected_notes import directory_records
record=bytearray(128)
name="笔记-é.md".encode("utf-16le")
struct.pack_into("<II",record,56,0x20,len(name))
record[72:88]=bytes.fromhex("000102030405060708090a0b0c0d0e0f")
record[88:88+len(name)]=name
print(json.dumps(list(directory_records(record)),ensure_ascii=False))
`,[])
 assert.deepEqual(records,[['笔记-é.md',32,'000102030405060708090a0b0c0d0e0f']])
})

test('selected notes retain separate Wiki, root-index and expressly selected raw scopes',()=>{
 const scopes=check(`
import json
from win_selected_notes import Entry,Selected
class OrdinaryFixture:
    def names(self,parent):
        return {3:[("产品",16,"1"),("wiki-draft.md",32,"2")],4:[("A.md",32,"3"),("B.md",32,"4")],2:[("index.md",32,"5"),("README.md",32,"6")]}[parent]
tree=Selected(OrdinaryFixture(),2,3,{"wiki/产品/Note.md"},frozenset({"raw/A.md"}))
wiki=[x[0] for x in tree.entries(tree.wiki)];raw=[x[0] for x in tree.entries(Entry(4,"raw"))]
root=[x[0] for x in tree.entries(tree.base)]
whole=Selected(OrdinaryFixture(),2,3,None,frozenset())
print(json.dumps({"wiki":wiki,"raw":raw,"root":root,"whole":[x[0] for x in whole.entries(whole.base)]},ensure_ascii=False))
`,[])
 assert.deepEqual(scopes,{wiki:['产品'],raw:['A.md'],root:[],whole:['index.md','README.md']})
})

test('native current-user NTFS: retain full physical IDs and read actual selected Unicode Wiki/raw Markdown through directory handles', {skip:process.platform!=='win32'?'requires actual Windows NTFS and shipped Python':false},async t=>{
 const scratch=await realpath(await mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT||tmpdir(),'pair-selected-')))
 t.after(()=>rm(scratch,{recursive:true,force:true}))
 const root=join(scratch,'资料 空格')
 await mkdir(join(root,'wiki','工程'),{recursive:true});await mkdir(join(root,'raw'))
 await writeFile(join(root,'index.md'),'# Wiki\n');await writeFile(join(root,'wiki','工程','排放.md'),'证据 1.20 mm\n')
 await writeFile(join(root,'raw','原始.md'),'仅授权原文\n')
 const pairs=await Promise.all([['parent',dirname(root)],['base',root],['wiki',join(root,'wiki')]].map(async([key,path])=>{
  const st=await lstat(path,{bigint:true});return [key,{dev:String(st.dev),ino:String(st.ino),birth:String(st.birthtimeNs)}]
 }))
 const result=check(`
import json, pathlib, ctypes as c
from win_selected_notes import capture, selected
k=c.WinDLL("kernel32.dll",use_last_error=True,winmode=0x800);a=c.WinDLL("advapi32.dll",use_last_error=True,winmode=0x800)
k.GetCurrentProcess.restype=c.c_void_p;k.CloseHandle.argtypes=[c.c_void_p]
a.OpenProcessToken.argtypes=[c.c_void_p,c.c_uint32,c.POINTER(c.c_void_p)]
a.GetTokenInformation.argtypes=[c.c_void_p,c.c_int,c.c_void_p,c.c_uint32,c.POINTER(c.c_uint32)]
token=c.c_void_p()
if not a.OpenProcessToken(k.GetCurrentProcess(),8,c.byref(token)): raise RuntimeError("TOKEN_OBSERVATION_FAILED")
try:
    elevated=c.c_uint32();size=c.c_uint32()
    if not a.GetTokenInformation(token,20,c.byref(elevated),4,c.byref(size)) or size.value!=4: raise RuntimeError("TOKEN_OBSERVATION_FAILED")
finally:
    k.CloseHandle(token)

root=pathlib.Path(sys.argv[2]); node=json.loads(sys.argv[3])
pins=capture(root,node)
with selected(root,node,pins,{"wiki/工程/排放.md"},{"raw/原始.md"}) as tree:
    with tree.folder(tree.wiki,"工程") as folder:
        entry=next(r for r in tree.entries(folder) if r[0]=="排放.md")
        page=tree.note(folder,entry[0],entry[2],1024).decode("utf-8")
    with tree.folder(tree.base,"raw") as raw:
        entry=next(r for r in tree.entries(raw) if r[0]=="原始.md")
        evidence=tree.note(raw,entry[0],entry[2],1024).decode("utf-8")
print(json.dumps({"page":page,"evidence":evidence,"same":pins==capture(root,node),"pins":pins,"elevated":bool(elevated.value)},ensure_ascii=False))
`,[root,JSON.stringify(Object.fromEntries(pairs))])
 assert.equal(result.page,'证据 1.20 mm\n');assert.equal(result.evidence,'仅授权原文\n');assert.equal(result.same,true)
 assert.equal(typeof result.elevated,'boolean');t.diagnostic('Actual Windows process token elevated='+result.elevated+'; no claim about company workstation / other users.')
 for(const key of ['parent','base','wiki']){
  assert.match(result.pins[key].volume,/^[0-9a-f]{16}$/);assert.match(result.pins[key].id,/^[0-9a-f]{32}$/)
 }
})

test('ordinary PAIR-selected reader: original KC reads a Unicode Wiki note, an expressly selected raw source and a filtered index; no publication or persisted worker',async t=>{
 const scratch=await realpath(await mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT||tmpdir(),'pair-reader-')))
 t.after(()=>rm(scratch,{recursive:true,force:true}))
 const root=join(scratch,'资料 空格'),jobs=join(scratch,'jobs')
 await mkdir(join(root,'wiki','工程'),{recursive:true});await mkdir(join(root,'raw'));await mkdir(jobs)
 await writeFile(join(root,'index.md'),'# Unfiltered Engineering Index\n\n- internal-roster-label\n')
 await writeFile(join(root,'wiki','工程','排放.md'),'---\ntitle: 排放\ntype: concept\n---\n# 排放\n\n证据 1.20 mm\n')
 await writeFile(join(root,'raw','原始.md'),'# 原始\n\n仅授权原文\n')
 const id='fixture-library',scope={principal:'current-owner',project:'fixture',session:'desktop'},peer={}
 const owner=createOwner({python,upstream:process.env.PAIR_KC_UPSTREAM,tempRoot:jobs,
   catalog:[{id,label:'Synthetic OKF',root,principals:[scope.principal],projects:[scope.project],
     allowedNotes:['wiki/工程/排放.md'],allowRaw:true,allowedRawNotes:['raw/原始.md']}],
   resolveScope:p=>p===peer?scope:null})
 t.after(()=>owner.close())
 await owner.select(peer,id)
 const read=async path=>(await owner.request(peer,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'kc_read_note',arguments:{path}}})).result.structuredContent
 assert.match(JSON.stringify(await read('wiki/工程/排放.md')),/证据 1\.20 mm/)
 assert.match(JSON.stringify(await read('raw/原始.md')),/仅授权原文/)
 const index=JSON.stringify(await read('index.md'))
 assert.match(index,/Authorized project Wiki/);assert.doesNotMatch(index,/internal-roster-label/)
 await owner.close();assert.deepEqual(await readdir(jobs),[]);assert.equal(owner.diagnostics().children,0)
})

test('the shared projection keeps aggregate bytes, page count, enumerated-entry and recursion budgets',async t=>{
 const scratch=await realpath(await mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT||tmpdir(),'pair-read-budgets-')))
 t.after(()=>rm(scratch,{recursive:true,force:true}))
 const results=check(`
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch
import json
import read_adapter as a
class SmallTree:
    base="base"; wiki="wiki"
    def root_entries(self): return {"index.md":None}
    def walk_entries(self,parent):
        if mode=="bytes": return 17,[(str(i)+".md",False,None) for i in range(17)]
        if mode=="pages": return 385,[(str(i)+".md",False,None) for i in range(385)]
        if mode=="entries": return 4096,[]
        return 1,[("child",True,None)]
    def note(self,parent,name,ident,limit): return b"x"*(limit if mode=="bytes" else 1)
    @contextmanager
    def folder(self,parent,name,ident=None): yield "child"
@contextmanager
def selected(*_): yield SmallTree()
answers={}
with patch.object(a,"selected_reader",selected):
    for mode in ("bytes","pages","entries","depth"):
        try: a.project(Path(sys.argv[2]),Path(sys.argv[2])/mode,{})
        except a.Refused as e: answers[mode]=str(e)
print(json.dumps(answers))
`,[scratch])
 assert.deepEqual(results,{bytes:'PREVIEW_LIMIT',pages:'PREVIEW_LIMIT',entries:'PREVIEW_LIMIT',depth:'PREVIEW_LIMIT'})
})

test('the selected-root observer accepts normal exit 0, not valid-looking bytes on an unsuccessful process',()=>{
 const physical={volume:'0000000000000123',id:'00000000000000000000000000000456'}
 const ids={parent:physical,base:physical,wiki:physical},yes=JSON.stringify({ok:true,windows:ids})
 const child=(status,body)=>spawnSync(process.execPath,['-e','process.stdout.write(process.argv[1]);process.exitCode=Number(process.argv[2])',body,String(status)],{encoding:'utf8'})
 const ok=child(0,yes),failed=child(1,yes),declined=child(1,JSON.stringify({ok:false,error:'VAULT_CHANGED'}))
 assert.deepEqual(parseReadObservationReceipt(ok.status,ok.signal,ok.stdout),ids)
 assert.throws(()=>parseReadObservationReceipt(failed.status,failed.signal,failed.stdout),{code:'INVALID_VAULT'})
 assert.throws(()=>parseReadObservationReceipt(null,'SIGTERM',yes),{code:'INVALID_VAULT'})
 assert.throws(()=>parseReadObservationReceipt(declined.status,declined.signal,declined.stdout),{code:'VAULT_CHANGED'})
})


test('an explicitly selected D:/知识库 is an ordinary child, not a grant of D:/ or the user profile',()=>{
 const result=check(`
import json
from pathlib import PureWindowsPath as P
from win_selected_notes import selected_components, ReadBlocked
home=P("D:/Users/owner")
def shape(path):
    try:
        drive, parents, name=selected_components(P(path),home)
        return [drive, list(parents), name]
    except ReadBlocked as e:
        return str(e)
print(json.dumps([shape(p) for p in ["D:/知识库","D:/项目/知识库","D:/",str(home),"D:relative"]],ensure_ascii=False))
`,[])
 assert.deepEqual(result,[['D:\\',[],'知识库'],['D:\\',['项目'],'知识库'],'NOT_AN_EXPLICIT_OKF_VAULT','NOT_AN_EXPLICIT_OKF_VAULT','NOT_AN_EXPLICIT_OKF_VAULT'])
})

test('native NTFS, read-only: verify the volume root as parent of the existing synthetic scratch ancestor; the volume itself is not a selectable library',{skip:process.platform!=='win32'?'requires the same native Windows receipt':false},async()=>{
 // Open attributes only on our existing workspace ancestor. Do not create or list anything at drive root.
 const scratch=await realpath(process.env.PAIR_KC_PARITY_TEST_ROOT||tmpdir()),volume=parse(scratch).root
 const first=relative(volume,scratch).split(sep)[0];assert.ok(first)
 const selected=join(volume,first),pins={}
 for(const [name,path] of [['parent',volume],['base',selected]]){
  const s=await lstat(path,{bigint:true});pins[name]={dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs)}
 }
 const result=check(`
import json
from pathlib import Path
from win_selected_notes import capture_destination, capture, ReadBlocked
selected,root,pins=Path(sys.argv[2]),Path(sys.argv[3]),json.loads(sys.argv[4])
one=capture_destination(selected,pins);two=capture_destination(selected,pins)
try:
    capture(root,{})
except ReadBlocked as e:
    refused=str(e)
else:
    raise RuntimeError("The volume is not a selected vault")
print(json.dumps({"same":one==two,"ids":one,"root":refused}))
`,[selected,volume,JSON.stringify(pins)])
 assert.equal(result.same,true);assert.equal(result.root,'NOT_AN_EXPLICIT_OKF_VAULT')
 assert.notEqual(result.ids.parent.id,result.ids.base.id)
 for(const k of ['base','parent']){assert.match(result.ids[k].volume,/^[0-9a-f]{16}$/);assert.match(result.ids[k].id,/^[0-9a-f]{32}$/)}
})
