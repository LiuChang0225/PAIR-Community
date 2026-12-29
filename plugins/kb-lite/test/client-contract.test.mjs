import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
// Original 816ffb4 tested the single Wiki demo face. Its end-to-end slot assertions
// were superseded by the actual native Lite client fixture. Preserve the offline
// embedding and package identity assertions at product scope.
test('packaged product uses native Lite module ID and opaque sandbox for authorized graph',async()=>{
 const code=await readFile(new URL('../client/index.js',import.meta.url),'utf8')
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
 assert.equal(pkg.name,'@pair/kb-lite')
 assert.match(code,/id:\s*['"]@pair\/kb-lite['"]/)
 assert.match(code,/sandbox:'allow-scripts'/)
 assert.doesNotMatch(code,/sandbox:['"][^"']*allow-same-origin/)
 assert.equal(pkg.exports['.'],'./host/pair-native-plugin.mjs')
 assert.equal(pkg.exports['./prototype'],undefined)
 assert.ok(!pkg.files.includes('host'))
 assert.ok(!pkg.files.includes('host/cordis.mjs'))
})
