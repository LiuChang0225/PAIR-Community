// Isolated native test boot, not product composition.
import { Context } from '@deepseek-ai/cordis'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { buildSessionHeader, SessionSeq } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import Storage from '@deepseek-ai/dsh-storage'
import * as JsonStorage from '@deepseek-ai/dsh-storage-json'
import * as Domain from '@deepseek-ai/dsh-storage-domain'
import WorkspaceRegistry, { workspaceDomainSpec } from '@deepseek-ai/dsh-workspace'
import { projectionCacheDomainSpec } from '@deepseek-ai/dsh-session-projection-cache'
import {mountSessionMetadataBackend} from './index.mjs'
export const otherSpec={...workspaceDomainSpec,name:'fixture_other'}
export const cacheSpec=projectionCacheDomainSpec
export const id=()=>`session-${randomUUID()}`
export async function persistence(root,store=join(root,'sessions')){
  const ctx=new Context()
  await ctx.plugin(SessionStore);await ctx.plugin(PersistedSessionDataService);await ctx.plugin(Jsonl,{root:store,compression:'none'})
  return ctx
}
export async function storageAndWorkspace(ctx,root,lease,config={backend:'json',routes:{}}){
  await ctx.plugin(Storage);await ctx.plugin(JsonStorage,{root:join(root,'storages')})
  let next=config
  if(lease)await ctx.plugin({name:'test-native-metadata-extension',inject:['storage','sessionPersistence'],apply:async scope=>{next=await mountSessionMetadataBackend(scope,lease,config)}})
  await ctx.plugin(Domain,next);await ctx.plugin(WorkspaceRegistry)
  return ctx.workspaceRegistry
}
export async function seedLegacy(root){
  const work=join(root,'project');await mkdir(work)
  const ctx=await persistence(root)
  try{
    const ids=[id(),id()], headers=[]
    for(const sid of ids){
      const header=buildSessionHeader(sid);headers.push(header)
      const w=await ctx.sessionPersistence.create(header)
      try{await w.append([{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}}]);await w.flush()}finally{await w.close()}
    }
    const reg=await storageAndWorkspace(ctx,root)
    const ws=await reg.create(work)
    await ws.attachSession(ids[0]);await ws.attachSession(ids[1]);await reg.pinSession(ids[1])
    const other=await ctx.storageDomain.open(otherSpec)
    await other.global.set({initialized:true,workspaceIds:[],archivedSessionIds:[],pinnedSessionIds:[]});await other.close()
    const cache=await ctx.storageDomain.open(cacheSpec)
    await cache.table('sessions').put(ids[0],{identity:{createdAt:headers[0].createdAt,formatVersion:4,isSeeded:false,inheritedEventCount:0},rows:{}})
    await cache.close()
    const paths=await Promise.all(ids.map(async sid=>(await ctx.sessionPersistence.stat(sid)).location.path))
    return {ids,headers,workspace:ws.id,environment:ws.defaultEnvironmentId,paths}
  }finally{await ctx.fiber.dispose()}
}
