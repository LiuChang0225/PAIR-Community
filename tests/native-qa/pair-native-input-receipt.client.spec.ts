// Copied to the exact isolated pinned DSH source checkout's ui-conversation/tests by PAIR QA.
// Exercises actual patched SessionInputShell and SubmitMachine against controlled sink outcomes.
import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { SubmitOutcome } from '../src/client/contract/input.ts'
import { SessionInputShell } from '../src/client/input/facade.ts'

const commandAttachments = {
  serialize: () => Promise.resolve([]),
  release: () => {},
  unsupportedNotice: () => 'unsupported'
}
function fixture(){
  const sinkResult = Promise.withResolvers<SubmitOutcome>()
  let accept: (()=>void)|undefined
  const defaultSink = vi.fn((_text:string,_attachments:readonly unknown[],_mode:unknown,_signal:AbortSignal,hostAccept:()=>void)=>{
    accept=hostAccept
    return sinkResult.promise
  })
  const messageSubmitted=vi.fn()
  const shell = new SessionInputShell({actx:{} as Context,defaultSink,messageSubmitted,commandAttachments})
  return {shell,defaultSink,messageSubmitted,sinkResult,accept:()=>accept?.()}
}
describe('PAIR native tracked plain message receipt',()=>{
 it('waits for actual Host acceptance; no duplicate dispatch, analytics or draft clearing does not settle it',async()=>{
   const f=fixture();f.shell.setDraft('question')
   let result:unknown
   const submitted=f.shell.submitPlainWithReceipt('question').then(x=>{result=x;return x})
   await vi.waitFor(()=>expect(f.defaultSink).toHaveBeenCalledOnce())
   expect(f.messageSubmitted).toHaveBeenCalledOnce()
   expect(result).toBeUndefined();expect(f.shell.snapshot.draft).toBe('question')
   expect(await f.shell.submitPlainWithReceipt('question')).toBe('not-started')
   f.accept();expect(await submitted).toBe('accepted')
   expect(f.shell.snapshot.draft).toBe('')
   f.sinkResult.resolve({kind:'error'});await Promise.resolve()
   expect(f.defaultSink).toHaveBeenCalledOnce()
   f.shell.dispose()
 })
 it('refusal retains draft, indicates uncertain and never retries',async()=>{
   const f=fixture();f.shell.setDraft('question')
   const submitted=f.shell.submitPlainWithReceipt('question')
   f.sinkResult.resolve({kind:'error'})
   expect(await submitted).toBe('unconfirmed')
   expect(f.shell.snapshot.draft).toBe('question');expect(f.defaultSink).toHaveBeenCalledOnce();f.shell.dispose()
 })
 it('observes a successful ordinary native sink outcome even if acceptance echo arrives later',async()=>{
   const f=fixture();f.shell.setDraft('question')
   const submitted=f.shell.submitPlainWithReceipt('question')
   f.sinkResult.resolve({kind:'success'})
   expect(await submitted).toBe('accepted');expect(f.shell.snapshot.draft).toBe('');f.shell.dispose()
 })
 it('does not submit altered, command or disposed input',async()=>{
   const f=fixture();f.shell.setDraft('actual')
   expect(await f.shell.submitPlainWithReceipt('old')).toBe('not-started')
   f.shell.setDraft('/some-command')
   expect(await f.shell.submitPlainWithReceipt('/some-command')).toBe('not-started')
   f.shell.setDraft('');expect(await f.shell.submitPlainWithReceipt('')).toBe('not-started')
   f.shell.dispose()
   expect(await f.shell.submitPlainWithReceipt('')).toBe('not-started');expect(f.defaultSink).not.toHaveBeenCalled()
 })
 it('retired shell settles unconfirmed without an acceptance claim from a late result',async()=>{
   const f=fixture();f.shell.setDraft('question')
   const submitted=f.shell.submitPlainWithReceipt('question');await vi.waitFor(()=>expect(f.defaultSink).toHaveBeenCalledOnce())
   f.shell.dispose();expect(await submitted).toBe('unconfirmed')
   f.accept();f.sinkResult.resolve({kind:'success'});await Promise.resolve()
   expect(f.defaultSink).toHaveBeenCalledOnce()
 })
})
