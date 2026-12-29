#!/usr/bin/env node
/** Internal native source carrier; keeps the exact upstream CLI API, profile,
 * local bind, permission/approval behavior, and attached Node lifecycle.
 * Only the verified installation-owned package-manager invocation is added. */
import assert from 'node:assert/strict'
import {dirname,isAbsolute,join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {ownedPackageManager} from '../apps/pair-web/owned-package-manager.mjs'
import {verifyReady} from '../apps/pair-web/composition.mjs'
import {upstreamLock} from '../apps/pair-web/upstream.mjs'

async function main(){
  const [cli,...args]=process.argv.slice(2)
  assert(typeof cli==='string'&&isAbsolute(cli),'Missing native CLI path')
  assert.equal(process.versions.node,upstreamLock.node,'Use the pinned approved Node')
  const upstream=resolve(dirname(cli),'../../..')
  assert.equal(cli,join(upstream,'apps','cli','lib','bin.js'),'Invalid native CLI location')
  assert.equal(await verifyReady({upstream}),cli)
  const packageManager=await ownedPackageManager({upstream})
  const {runCli}=await import(pathToFileURL(cli).href)
  assert.equal(typeof runCli,'function','Pinned native installed CLI entry no longer exports runCli')
  process.argv=[process.execPath,cli,...args]
  await runCli({packageManager})
}
if(import.meta.main) await main().catch(error=>{console.error('PAIR native host: '+error.message);process.exitCode=1})
