/** QA-only synthetic directory selection, through the real Cordis DirectoryPicker
 * service seam, not an actual OS chooser. Only the disposable job supplied by
 * the harness is selectable; never installed in the product package. */
import {readFile,realpath,lstat} from 'node:fs/promises'
import {isAbsolute,join,dirname,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
export const name='pair-kc-disposable-picker'
export async function apply(ctx,cfg){
 if(cfg.disposable!==true||![cfg.job,cfg.directory,cfg.nativeModuleRoot].every(isAbsolute))throw Error('DISPOSABLE_ONLY')
 const job=await realpath(cfg.job),dir=await realpath(cfg.directory)
 assert(basename(job).startsWith('native-full-shell-')&&dir===join(job,'fixture-kc-original')&&(await lstat(dir)).isDirectory())
 const choices=cfg.choices??[dir],extended=Array.isArray(cfg.choices);assert(Array.isArray(choices)&&choices.length&&choices.every(x=>typeof x==='string'&&dirname(x)===job&&['fixture-kc-original','fixture-kc-sources','fixture-kc-shared','fixture-kc-output'].includes(basename(x))))
 let next=0
 const host=join(cfg.nativeModuleRoot,'..','..','packages','host','directory-picker')
 const manifest=JSON.parse(await readFile(join(host,'package.json'),'utf8'))
 assert.equal(manifest.name,'@deepseek-ai/dsh-host-directory-picker')
 assert.equal(manifest.version,'0.4.0-rc.1')
 const {DirectoryPicker}=await import(pathToFileURL(join(host,'lib','index.js')).href)
 class FixturePicker extends DirectoryPicker {
   capability(){return {kind:'native',pick:async signal=>{signal.throwIfAborted();if(extended&&next>=choices.length)throw Error('SYNTHETIC_PICKER_CHOICES_EXHAUSTED');const chosen=choices[extended?next++:0];assert.equal(await realpath(chosen),chosen);assert((await lstat(chosen)).isDirectory());return chosen}}}
 }
 await ctx.plugin(FixturePicker).await()
}
