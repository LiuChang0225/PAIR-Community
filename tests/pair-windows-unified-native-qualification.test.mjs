// Static source checks. Actual Win32 qualification belongs to the exact
// reviewed dedicated branch; this test never substitutes for native evidence.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const wf=read('.github/workflows/pair-win-unified-native-qualification.yml')
const ref='qualification/windows-unified-kc-advanced-04rc1-20261228'
test('only dedicated native receipt branch, read-only job and no product publication',()=>{
 assert(wf.includes('branches: ['+ref+']'))
 assert(wf.includes("if: github.ref == 'refs/heads/"+ref+"'"))
 assert.match(wf,/runs-on: windows-2022/)
 assert.match(wf,/persist-credentials: false/)
 assert.match(wf,/contents: read\s+actions: read/)
 assert.match(wf,/path: \$\{\{ env\.PAIR_UNIFIED_WIN \}\}\/receipts\//)
 assert.match(wf,/actualNativeProductBuild=\$false;fullW1Qualified=\$false;powerLossQualified=\$false;installedSkillMutationQualified=\$false;linkedWritebackQualified=\$false;windowsLiteEnabled=\$false;localExternalConnectorQualified=\$false;installerQualified=\$false;releaseQualified=\$false/)
 assert.doesNotMatch(wf,/contents: write|gh release|git push|pair-win-carrier-pack|pair-runtime-delivery\.mjs|Set-ExecutionPolicy|ExecutionPolicy\s+Bypass|Unblock-File|DisableRealtimeMonitoring/i)
})
test('historical stock ABI fixture identity, native full verification and source scope distinguished',()=>{
 for(const value of ['52095575255','17970928889','b97466c0ad6e02ddd3cbfbee7678c552393140d9',
  '8f50a3ebf1d8a11ce64b0842c25769245533c95ec063181cf78e10ea5dd83dd9',
  '51898823189b59ce6ce2e38432e5b4ba425b2f9d029bb6fc6aca293089e59c70',
  '387DC5A15A4B785E506DF9870ED4590FD794F267','363733886'])assert(wf.includes(value))
 assert.match(wf,/Get-AuthenticodeSignature -LiteralPath \$ownedNode/)
 assert.match(wf,/& \$ownedNode \$launcher realize-win/)
 assert.match(wf,/& \$ownedNode \$launcher verify/)
 assert.match(wf,/historical compiled stock resolver fixture only; not current PAIR compiled source/)
 assert.match(wf,/source=\$manifest.pair;archiveSha256=\$digest/)
 assert.match(wf,/source=\$env:GITHUB_SHA;historicalCore=/)
})
test('same exact signed shared Python and physical component/outer and actual stock consumer proof',()=>{
 assert.match(wf,/stage\.py stage --inputs \$inputRoot --out \$w0 --receipt \$w0Receipt/)
 assert.match(wf,/Get-AuthenticodeSignature -LiteralPath \$p/)
 assert.match(wf,/777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595/)
 assert.match(wf,/fc50e7da042c5afdf66de615ddeb8aeea12bbfe098edd81b82340dbd9d8d0da6/)
 assert.match(wf,/tests\/pair-windows-shared-document-component\.test\.mjs tests\/pair-windows-document-outer-candidate\.test\.mjs/)
 assert.match(wf,/Assert-Summary \$log 6/)
 assert.match(wf,/qualification\/windows-shared-document\/native-consumers\.mjs/)
 assert.equal(wf.match(/PAIR_KC_PYTHON = Join-Path \$root 'product\/native\/document-processing\/dependencies\/python\/python\.exe'/g)?.length,3)
})
test('ordinary selected federation, linked read and pattern exchange separate native receipts',()=>{
 assert.match(wf,/Invoke-Fixture 'plugins\/kb-lite\/test\/kc-local-federation\.test\.mjs' 'selected-local-federation' 3 .*'stock original KC local two-plane\|ordinary physical federation\|portable page and section'/)
 assert.match(wf,/Invoke-Fixture 'plugins\/kb-lite\/test\/selected-linked-read\.test\.mjs' 'selected-linked-read' 1 /)
 assert.match(wf,/Invoke-Fixture 'plugins\/kb-lite\/test\/selected-pattern-workflows\.test\.mjs' 'selected-pattern-workflows' 2 /)
 assert.match(wf,/tests=\$count;pass=\$count;fail=0;cancelled=0;skipped=0;todo=0/)
 assert.match(wf,/syntheticPicker=\$true;pluginMounted=\$false;releaseQualified=\$false/)
})
test('strict stock Skills and isolated actual namespace journaling, not production installed mutation',()=>{
 assert.equal(wf.match(/PAIR_KC_NATIVE_PLUGIN = Join-Path \$root 'consumers\/host\/\.pair-plugins\/kb-lite'/g)?.length,3)
 assert.match(wf,/PAIR_KC_REQUIRE_NATIVE = '1'/)
 assert.match(wf,/--test-concurrency=1 --test-reporter=tap plugins\/kb-lite\/test\/kc-native-skills\.test\.mjs/)
 assert.match(wf,/tests=4;pass=4;fail=0;cancelled=0;skipped=0;todo=0/)
 assert.match(wf,/qualification\/windows-wikiskill-intent\/proof\.mjs/)
 assert.match(wf,/aeaaf3709d83b9bc7609ceefcd5a1b040989d5fb7b8542b35157b2f91b1d7c10/)
 assert.match(wf,/windowsNativeNamespaceObserved -ne \$true/)
 assert.match(wf,/powerLossQualified -ne \$false/)
 assert.match(wf,/\$proof.cases.Count -ne 2/)
})
test('isolated Windows-only stock SDK connector proof; production connector and activation remain off',()=>{
 assert.match(wf,/PAIR_KC_WINDOWS_CONNECTOR_QUALIFY = '1'/)
 assert.match(wf,/PAIR_KC_WINDOWS_STOCK_CORE = Join-Path \$root 'core'/)
 assert.match(wf,/--test-name-pattern 'Actual Windows W0: normal official MCP SDK' qualification\/windows-external-connector\/native\.test\.mjs/)
 assert.match(wf,/tests=1;pass=1;fail=0;cancelled=0;skipped=0;todo=0/)
 assert.match(wf,/\$sdkProof.protocol -ne '2025-06-18'/)
 assert.match(wf,/\$sdkProof.tools.Count -ne 7/)
 assert.match(wf,/\$sdkProof.sameSourceSha256 -ne \$true/)
 assert.match(wf,/\$sdkProof.stagedProductTransport -ne \$true/)
 assert.match(wf,/\$sdkProof.verifiedProfileRuntimeBinding -ne \$true/)
 assert.match(wf,/\$sdkProof.productOwnerUiQualified -ne \$false/)
 assert.match(wf,/productionConnectorEnabled=\$false;releaseQualified=\$false/)
 assert.equal(wf.match(/WINDOWS_STORAGE_UNQUALIFIED/g)?.length,2)
 assert.match(wf,/LOCAL_CONNECTOR_PLATFORM_UNVERIFIED/)
 assert.match(wf,/nativeWikiSkillJournalObserved=\$true;nativeIsolatedExternalConnectorObserved=\$true;actualNativeProductBuild=\$false/)
})
