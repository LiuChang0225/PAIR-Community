// Host-owned physical admission for the existing optional Copilot Factory.
// Provider receives only the current Factory's capability, never an RPC-supplied grant.
import {symbols} from '@deepseek-ai/cordis'
import {realpath,stat} from 'node:fs/promises'
import {isDeepStrictEqual} from 'node:util'
import {bindHostFixtureRuntime} from './engine.mjs'
const original=value=>value&&(Reflect.get(value,symbols.original)??value)
const fail=code=>{throw Error(code)}
const runtimeOf=ctx=>original(ctx.get('pairCopilotRuntime'))
const engineOwners=ctx=>{
 const host=original(ctx.get('pairNativeSessionHost')),persistence=original(ctx.get('sessionPersistence')),workspace=original(ctx.get('workspaceRegistry'))
 if(host?.generation!==5||typeof persistence?.createNativePublication!=='function'||typeof persistence?.resolveOwner!=='function'||
    persistence.providerNativeSystemToolErrorsEnabled!==true||!workspace)fail('PAIR_SDK_LOCAL_PRODUCT_V5_REQUIRED')
 return {host,persistence,workspace}
}
export async function captureHostProductAdmission(ctx,assertFactory,factorySignal,request,route,signal){
 assertFactory();signal?.throwIfAborted();factorySignal.throwIfAborted()
 const owners=engineOwners(ctx),runtime=bindHostFixtureRuntime(()=>runtimeOf(ctx))
 const lifetime=AbortSignal.any([factorySignal,runtime.signal])
 const current=s=>{
  assertFactory();s?.throwIfAborted();lifetime.throwIfAborted();runtime.assertCurrent(s)
  const observed=engineOwners(ctx)
  if(observed.host!==owners.host||observed.persistence!==owners.persistence||observed.workspace!==owners.workspace)
   fail('PAIR_SDK_LOCAL_PRODUCT_ROUTE_WITHDRAWN')
 }
 try{await runtime.load(signal)}catch{fail('PAIR_COPILOT_RUNTIME_UNAVAILABLE')}
 current(signal)
 // Catalogue qualification is an engine/host concern, separate from provider metadata lookup.
 if(request===undefined)return Object.freeze({signal:lifetime,assertCurrent:current})
 const workspace=owners.workspace.get(request.workspaceId)
 const cwd=workspace?owners.workspace.environments.mainDirectory(workspace.defaultEnvironmentId):undefined
 if(!workspace||typeof cwd!=='string'||await realpath(cwd)!==cwd||!(await stat(cwd)).isDirectory())
  fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
 current(signal)
 const check=s=>{
  current(s)
  if(owners.workspace.get(request.workspaceId)!==workspace||owners.workspace.environments.mainDirectory(workspace.defaultEnvironmentId)!==cwd)
   fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_WITHDRAWN')
 }
 const {hostSessionId,sdkSessionId,workspaceId}=request
 const paths=()=>{
  check()
  if(typeof owners.host.sdkStatePath!=='function')fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
  return Object.freeze({workspace:cwd,baseDirectory:owners.host.sdkStatePath(hostSessionId)})
 }
 const boundSession=async s=>{
  check(s)
  const observed=await owners.persistence.resolveOwner(hostSessionId,{signal:s})
  check(s)
  const binding=observed?.owner?.binding,ref=binding?.routeRef
  if(observed?.owner?.kind!=='v5'||observed.owner.id!==hostSessionId||observed.header?.id!==hostSessionId||
    observed.hostReceiptSchema!==2||binding?.engineId!=='copilot-sdk'||binding.engineContractVersion!==8||binding.recoveryId!==sdkSessionId||
    observed.header.cwd!==cwd||ref?.provider!==route.provider||ref.model!==route.model||ref.wireApi!==route.wireApi||ref.revision!==route.revision)
   fail('PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED')
  const membership=owners.workspace.captureBoundTextMembership(hostSessionId)
  if(membership.workspaceId!==workspaceId||membership.cwd!==cwd||membership.directory!==cwd||!workspace.sessionIds.includes(hostSessionId))
   fail('PAIR_SDK_LOCAL_PRODUCT_WORKSPACE_ADMISSION_REQUIRED')
  const projection=await owners.persistence.readBoundNativeProjection(hostSessionId,{signal:s})
  check(s)
  if(!projection.initialPermission||projection.header.id!==hostSessionId||projection.header.cwd!==cwd)fail('PAIR_PERMISSION_BOOTSTRAP_REQUIRED')
  const sessions=ctx.get('sessions'),session=sessions?.get(hostSessionId)
  if(!session||typeof sessions.isReceiptBound!=='function'||!sessions.isReceiptBound(session))fail('PAIR_SDK_LOCAL_PRODUCT_SESSION_REQUIRED')
  owners.workspace.assertBoundTextMembership(session,membership,s??lifetime)
 }
 const assertTools=(authority,s)=>{
  check(s)
  if(!authority)return
  const agent=ctx.get('agents')?.get(hostSessionId),tools=ctx.get('tools')
  if(!agent||!tools||!Array.isArray(authority.declarations)||!Object.isFrozen(authority.declarations))fail('PAIR_SDK_HOST_TOOL_SELECTION_INVALID')
  const visible=tools.getAll(agent).filter(d=>Reflect.getOwnPropertyDescriptor(d,Symbol.for('@pair/native-sdk-text-tool/v1'))?.value===true)
  if(visible.length!==authority.declarations.length||visible.some((d,i)=>tools.getRegistration(d.name,agent)!==d||
    !isDeepStrictEqual({name:d.name,description:d.description,parameters:d.parameters},authority.declarations[i])))
   fail('PAIR_SDK_HOST_TOOL_SELECTION_INVALID')
 }
 return Object.freeze({signal:lifetime,cwd,assertCurrent:check,paths,
  async prepareState(lease,resume,s){check(s);const state=await owners.host.stateDirectory(hostSessionId,lease,resume);check(s);if(state!==paths().baseDirectory)fail('PAIR_SDK_PRODUCT_STATE_INVALID')},
  assertBoundSession:boundSession,assertTools
 })
}
