import {test} from 'node:test'
import assert from 'node:assert/strict'
import {windowsPhysicalPath,windowsMutationTarget,decodeWindowsFileState,encodeWindowsRenameInfo,openWindowsProfileAuthority,WindowsAuthorityError} from '@pair/session-authority/windows-native'
const code=code=>({name:'WindowsAuthorityError',code})
const epoch=116444736000000000n
const state=({directory=false,attrs=directory?0x10:0x20,links=1,tag=0,deleted=false,high=0xfeed1234abcdn}={})=>{
 const id=Buffer.alloc(24),basic=Buffer.alloc(40),standard=Buffer.alloc(24),attribute=Buffer.alloc(8)
 id.writeBigUInt64LE(0x123456789abcdn);id.writeBigUInt64LE(0x123456789abcdef0n,8);id.writeBigUInt64LE(high,16)
 basic.writeBigInt64LE(epoch+111n,16);basic.writeBigInt64LE(epoch+123n,24);basic.writeUInt32LE(attrs,32)
 standard.writeBigInt64LE(99n,8);standard.writeUInt32LE(links,16);standard[20]=deleted?1:0;standard[21]=directory?1:0
 attribute.writeUInt32LE(attrs);attribute.writeUInt32LE(tag,4)
 return [id,basic,standard,attribute]
}
test('portable lexical contract accepts only normalized physical-drive path shapes (not an NTFS proof)',()=>{
 assert.deepEqual(windowsPhysicalPath('C:\\Users\\工程师\\PAIR'),{value:'C:\\Users\\工程师\\PAIR',drive:'C:\\',components:['Users','工程师','PAIR']})
 for(const value of ['C:PAIR','C:/PAIR','\\\\server\\share\\PAIR','\\\\?\\C:\\PAIR','\\\\.\\C:\\PAIR','C:\\a\\..\\PAIR',
  'C:\\a\\.\\PAIR','C:\\PAIR\\','C:\\PAIR\\a:b','C:\\PAIR\\COM1','C:\\PAIR\\CON.txt','C:\\PAIR\\CONOUT$',
  'C:\\PAIR\\LPT¹','C:\\PAIR\\name.','C:\\PAIR\\name ','C:\\PAIR\\?','C:\\PAIR\\a\\\\b','C:\\PAIR\\\0'])
  assert.throws(()=>windowsPhysicalPath(value),code('PAIR_WIN_PATH_UNQUALIFIED'),JSON.stringify(value))
})
test('portable native structure decoder includes both 64-bit halves of 128-bit NTFS file ID, precise metadata revision',()=>{
 const actual=decodeWindowsFileState(...state())
 assert(actual.isFile());assert(!actual.isDirectory());assert.equal(actual.ino,(0xfeed1234abcdn<<64n)|0x123456789abcdef0n)
 assert.equal(actual.identity,actual.dev.toString()+':'+actual.ino.toString())
 assert.equal(actual.mtimeNs,11100n);assert.equal(actual.ctimeNs,12300n);assert.equal(actual.size,99n)
 const other=decodeWindowsFileState(...state({high:0xfeed1234abcen}));assert.notEqual(actual.identity,other.identity)
 assert(decodeWindowsFileState(...state({directory:true,links:3})).isDirectory())
})
test('portable decoder refuses links, reparse/placeholder/cloud/device, delete-pending and inconsistent native attributes',()=>{
 for(const attrs of [0x400,0x1000,0x40000,0x400000,0x10000,0x40])
  assert.throws(()=>decodeWindowsFileState(...state({attrs})),code('PAIR_WIN_PATH_UNQUALIFIED'))
 assert.throws(()=>decodeWindowsFileState(...state({tag:0xa0000003})),code('PAIR_WIN_PATH_UNQUALIFIED'))
 assert.throws(()=>decodeWindowsFileState(...state({links:2})),code('PAIR_WIN_FILE_ID_UNQUALIFIED'))
 assert.throws(()=>decodeWindowsFileState(...state({deleted:true})),code('PAIR_WIN_PATH_UNQUALIFIED'))
 const x=state();x[1].writeUInt32LE(0x10,32);assert.throws(()=>decodeWindowsFileState(...x),code('PAIR_WIN_PATH_UNQUALIFIED'))
 const y=state();y[0].fill(0);assert.throws(()=>decodeWindowsFileState(...y),code('PAIR_WIN_FILE_ID_UNQUALIFIED'))
 const z=state();z[2][21]=2;assert.throws(()=>decodeWindowsFileState(...z),code('PAIR_WIN_PATH_UNQUALIFIED'))
 assert.throws(()=>decodeWindowsFileState(Buffer.alloc(8),...state().slice(1)),code('PAIR_WIN_FILE_ID_UNQUALIFIED'))
})
test('non-Windows/x64 cannot load native authority or mint a handle', {skip:process.platform==='win32'&&process.arch==='x64'},async()=>{
 await assert.rejects(openWindowsProfileAuthority('C:\\PAIR\\synthetic'),code('PAIR_WIN_PLATFORM_UNQUALIFIED'))
})

test('portable mutation boundary refuses legacy files/markers direct writes, only stages and publishes new V5 namespaces',()=>{
 const root='C:\\PAIR\\profile'
 const bad=['sessions\\old.v4.jsonl.zstd','storages\\workspace.json','SESSIONS\\old','docs\\secret']
 for(const name of bad)assert.throws(()=>windowsMutationTarget(root,root+'\\'+name,'write'))
 assert.throws(()=>windowsMutationTarget(root,root+'\\.pair-session-metadata-v5.active.json','write'),code('PAIR_WIN_MUTATION_UNQUALIFIED'))
 const marker='.pair-session-metadata-v5.intent.json'
 assert.equal(windowsMutationTarget(root,root+'\\'+marker,'publish').value,root+'\\'+marker)
 const stage='.pair-metadata-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.tmp'
 assert.equal(windowsMutationTarget(root,root+'\\'+stage,'stage').value,root+'\\'+stage)
 assert.throws(()=>windowsMutationTarget(root,root+'\\sessions-v5\\p\\session\\log.v5.jsonl','stage'),code('PAIR_WIN_MUTATION_UNQUALIFIED'))
 assert.equal(windowsMutationTarget(root,root+'\\sessions-v5\\p\\session\\log.v5.jsonl','write').value,root+'\\sessions-v5\\p\\session\\log.v5.jsonl')
})

test('portable x64 native same-parent rename encodes NULL root, no replacement and exact single relative leaf',async()=>{
 // Native code evidence is typed, bounded and non-enumerable; the existing
 // error name/message/code contract remains unchanged.
 const reported=new WindowsAuthorityError('PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN',87)
 assert.equal(reported.win32Error,87);assert.equal(reported.message,reported.code)
 assert(!Object.keys(reported).includes('win32Error'))
 const nativeReported=new WindowsAuthorityError('PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN',undefined,0xc0000043)
 assert.equal(nativeReported.ntStatus,0xc0000043);assert.equal(nativeReported.win32Error,undefined)
 assert(!Object.keys(nativeReported).includes('ntStatus'))
 for(const raw of [undefined,null,-1,0x100000000,87.5,'87',{}]){
  assert.equal(new WindowsAuthorityError('PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN',raw).win32Error,undefined)
  assert.equal(new WindowsAuthorityError('PAIR_WIN_PUBLICATION_OUTCOME_UNKNOWN',undefined,raw).ntStatus,undefined)
 }

 // WinSDK x64 layout: header struct sizeof=24, FileName offset=20.
 // Buffer size includes the complete struct plus the UTF-16 byte count;
 // FileNameLength itself excludes the NUL. Keep all trailing bytes zero.
 for(const name of ['x','日志.jsonl','资料📄.jsonl','.pair-session-metadata-v5.intent.json']){
  const expected=Buffer.from(name,'utf16le'),buf=encodeWindowsRenameInfo(name)
  assert.equal(buf.length,24+expected.length,'complete x64 rename buffer capacity')
  assert.equal(buf.readUInt32LE(0),0);assert.equal(buf.readUInt32LE(4),0)
  assert.equal(buf.readBigUInt64LE(8),0n);assert.equal(buf.readUInt32LE(16),expected.length)
  assert.deepEqual(buf.subarray(20,20+expected.length),expected)
  assert.deepEqual(buf.subarray(20+expected.length),Buffer.alloc(4))
 }
 for(const name of ['..','a\\b','a/b','C:\\a','a:b','NUL',''])assert.throws(()=>encodeWindowsRenameInfo(name))
 for(const handle of [0,1,0n,-1n,0x123456789abcdefn])assert.throws(()=>encodeWindowsRenameInfo(handle,'a'))
 const {classifyWindowsRenameStatus}=await import('@pair/session-authority/windows-native')
 assert.deepEqual(classifyWindowsRenameStatus(0),{ntStatus:0,outcome:'success'})
 const collision=0xc0000035
 for(const raw of [collision,collision|0])assert.deepEqual(classifyWindowsRenameStatus(raw),{ntStatus:collision,outcome:'collision'})
 assert.deepEqual(classifyWindowsRenameStatus(0x103),{ntStatus:0x103,outcome:'pending'})
 for(const raw of [1,87,32,0xc0000043,0x80000005,0x40000001])
  assert.deepEqual(classifyWindowsRenameStatus(raw),{ntStatus:raw,outcome:'unknown'})
 for(const raw of [undefined,null,'0',NaN,0x100000000,-0x80000001,0.5,{}])
  assert.deepEqual(classifyWindowsRenameStatus(raw),{ntStatus:null,outcome:'unknown'})
})
