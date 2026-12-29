// Minimal synthetic test archive generator; no extraction, real secrets or
// production package. USTAR regular file/PAX headers only.
import {gzipSync} from 'node:zlib'
export function syntheticTar(entries){
 const parts=[]
 for(const {name,data='',type='0'} of entries){
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(data),h=Buffer.alloc(512)
  h.write(name,0,100,'utf8');h.write('0000644\0',100);h.write('0000000\0',108);h.write('0000000\0',116)
  h.write(bytes.length.toString(8).padStart(11,'0')+'\0',124);h.write('00000000000\0',136);h.fill(32,148,156)
  h.write(type,156);h.write('ustar\0',257);h.write('00',263)
  h.write(h.reduce((sum,n)=>sum+n,0).toString(8).padStart(6,'0')+'\0 ',148)
  parts.push(h,bytes,Buffer.alloc((512-bytes.length%512)%512))
 }
 parts.push(Buffer.alloc(1024));return gzipSync(Buffer.concat(parts))
}
export const fixtureArchive=(name,version='0.1.0',members=[])=>syntheticTar([
 {name:'package/package.json',data:JSON.stringify({name,version,dsh:{bundle:{patch:'./cordis.patch.yml'}}})},
 {name:'package/cordis.patch.yml',data:'[]\n'},...members,
])
