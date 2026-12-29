// Static source/qualification gates only; does not emulate Windows or approve release.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bundledNode} from '../distribution/windows/pair-carrier.mjs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const wf=read('.github/workflows/pair-native-win.yml'), delivery=read('scripts/pair-runtime-delivery.mjs'), smoke=read('scripts/pair-win-runtime-smoke.mjs')
test('only explicit 0.4 core qualification branch; no publication or unreviewed trimming',()=>{
  assert.match(wf,/branches: \[ci\/pair-win-runtime-0\.4-core-only-20261227\]/)
  assert.match(wf,/if: github\.ref == 'refs\/heads\/ci\/pair-win-runtime-0\.4-core-only-20261227'/)
  assert.match(wf,/runs-on: windows-2022/)
  assert.match(wf,/PAIR_CANDIDATE_TAG: pair-v0\.4\.0-rc\.1/)
  assert.match(wf,/pair-native-candidate-receipt\.mjs \$build \$log/)
  assert.match(wf,/pair-release-manifest\.mjs candidate/)
  assert.match(wf,/win32-x64-core-only-private-qualification/)
  assert.match(wf,/name: pair-v040rc1-win-x64-core-only-/)
  assert.match(wf,/contents: read/)
  assert.doesNotMatch(wf,/contents: write|gh release|git push|pair-win-carrier-pack\.mjs|pair-runtime-lean\.py apply|rc\.3/)
})
test('original signed Node archive and exact relocated owned Node; no OS policy workaround',()=>{
  for(const value of [bundledNode.source,bundledNode.archiveSha256,bundledNode.nodeSha256,bundledNode.licenseSha256])assert(wf.includes(value))
  assert.match(wf,/Get-AuthenticodeSignature/)
  assert.match(wf,/& \$ownedNode \$launcher verify/)
  assert.match(wf,/& \$ownedNode scripts\/pair-win-runtime-smoke\.mjs/)
  assert.match(delivery,/validateNodeProof\(proof\)/)
  assert.match(delivery,/assert\(!m\.packages\.some\(p=>\['@pair\/kb-lite','@pair\/document-processing'\]/)
  assert.match(delivery,/m\.releaseQualified=false/)
  assert.match(smoke,/process\.execPath\).*realpathSync\(ownedNode\)/)
  assert.match(smoke,/nativeOsPicker:false/)
  assert.doesNotMatch(wf,/Unblock-File|Set-ExecutionPolicy|ExecutionPolicy\s+Bypass|DisableRealtimeMonitoring|Remove-Item.*Zone\.Identifier/i)
})
