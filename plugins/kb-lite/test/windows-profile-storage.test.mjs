import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {isExpectedWindowsProfileStorage,prepareWindowsProfileStorage} from '../host/windows-profile-storage.mjs'
import {createDir,atomicWrite,readJson,jsonBytes} from '../core/common.mjs'
import {nativeStorageUnavailableReason} from '../host/native-qualification.mjs'
import {createRegistry} from '../core/registry.mjs'
import {createProjectBindingStore} from '../host/project-bindings.mjs'

test('fixed launcher profile shape covers ordinary Windows local paths and a mismatched configuration grants nothing',()=>{
  const profile='D:\\PAIR 工程\\profile',data=profile+'\\pair-kb-lite'
  assert.equal(isExpectedWindowsProfileStorage(profile,data,data),true)
  assert.equal(isExpectedWindowsProfileStorage(profile,data,profile+'\\other'),false)
  assert.equal(isExpectedWindowsProfileStorage(profile,undefined,data),false)
  assert.equal(isExpectedWindowsProfileStorage('profile',data,data),false)
})

test('source preparation does not mark Windows storage enabled or run a native observer on Mac',async()=>{
  if(process.platform==='win32'){
    assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
    return
  }
  assert.equal(nativeStorageUnavailableReason(),null)
  await assert.rejects(prepareWindowsProfileStorage(),{code:'WINDOWS_STORAGE_UNQUALIFIED'})
})

test('actual Windows ordinary owned profile observation, managed local data and fresh readback without activation',
  {skip:process.platform!=='win32'},async t=>{
  assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
  assert.ok(process.env.PAIR_KC_PYTHON,'Use the exact verified shared CPython in native qualification')
  const root=await fs.realpath(await fs.mkdtemp(join(await fs.realpath(tmpdir()),'pair-profile-native-')))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const work=join(root,'合成资料'),profile=join(work,'profile'),data=join(profile,'pair-kb-lite')
  await fs.mkdir(work);await fs.mkdir(profile);await fs.mkdir(data)
  const python=await fs.realpath(process.env.PAIR_KC_PYTHON)
  const old=[process.env.DSH_HOME,process.env.PAIR_KB_LITE_DATA_ROOT]
  // Isolated process fixture: external project/profile and personal data never
  // supplied. No OS setting or product default changed.
  process.env.DSH_HOME=profile;process.env.PAIR_KB_LITE_DATA_ROOT=data
  t.after(()=>['DSH_HOME','PAIR_KB_LITE_DATA_ROOT'].forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i]))
  const own=new AbortController()
  await assert.rejects(prepareWindowsProfileStorage({dataRoot:profile,python,signal:own.signal}),{code:'WINDOWS_PROFILE_STORAGE_UNAVAILABLE'})
  const check=await prepareWindowsProfileStorage({dataRoot:data,python,signal:own.signal})
  assert.deepEqual(Object.keys(check),['confirm','recheck'])
  assert.equal(await check.confirm(),true)
  assert.equal(await check.recheck(),true)
  assert.deepEqual(await fs.readdir(profile),['pair-kb-lite'])
  assert.deepEqual(await fs.readdir(data),[])
  // Ordinary actual writes under our own synthetic root using existing core
  // interfaces; the initial profile check is not itself write qualification.
  const child=join(data,'managed');await createDir(child)
  const file=join(child,'current-receipt.json'),current={snapshot:'synthetic-v1'}
  const receipt=await atomicWrite(file,jsonBytes(current))
  assert.equal(receipt.committed,true);assert.ok(receipt.warnings.includes('COMMIT_DURABILITY_UNCONFIRMED'))
  assert.deepEqual(await readJson(file),current)
  const next=await prepareWindowsProfileStorage({dataRoot:data,python,signal:own.signal})
  assert.equal(await next.recheck(),true);assert.deepEqual(await readJson(file),current)
  own.abort()
  await assert.rejects(check.confirm(),{code:'SCOPE_REVOKED'})
  await assert.rejects(check.recheck(),{code:'SCOPE_REVOKED'})
  assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
})


test('extra private profile checks cannot replace existing authorization or publish a refused managed CURRENT/preference',async t=>{
  const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
  assert.ok(python&&upstream,'Use actual pinned KC and shared Python for the ordinary Core fixture')
  const root=await fs.realpath(await fs.mkdtemp(join(await fs.realpath(tmpdir()),'pair-profile-managed-')))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const dataRoot=join(root,'data');await fs.mkdir(dataRoot)
  const source=join(root,'approved-fixture.md');await fs.writeFile(source,'# Synthetic calibration\nA nominal measurement.\n')
  let stable=true,admit=true,fast=0,full=0,publications=0
  // This is an additional-check contract test, not an OS admission receipt.
  // Actual Windows uses the observer in the separate cold-reopen test.
  const profileStorage={confirm:async()=>{fast++;return stable},recheck:async()=>{full++;return admit}}
  const scope={principal:'profile-fixture-owner',project:'profile-fixture-project'},guard=()=>true
  const registry=await createRegistry({dataRoot,python,upstream,profileStorage})
  t.after(()=>registry.closeKcOutputs())
  const publication=async fn=>{publications++;await fn()}
  const vault=await registry.createVault({...scope,label:'Synthetic managed',guard,commitBoundary:publication})
  const state=await vault.getState({guard}),pointer=join(dataRoot,'vaults',state.vaultId,'CURRENT')
  const old=await fs.readFile(pointer)
  assert.equal(publications,1);assert.equal(full,1);assert.ok(fast>0)
  const priorFull=full;await vault.getState({guard});await registry.listVaults({...scope,guard})
  assert.equal(full,priorFull,'ordinary metadata reads must not start a native full observer')
  await assert.rejects(vault.importFile({authorizedPath:source,fileName:'approved-fixture.md',guard:()=>false,commitBoundary:publication}),{code:'SCOPE_REVOKED'})
  assert.deepEqual(await fs.readFile(pointer),old);assert.equal(publications,1)
  admit=false
  await assert.rejects(vault.importFile({authorizedPath:source,fileName:'approved-fixture.md',guard,commitBoundary:publication}),{code:'WINDOWS_PROFILE_STORAGE_UNAVAILABLE'})
  assert.deepEqual(await fs.readFile(pointer),old);assert.equal(publications,1)
  const reopened=await registry.getVault({...scope,vaultId:state.vaultId,guard})
  assert.equal((await reopened.getState({guard})).generation,state.generation)
  admit=true
  const imported=await reopened.importFile({authorizedPath:source,fileName:'approved-fixture.md',guard,commitBoundary:publication})
  assert.equal(imported.committed,true);assert.equal(publications,2)
  assert.notDeepEqual(await fs.readFile(pointer),old)
  assert.equal((await reopened.getState({guard})).generation,state.generation+1)
  const preferences=await createProjectBindingStore({dataRoot,profileStorage})
  await preferences.set({...scope,vaultId:state.vaultId,guard,commitBoundary:publication})
  admit=false
  await assert.rejects(preferences.set({...scope,vaultId:'different-fixture',guard,commitBoundary:publication}),{code:'WINDOWS_PROFILE_STORAGE_UNAVAILABLE'})
  assert.equal(await preferences.get({...scope,guard}),state.vaultId)
  assert.equal(publications,3)
  stable=false
  await assert.rejects(reopened.getState({guard}),{code:'WINDOWS_PROFILE_STORAGE_UNAVAILABLE'})
  await assert.rejects(preferences.get({...scope,guard}),{code:'WINDOWS_PROFILE_STORAGE_UNAVAILABLE'})
})
