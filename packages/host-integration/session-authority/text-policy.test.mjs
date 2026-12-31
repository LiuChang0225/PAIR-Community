import {test} from 'node:test'
import assert from 'node:assert/strict'
import {isGeneralProviderText} from './text-policy.mjs'
test('general user text exact Unicode, not fixture prompts or arbitrary 1 MiB cap',()=>{
 for(const text of ['中文\n日本語 😀','ordinary real request','  ','x'.repeat(1024*1024+1)])assert(isGeneralProviderText(text))
 for(const text of ['',null,42,'a\0b','\ud800','\udc00'])assert(!isGeneralProviderText(text))
})
