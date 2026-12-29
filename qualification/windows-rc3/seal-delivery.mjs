// Final source-assembly evidence + official signed Node for the RC3 candidate.
// No old carrier identity, omission, source rewrite, policy change, or release.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {lstatSync,statSync,realpathSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {rc3DeliveryIdentity} from './delivery-identity.mjs'
import {appendWindowsDocumentSbom,windowsNode} from '../../scripts/pair-runtime-delivery.mjs'
import {verifyWindowsDocumentOuterManifest} from '../../scripts/pair-runtime-prototype.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),encode=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const [runtime,receipt,nodeDir,nodeProof,identityOut]=process.argv.slice(2)
assert(runtime&&receipt&&nodeDir&&nodeProof&&identityOut&&process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
const r=realpathSync(runtime),manifest=join(r,'pair-runtime-prototype.json'),m=JSON.parse(readFileSync(manifest)),id=rc3DeliveryIdentity(),proof=readFileSync(receipt)
const verify=()=>execFileSync(process.execPath,[join(r,'pair-runtime-prototype.mjs'),'verify','--runtime',r],{stdio:'inherit',windowsHide:true})
verify()
execFileSync(process.execPath,[fileURLToPath(new URL('../../plugins/kb-lite/scripts/check-windows-standard-launcher-pin.mjs',import.meta.url)),join(r,'pair-runtime-prototype.mjs')],{stdio:'inherit',windowsHide:true})
assert.equal(m.pair,id.pairCommit);assert.equal(m.dsh,id.upstream.commit);assert.equal(m.provider,id.provider.revision);assert.equal(m.platformScope,'win32-x64-rc3-standard-profile-candidate')
assert.equal(m.provenance.productVersion,id.packageVersion);assert.equal(m.provenance.baselineReceiptSha256,sha(proof));assert.equal(m.releaseQualified,false)
assert(!m.derivative&&!m.leanOptimization)
assert(verifyWindowsDocumentOuterManifest(m))
const ev=JSON.parse(proof);assert.equal(ev.schema,'pair-rc3-native-build-receipt/v1');assert.equal(ev.pair,m.pair);assert.equal(ev.normalPrepare,true);assert.equal(ev.upstreamBuildGates,10)
const add=(name,bytes)=>{const p=join(r,name);assert(!existsSync(p)&&!m.files[name]&&!m.links[name]);mkdirSync(dirname(p),{recursive:true});assert.equal(realpathSync(dirname(p)),dirname(p));writeFileSync(p,bytes,{flag:'wx'});m.files[name]={size:bytes.length,sha256:sha(bytes),mode:statSync(p).mode&0o777}}
const sbom={bomFormat:'CycloneDX',specVersion:'1.6',version:1,metadata:{component:{type:'application',name:'PAIR',version:id.packageVersion},properties:[{name:'pair:source.commit',value:m.pair},{name:'pair:scope',value:'Native RC3 candidate inventory; independent full distribution licensing and enterprise review still required'}]},components:[]}
for(const pkg of m.packages){
 const path='upstream/'+pkg.path+'/package.json',p=join(r,path),st=lstatSync(p)
 assert(st.isFile()&&!st.isSymbolicLink()&&realpathSync(p)===p)
 const b=readFileSync(p),j=JSON.parse(b);assert.equal(j.name,pkg.name);assert.equal(j.version,pkg.version);assert.equal(sha(b),m.files[path].sha256)
 // Record PHYSICAL notice paths from this exact build for downstream MPL review.
 const base=path.slice(0,-'package.json'.length)
 const notices=/^@deepseek-ai\/libreoffice-kit(?:-|$)/.test(pkg.name)?Object.keys(m.files).filter(k=>k.startsWith(base)&&!k.slice(base.length).includes('node_modules/')&&/\/(?:licen[cs]e|notic[e]|copying|third[-_ ]party)[^/]*$/iu.test(k)).sort():[]
 sbom.components.push({type:'library',name:pkg.name,version:pkg.version,'bom-ref':path,hashes:[{alg:'SHA-256',content:sha(b)}],...(pkg.license?{licenses:[{license:{name:pkg.license}}]}:{}),...(notices.length?{properties:[{name:'pair:license.notice.paths',value:JSON.stringify(notices)}]}:{})})
}
for(const row of m.profileStandardBundles.packages)sbom.components.push({type:'application',name:row.name,version:row.version,'bom-ref':row.archive,hashes:[{alg:'SHA-256',content:row.sha256}],properties:[{name:'pair:sealed-member-roster',value:row.memberRoster},{name:'pair:scope',value:'Embedded exact package archive; not a baked runtime owner'}]})
await appendWindowsDocumentSbom(r,m,sbom)
windowsNode(r,m,nodeDir,nodeProof)
sbom.components.push({type:'application',name:'Node.js',version:m.node,'bom-ref':'bin/node.exe',hashes:[{alg:'SHA-256',content:m.files['bin/node.exe'].sha256}],properties:[{name:'pair:license',value:'NODE-LICENSE.txt'},{name:'pair:signature-evidence',value:'NODE-PROVENANCE.json'}]})
add('release-info/source-identity.json',encode(id));add('release-info/build-receipt.json',proof);add('release-info/runtime-sbom.json',encode(sbom))
m.logicalBytes=Object.values(m.files).reduce((sum,x)=>sum+x.size,0)
writeFileSync(manifest,encode(m));verify()
writeFileSync(identityOut,encode(id),{flag:'wx'})
console.log(JSON.stringify({pair:m.pair,scope:m.platformScope,releaseQualified:false,manifestSha256:sha(readFileSync(manifest))}))
