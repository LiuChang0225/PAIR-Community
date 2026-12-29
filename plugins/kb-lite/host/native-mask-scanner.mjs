// RC1 moved the original credential scanner to a shared official utility.
// Qualify both exact source and the actual compiled export before enabling any
// native message/WikiSkill capture. Do not keep mutable text in a module cache.
import {createHash} from 'node:crypto'
import {readFile,realpath,lstat} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const pins=Object.freeze({
 'package.json':'2d0d43fa4d0c2b5093e08b173d27c28831dca96131156520276786b50909b3a8',
 'src/index.ts':'c9d23ad899165ca33658d2231dcece35b6d7fe1167c93490a1f7833e1fcf11d8',
 'src/credential-formats.ts':'79c98c1c28030dccc6d26c179b9959a3ffd7fc33cc36733d5799df0824a7642c',
 'src/credential-scanner.ts':'95d006a63ce81a66896d4b50fb2b7727837a912e11e7281b3d8e60b30e13cf1f',
 'src/format-tables.ts':'ab70f20da34381df476b122fbd971b0d90e877bce37a18220a0bac0009a39cb9',
 'lib/index.js':'85905b6ea6cad058ac626fa7c3b5d964b47c80e6665ee0eeff7183c64c6bd302'
})
export async function loadQualifiedNativeMaskScanner(nativeModuleRoot){
 try{
  const dir=resolve(nativeModuleRoot,'../../packages/util/text-secrets')
  if(await realpath(dir)!==dir)return null
  for(const [name,hash] of Object.entries(pins)){
   const p=join(dir,name)
   if(!(await lstat(p)).isFile()||await realpath(p)!==p||createHash('sha256').update(await readFile(p)).digest('hex')!==hash)return null
  }
  const {CredentialScanner}=await import(pathToFileURL(join(dir,'lib/index.js')).href)
  if(typeof CredentialScanner!=='function')return null
  const scan=text=>!!new CredentialScanner().find(text,0)
  if(scan('Synthetic engineering example.')||!scan('sk-'+'X'.repeat(24)+'0'))return null
  return scan
 }catch{return null}
}
