import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {windowsUpdateMetadataNames,createWindowsUpdateMetadataPublication,createWindowsUpdateMetadataProbe} from './windows-update-publication.mjs'
const nonce='12345678-1234-4234-8234-123456789abc'
test('native updater publication has precisely two closed metadata destinations',()=>{
 const root='C:\\PAIR-QA\\update-publication\\profile'
 assert.deepEqual(windowsUpdateMetadataNames(root,'intent',nonce),{parent:root+'\\.enterprise-update-qualification',leaf:'intent.json',
  stage:'.pair-update-intent-'+nonce+'.partial',backup:'.pair-update-intent-'+nonce+'.prior',prefix:'.pair-update-intent-'})
 assert.deepEqual(windowsUpdateMetadataNames(root,'high-water',nonce),{parent:root,leaf:'high-water.json',
  stage:'.pair-update-high-water-'+nonce+'.partial',backup:'.pair-update-high-water-'+nonce+'.prior',prefix:'.pair-update-high-water-'})
 for(const bad of ['C:\\PAIR-QA\\update-publication','C:\\PAIR-QA\\..\\profile','C:\\PAIR-QA\\a.\\profile','C:\\PAIR-QA\\NUL\\profile','\\\\server\\share\\profile','C:/PAIR-QA/profile','C:\\PAIR-QA\\profile\\'])
  assert.throws(()=>windowsUpdateMetadataNames(bad,'intent',nonce))
 for(const bad of ['file','../intent','intent.json','high-water.json','profile','channel'])assert.throws(()=>windowsUpdateMetadataNames(root,bad,nonce))
 assert.throws(()=>windowsUpdateMetadataNames(root,'intent','../other'))
})
test('unsupported platform cannot create native updater writer or probe', {skip:process.platform==='win32'},()=>{
 assert.throws(()=>createWindowsUpdateMetadataPublication({}),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
 assert.throws(()=>createWindowsUpdateMetadataProbe({assertOwnerHeld(){assert.fail('no owner call')}}),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
})

// Win32 FILE_DISPOSITION_INFO contains one BOOLEAN, not the four-byte BOOL.
// The class-4 call must supply exactly the actual buffer's length.
test('native backup disposition uses exactly its allocated BOOLEAN ABI size',()=>{
 const source=readFileSync(new URL('./windows-update-publication.mjs',import.meta.url),'utf8')
 assert.match(source,/const disposition=Buffer\.from\(\[1\]\)\s+if\(!k\.setInfo\(oldHandle,4,disposition,disposition\.length\)\)/)
})

// Actual native Windows comparison 52950790349: strict parent share-read
// refused MoveFileExW with 32, leaf share-read/write succeeded without delete
// share. No other ancestor or file sharing policy changes.
test('native path publication shares write only on the exact destination parent',()=>{
 const source=readFileSync(new URL('./windows-update-publication.mjs',import.meta.url),'utf8')
 assert.match(source,/READ_SHARE=1,WRITE_SHARE=2,DELETE_SHARE=4/)
 assert.match(source,/const handle=open\(current,ACCESS_READ,current===n\.parent\?READ_SHARE\|WRITE_SHARE:READ_SHARE,DIRECTORY\),identity=observe\(k,handle,current,true\)/)
 assert.match(source,/oldHandle=open\(destination,\(ACCESS_READ\|DELETE\)>>>0,READ_SHARE\|DELETE_SHARE\)/)
 assert.match(source,/stageHandle=open\(stage,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH\)/)
 assert.match(source,/finalHandle=open\(destination,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH\)/)
})
