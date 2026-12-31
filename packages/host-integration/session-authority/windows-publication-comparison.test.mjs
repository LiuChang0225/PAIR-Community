import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {comparisonModes,comparisonMode} from './windows-publication-comparison.mjs'
test('diagnostic-only comparison enumerates six deliberate single-axis cases',()=>{
 assert.deepEqual(comparisonModes,['rooted-full','rooted-short','null-relative','null-absolute','nt-rooted','nt-null-relative'])
 const root=comparisonMode('rooted-full')
 assert.deepEqual(root,{rooted:true,native:false,short:false,absolute:false})
 assert.deepEqual(comparisonMode('rooted-short'),{...root,short:true})
 assert.deepEqual(comparisonMode('null-relative'),{...root,rooted:false})
 assert.deepEqual(comparisonMode('null-absolute'),{...root,rooted:false,absolute:true})
 assert.deepEqual(comparisonMode('nt-rooted'),{...root,native:true})
 assert.deepEqual(comparisonMode('nt-null-relative'),{...root,native:true,rooted:false})
 assert.throws(()=>comparisonMode('unknown'))
})
test('reference comparison is not an alternate production path or a replacement for the three strict cases',async()=>{
 const [runner,comparison,nativeGate,authority,cpp]=await Promise.all([
  'run-windows-publication-diagnostic.mjs','windows-publication-comparison.mjs','run-windows-native-qualification.mjs','windows-native.mjs','windows-publication-reference.cpp'
 ].map(name=>readFile(new URL('./'+name,import.meta.url),'utf8')))
 assert(runner.indexOf('await runWindowsPublicationComparison(work)')<runner.indexOf("const failures=[]"))
 assert.match(runner,/assert.deepEqual\(failures,\[\],/u)
 assert.match(runner,/'nested-v5',true,false\],\['root-marker',false,false\],\['existing-marker',false,true/u)
 assert.match(nativeGate,/tests:10,pass:8,fail:0,skipped:2/u)
 assert.doesNotMatch(authority,/windows-publication-comparison|SetFileInformationByHandle/u)
 assert.match(authority,/ntSetInfo:ntdll.func\('__stdcall','NtSetInformationFile'/u)
 assert.match(authority,/encodeWindowsRenameInfo\(path.basename\(destination\)\)/u)
 assert.match(authority,/k.ntSetInfo\(s.handle,ios,renameInfo,renameInfo.length,10\)/u)
 assert.match(authority,/pendingPublications.add\(\{r,s,token,staged,ios,renameInfo\}\)/u)
 assert.match(authority,/state.closing\|\|state.pendingNative\)fail\('PAIR_WIN_CLOSE_UNCERTAIN'\)/u)
 assert.match(comparison,/if\(mode==='nt-null-relative'\)buf=encodeWindowsRenameInfo\(leaf\)/u)
 assert.match(runner,/observed.ntStatus===0xc0000035&&observed.win32Error===null/u)
 assert.match(comparison,/for\(const mode of comparisonModes\)for\(const target of \['absent','existing'\]\)for\(const which of \['sdk','koffi'\]\)/u)
 assert.match(comparison,/assert.equal\(target,'absent','No alternate comparison is permitted to replace existing bytes'\)/u)
 assert.match(cpp,/static_assert\(sizeof\(FILE_RENAME_INFO\) == 24\)/u)
 assert.match(cpp,/info->ReplaceIfExists = FALSE;/u)
})
