// Source-level check of the exact UI formatter only. No launch, no grant.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const source=await readFile(new URL('../client/index.js',import.meta.url),'utf8')
const start=source.indexOf('  function externalConfig(x){'),end=source.indexOf('  function ExternalGrant(',start)
assert(start>=0&&end>start)
const parse=Function('issue',source.slice(start,end)+'\nreturn externalConfig;')(code=>Object.assign(new Error(code),{code}))
const root='D:\\PAIR 示例\\current'
const win={command:root+'\\native\\document-processing\\dependencies\\python\\python.exe',
 args:[root+'\\upstream\\.pair-plugins\\kb-lite\\runtime\\win_external_stdio.py','C:\\Users\\Synthetic\\AppData\\Local\\PAIR\\data\\profile\\pair-kb-lite\\pair-kb-invite-'+'a'.repeat(32)+'.json']}
const mac={command:'/approved/node',args:['/approved/plugin/scripts/lite-mcp-connect.mjs','/private/tmp/pair-kc-mcp-Aabbcd/pair-kb-mcp.json']}
test('the normal fixed Windows and existing Mac command configurations can be displayed',()=>{
 assert.deepEqual(parse(win),win);assert.deepEqual(parse(mac),mac)
})
test('the existing display validator still refuses unrelated or nonlocal configurations',()=>{
 for(const config of [
  {...win,command:'C:\\Other\\python.exe'},
  {...win,args:['D:\\Other\\upstream\\.pair-plugins\\kb-lite\\runtime\\win_external_stdio.py',win.args[1]]},
  {...win,args:[win.args[0],'C:\\Other\\invite.json']},
  {...win,args:[win.args[0],'\\\\server\\share\\profile\\pair-kb-lite\\pair-kb-invite-'+'a'.repeat(32)+'.json']},
  {...win,args:[win.args[0]]}, {...win,args:[win.args[0],win.args[1],'extra']}
 ])assert.throws(()=>parse(config),{code:'INVALID_RESPONSE'})
})
