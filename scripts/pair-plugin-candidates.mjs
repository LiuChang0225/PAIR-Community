// Local-only inspection of exact historic candidate bytes, not install/update or publisher.
import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, realpath, readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, basename, join } from 'node:path'
const root=fileURLToPath(new URL('../',import.meta.url))
export async function verifyArtifact(row, path) {
  if(!row || !Number.isSafeInteger(row.bytes) || row.bytes < 1 || !/^[a-f0-9]{64}$/.test(row.sha256)) throw Error('Invalid exact artifact pin')
  path=resolve(path)
  if(basename(path)!==row.archive) throw Error('Archive name differs from exact candidate')
  const meta=await lstat(path)
  if(!meta.isFile() || meta.isSymbolicLink() || await realpath(path)!==path) throw Error('Expected physical regular archive')
  if(meta.size!==row.bytes) throw Error('Archive byte count differs from exact candidate')
  const hash=createHash('sha256')
  let bytes=0
  for await(const chunk of createReadStream(path)){hash.update(chunk);bytes+=chunk.length}
  if(bytes!==row.bytes || !timingSafeEqual(hash.digest(),Buffer.from(row.sha256,'hex'))) throw Error('Archive digest differs from exact candidate')
  return {id:row.id,name:row.name,version:row.version,bytes,sha256:row.sha256,scope:row.scope}
}
async function main() {
  const [verb,id,path,...extra]=process.argv.slice(2)
  const roster=JSON.parse(await readFile(join(root,'distribution/cordis/reviewed-candidates.json'),'utf8'))
  if(roster.schema!=='pair.plugin-candidates/v1') throw Error('Unknown historical candidate roster')
  if(verb==='list'&&!id){console.log(JSON.stringify(roster,null,2));return}
  if(verb==='verify'&&id&&path&&!extra.length) {
    const row=roster.components.find(x=>x.id===id)
    if(!row) throw Error('Unknown component ID')
    console.log(JSON.stringify(await verifyArtifact(row,path),null,2));return
  }
  throw Error('Usage: pair-plugin-candidates.mjs list | verify COMPONENT EXACT_ARCHIVE')
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) await main()
