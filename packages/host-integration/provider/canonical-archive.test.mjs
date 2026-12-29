import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,realpath} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {canonicalLock} from './canonical-runtime.mjs'
import {canonicalUstarHeader,buildCanonicalArchiveBytes,assertCanonicalArchiveReceipt,canonicalZlib} from './canonical-archive.mjs'
import {standardArchiveMemberRosterBytes} from '../../../apps/pair-web/standard-archive-roster.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const input=await readFile(new URL('./canonical-payload.lock.json',import.meta.url)),payload=JSON.parse(input)
test('new exact payload lock preserves the reviewed file closure and includes the Community, upstream and Pi licenses',()=>{
 assert.equal(sha(input),canonicalLock.archive.payloadLockSha256)
 assert.equal(payload.version,'0.4.0-community.1')
 assert.equal(payload.predecessor.version,'0.4.0-alpha.15')
 assert.equal(payload.predecessor.sha256,'35e8dea3824c0ac5b5e4d40ab0520195dbdf9634acf346abcfa43c9aeb3d73b9')
 assert.equal(payload.members.length,18427);assert.equal(payload.members.reduce((a,r)=>a+r[2],0),113693280)
 assert.equal(payload.members.filter(r=>r[1]===0o755).length,7);assert.equal(payload.omittedStageMembers.length,9)
 for(const [name,pin] of Object.entries(canonicalLock.output))assert.equal(payload.members.find(row=>row[0]===name)[3],pin)
 assert.equal(canonicalLock.archive.zlib,canonicalZlib)
 assert.equal(canonicalLock.archive.sha256,'35cf13dbb93dc772d687fc06b31ef6c0b760cc19b3115a8be8e98ebb82bd0e82')
})
test('canonical USTAR handles reviewed long names and fixed mode/order without platform paths',()=>{
 const name='package/'+payload.members.reduce((a,r)=>r[0].length>a.length?r[0]:a,'')
 assert(name.length>100)
 const header=canonicalUstarHeader(name,3,0o755)
 assert.equal(header.subarray(100,108).toString('ascii'),'0000755\0')
 assert.equal(header.subarray(136,148).toString('ascii'),'00000000000\0')
 const field=(start,stop)=>header.subarray(start,stop).toString('utf8').replace(/\0.*$/s,'')
 assert.equal(field(345,500)+'/'+field(0,100),name)
 assert.throws(()=>canonicalUstarHeader('package/../evil',1,0o644))
 assert.throws(()=>canonicalUstarHeader('package/file',1,0o777))
 const manifest=Buffer.from(JSON.stringify({name:'@pair/llm-provider-canonical',version:'0.4.0-community.1',dsh:{bundle:{patch:'./cordis.patch.yml'}}}))
 const file=(name,bytes,mode)=>[canonicalUstarHeader(name,bytes.length,mode),bytes,Buffer.alloc((512-bytes.length%512)%512)]
 const raw=gzipSync(Buffer.concat([...file('package/package.json',manifest,0o644),...file('package/cordis.patch.yml',Buffer.from('[]\n'),0o644),...file(name,Buffer.from('abc'),0o755),Buffer.alloc(1024)]),{level:9})
 raw[9]=255
 const hash=sha(raw)
 const roster=JSON.parse(standardArchiveMemberRosterBytes({archiveBytes:raw,expectedName:'@pair/llm-provider-canonical',expectedVersion:'0.4.0-community.1',expectedArchiveSha256:hash}))
 assert.deepEqual(roster.files[name.slice(8)],{size:3,sha256:sha(Buffer.from('abc'))})
})
test('the single canonical archive pin never accepts the failed historical Windows digest',()=>{
 const pin=canonicalLock.archive;assertCanonicalArchiveReceipt(pin,pin)
 assert.throws(()=>assertCanonicalArchiveReceipt({...pin,sha256:'3e92e86927a00148f74cd8f08820f7f31a51ae019f8d7d1f40d0a83b0768f4d3'},pin),/identity differs/)
})
const stage=process.env.PAIR_CANONICAL_PACK_VERIFY_STAGE
test('actual separately staged native Provider contents reproduce the single exact portable archive',{skip:!stage},async()=>{
 const expected=canonicalLock.archive
 const actual=await buildCanonicalArchiveBytes({stage:await realpath(stage),lockBytes:input,expected})
 assertCanonicalArchiveReceipt(actual.receipt,expected)
 assert.equal(sha(actual.archiveBytes),expected.sha256);assert.equal(actual.archiveBytes[9],255)
})
