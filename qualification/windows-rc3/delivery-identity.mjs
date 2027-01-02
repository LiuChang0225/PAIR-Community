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

// Independently accepted disposable F25 update/rollback qualification. This
// is an immutable reference to an observed native run, not a local substitute
// receipt or permission to distribute. Changes to native product source need
// a fresh actual qualification and independently reviewed reference.
export const historicalCanonicalF25Qualification=Object.freeze({schema:'pair-canonical-update-qualification-reference/v1',source:'248bd6aa265409045a7111267c9b3a7b192e5c1e',tree:'143e6b29a0a99ea93199907b898b4fe4ef52c2da',run:'53123792570',job:'164504794032',receiptSha256:'c5ced948cd0fbda5148c1247f36808ebd966f72a9c50bc2c4762fa187dc512ca',releaseQualified:false,productionActivation:false,installAuthorized:false})
// Actual current source F qualification, independently reviewed after native
// dual-component update and rollback. Historical earlier qualifications remain evidence only.
export const acceptedCanonicalUpdateQualification=Object.freeze({schema:'pair-canonical-update-qualification-reference/v1',source:'9289f8a2af30fe0143767772a9fb4da5017a42c4',tree:'fc9ae3df6fd5a07b7e61e974774b4ae3c07b60da',run:'53252878684',job:'164913995370',receiptSha256:'902112d027f4433993b616bc2d6e208a3d72373ff09972f821fd97e1aac0e0ff',releaseQualified:false,productionActivation:false,installAuthorized:false})
const candidatePackagingPaths=new Set([
 '.github/workflows/pair-win-canonical-ntfs-qualification.yml','.github/workflows/pair-win-canonical-native-job.yml','.github/workflows/community-windows-custody.yml','GOALS.md','PRINCIPLES.md','EVIDENCE.md','docs/pair-web/upstream-to-pair-map.json','tests/pair-canonical-windows-source.test.mjs',
 'scripts/pair-delivery-pins.mjs','scripts/pair-win-carrier-pack.mjs',
 ...['delivery-identity.mjs','seal-delivery.mjs','community_notice_provenance.py','community-notice-provenance.test.py','community-notice-provenance.md','community-canonical-custody.mjs','community-encrypted-custody.mjs','community-encrypted-custody.test.mjs','community-encrypted-custody.md','community_seed_schema.py','community-binary-notice-audit.py','community-binary-notice-audit.test.py','community-distribution-inventory.mjs','community-notice-census.mjs','community-final-byte-audit.py','community-final-byte-audit.test.py','community-fresh-receipt.mjs','community-fresh-receipt.test.mjs','community-production-omission.mjs','community-canonical-candidate.test.mjs','community-canonical-product-candidate.mjs','community-canonical-product-candidate.md','community-native-browser-observer.mjs','native-models-observer.mjs','native-e2e.mjs'].map(n=>'qualification/windows-rc3/'+n)
])
export function productCandidateFromVerified(base,accepted){
 assert.equal(base.schema,'pair-canonical-sealed-qualification/v2');assert.equal(base.scope,'local-synthetic-canonical-qualification');assert.equal(base.releaseQualified,false)
 assert.equal(accepted.schema,'pair-canonical-update-qualification-reference/v1')
 for(const k of ['source','tree'])assert.match(accepted[k],/^[a-f0-9]{40}$/)
 for(const k of ['run','job'])assert.match(accepted[k],/^[1-9]\d*$/)
 assert.match(accepted.receiptSha256,/^[a-f0-9]{64}$/)
 for(const k of ['releaseQualified','productionActivation','installAuthorized'])assert.equal(accepted[k],false)
 return {...base,schema:'pair-canonical-product-candidate/v2',scope:'community-owner-test-product-candidate',releaseTag:'community-canonical-product-candidate-v2',acceptedUpdateQualification:accepted,productionActivation:false,installAuthorized:false,redistributionAuthorized:false,evidence:'Current native product packaging candidate; F update/rollback reference applies only to unchanged product source. External transfer and all release authority remain withheld.'}
}
export function canonicalProductCandidateIdentity(verified){
 const base=canonicalSealedQualificationIdentity(verified),accepted=acceptedCanonicalUpdateQualification
 assert.equal(git(['rev-parse',accepted.source+'^{tree}']),accepted.tree,'Exact native qualification reference tree differs')
 execFileSync('git',['-C',root,'merge-base','--is-ancestor',accepted.source,base.pairCommit],{windowsHide:true})
 const changed=git(['diff','--name-only','--no-renames',accepted.source,base.pairCommit]).split('\n').filter(Boolean)
 assert(changed.every(p=>candidatePackagingPaths.has(p)),'Product source changed since independently accepted native qualification')
 return productCandidateFromVerified(base,accepted)
}

export function renderCanonicalNoticeSource(noticeTemplate,source){
 assert.equal(noticeTemplate.split('@PAIR_SOURCE_REVISION@').length,2);assert.equal(noticeTemplate.split('## Provider archive supplemental source evidence').length,2)
 const canonicalNotices=noticeTemplate.split('## Provider archive supplemental source evidence')[0]+`## Historical supplemental evidence (not current full-byte correspondence)\n\nOriginal publisher notices and historical Provider and host evidence are retained with their original archive/manifest pins. They are not a claim that current aggregate archives or host package instances match those prior proofs. Current exact seed member and package notice inventory is in community-binary-notice-audit.json and runtime-sbom.json. The six current archives are separately bound by the native schema-2 cohort. A current manifest hash association is only evidence for the original notice text; current full-package, native, corresponding-source and all applicable terms remain subject to independent review.\n\nThe product candidate remains HOLD for transfer/redistribution. No enterprise or production update authority is supplied.\n`
 return canonicalNotices.replace('@PAIR_SOURCE_REVISION@',source)
}
