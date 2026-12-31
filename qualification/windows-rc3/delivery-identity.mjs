// Separate candidate identity: the legacy repository root remains RC2; RC3
// is an explicitly compiled product mode and may not be declared published.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {readFileSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {canonicalLock} from '../../packages/host-integration/provider/canonical-runtime.mjs'
import {upstreamLock} from '../../apps/pair-web/upstream.mjs'
import {canonicalProductVersions,canonicalPortableSeedPins} from '../../apps/pair-web/canonical-product-cohort.mjs'
const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url))),sha=b=>createHash('sha256').update(b).digest('hex')
const git=args=>execFileSync('git',['-C',root,...args],{encoding:'utf8',windowsHide:true}).trim()
export function rc3DeliveryIdentity(){
 assert.equal(git(['status','--porcelain','--untracked-files=all']),'','Commit reviewed RC3 candidate source first')
 const pairCommit=git(['rev-parse','HEAD']),tree=git(['rev-parse','HEAD^{tree}'])
 assert.equal(git(['rev-parse','HEAD:vendor/dsh']),upstreamLock.tree)
 const pkg=JSON.parse(readFileSync(join(root,'package.json'))),lock=JSON.parse(readFileSync(join(root,'package-lock.json')))
 assert.equal(pkg.name,'pair-community-source');assert.equal(pkg.version,'0.4.0-community.1');assert.equal(pkg.license,'MIT');assert.equal(lock.name,pkg.name);assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version)
 const origin=JSON.parse(readFileSync(join(root,'vendor/dsh-origin.json')))
 assert.equal(origin.commit,upstreamLock.commit)
 return {schema:'pair-rc3-source-candidate/v1',scope:'public-community-fresh-candidate',releaseTag:'community-source-0.4.0-rc.3',packageVersion:'0.4.0-rc.3',product:'PAIR Community',sourcePackage:pkg.name,sourceVersion:pkg.version,pairCommit,tree,upstream:{commit:origin.commit,tree:origin.tree},
 provider:{revision:canonicalLock.providerInput,canonicalPackage:canonicalLock.canonicalPackage,canonicalVersion:canonicalLock.canonicalVersion},releaseQualified:false,evidence:'Clean Community source only; packageVersion is the host compatibility baseline, not a private upgrade or public binary release'}
}

// The current native qualification has a distinct source/receipt identity.
// This is not the historical community.1 delivery identity or authorization
// to materialize a runtime: both callers first verify the actual native input.
export function canonicalSealedQualificationIdentity(verified){
 assert.equal(git(['status','--porcelain','--untracked-files=all']),'','Commit reviewed canonical candidate source first')
 const pairCommit=git(['rev-parse','HEAD']),tree=git(['rev-parse','HEAD^{tree}'])
 assert.equal(git(['rev-parse','HEAD:vendor/dsh']),upstreamLock.tree)
 const pkg=JSON.parse(readFileSync(join(root,'package.json'))),lock=JSON.parse(readFileSync(join(root,'package-lock.json')))
 assert.equal(pkg.name,'pair-community-source');assert.match(pkg.version,/^0\.4\.0-community\.[1-9]\d*$/);assert.equal(pkg.license,'MIT')
 assert.equal(lock.name,pkg.name);assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version)
 const origin=JSON.parse(readFileSync(join(root,'vendor/dsh-origin.json')))
 assert.equal(origin.commit,upstreamLock.commit);assert.equal(origin.tree,upstreamLock.tree)
 assert.equal(verified.pairCommit,pairCommit);assert.equal(verified.packageVersion,'0.4.0-rc.3');assert.equal(verified.provider.revision,canonicalLock.providerInput)
 assert.equal(verified.provider.profileVersion,canonicalProductVersions[canonicalLock.canonicalPackage]);assert.equal(verified.provider.profileArchiveSha256,canonicalPortableSeedPins[canonicalLock.canonicalPackage])
 for(const key of ['sourceBuildSha256','nativeReceiptSha256','factorySha256','dshLockSha256','catalogSha256'])assert(/^[a-f0-9]{64}$/.test(verified[key]),'missing exact canonical native source/receipt digest')
 return {schema:'pair-canonical-sealed-qualification/v2',scope:'local-synthetic-canonical-qualification',releaseTag:'community-canonical-sealed-qualification-v2',packageVersion:verified.packageVersion,product:'PAIR Community',sourcePackage:pkg.name,sourceVersion:pkg.version,pairCommit,tree,upstream:{commit:origin.commit,tree:origin.tree},
  provider:{revision:canonicalLock.providerInput,canonicalPackage:canonicalLock.canonicalPackage,canonicalVersion:verified.provider.profileVersion,sourceAdapterVersion:canonicalLock.canonicalVersion,archiveSha256:verified.provider.profileArchiveSha256},catalogSha256:verified.catalogSha256,
  sourceBuildSha256:verified.sourceBuildSha256,nativeReceiptSha256:verified.nativeReceiptSha256,factorySha256:verified.factorySha256,dshLockSha256:verified.dshLockSha256,
  releaseQualified:false,evidence:'Native synthetic install/start qualification only; not authorized for distribution'}
}
