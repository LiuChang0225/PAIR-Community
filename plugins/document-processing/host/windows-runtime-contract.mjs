// Windows internal-candidate contract. These pins identify the full 927-file
// W0 stage independently verified on a native runner. No program acquires a
// dependency, changes policy, or treats this descriptor as a publisher signature.
import {createHash} from 'node:crypto'

export const WIN_PY_PREFIX='dependencies/python/'
export const WIN_PY=WIN_PY_PREFIX+'python.exe'
export const WIN_SITE=WIN_PY_PREFIX+'Lib/site-packages'
export const WIN_PTH='python314.zip\n.\nLib/site-packages\n'
export const W0_PTH='python314.zip\n.\nsite-packages\n'
export const WIN_KIND='PAIR-native-document-processing-Windows-internal-candidate'
export const WIN_W0_LOCK='15097d47763485a9e4d67584ab1810500e94fbbb361d4366c51b8a23c327ef2e'
export const WIN_W0_ROSTER='56e390b0e8c385aee635bd7fe29b9af5c8c40066506edad5e4c1079f273aeea8'
export const WIN_PAYLOAD_ROSTER='c00ab24b4d5c8e77b7a9bed8265ba9ba8c6bc83b3395791f05986b4907e8f10d'
export const WIN_DISTS=Object.freeze({'et-xmlfile':'2.0.0',lxml:'6.2.1',openpyxl:'3.1.5',pillow:'13.0.0',pypdf:'7.2.0','python-docx':'1.2.0','python-pptx':'1.0.2',pyyaml:'6.0.3','typing-extensions':'4.16.0',xlsxwriter:'3.3.7'})
export const WIN_SIGNED=Object.freeze({
 'python.exe':Object.freeze({sha256:'fc50e7da042c5afdf66de615ddeb8aeea12bbfe098edd81b82340dbd9d8d0da6',size:106208}),
 'python3.dll':Object.freeze({sha256:'8077ff03aeee45e0c74e27be7444d5daab05912072446cd6a574fc7b95d81243',size:73952}),
 'python314.dll':Object.freeze({sha256:'b197419fe856549a3615d2040de386aca089b8c4a76905079dd2fed2bad528b4',size:6824160}),
})
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
const bytes=x=>Buffer.from(JSON.stringify(x,null,2)+'\n','utf8')
export function windowsDocumentMetadata(){
 const stock={desktopVersion:'PAIR-0.4.0-rc.1-windows-internal-document-runtime',platform:'win32',arch:'x64',python:'3.14.11',pythonPackages:WIN_DISTS,payloadDigest:WIN_PAYLOAD_ROSTER}
 const stockBytes=bytes(stock),descriptor={
  schema:1,kind:WIN_KIND,platform:'win32',arch:'x64',releaseQualified:false,
  python:{relativeExecutable:WIN_PY,version:stock.python,...WIN_SIGNED['python.exe']},sitePackages:WIN_SITE,
  dependencies:WIN_DISTS,runtimeJsonSha256:sha256(stockBytes),payload:{memberCount:927,logicalBytes:55757074,rosterSha256:WIN_PAYLOAD_ROSTER},
  source:{qualificationCommit:'24d51af771677f1f431e4a97a9a2c6969cec8391',lockSha256:WIN_W0_LOCK,stageRosterSha256:WIN_W0_ROSTER,
   archiveSha256:'52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964',expectedSigner:'Python Software Foundation',signatureFiles:Object.keys(WIN_SIGNED)}}
 const descriptorBytes=bytes(descriptor)
 return {stock,stockBytes,descriptor,descriptorBytes,manifestSha256:sha256(descriptorBytes)}
}
