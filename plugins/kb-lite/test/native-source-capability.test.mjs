import test from 'node:test'
import assert from 'node:assert/strict'
import * as boot from '../host/native-bootstrap.mjs'

test('native source eligibility uses current live owner; ordinary original approval needs no model vision and polls do not query provider',async()=>{
  assert.equal(typeof boot.nativeSourceCapabilities,'function')
  const a={model:{current:()=>({provider:'current',model:'selected'})}}
  const scope={session:'s'}
  let modelQueries=0,eligible=true
  const services={attachments:{saveFile(){},fileHostPath(){},saveImage(){},imageLimits:{mediaTypes:['image/png']}},fs:{processPathFromHostPath(){}},officeKit:{renderImages(){}},llm:{async resolveModelInfo(){modelQueries++;return {inputModalities:['text']}}}}
  const ctx={get:k=>services[k]},authority={currentEligibleAgent:()=>eligible?a:null}
  const active=(s,actual)=>s===scope&&actual===a
  const config={ctx,authority,scope,active,docVersions:[]}
  assert.deepEqual(await boot.nativeSourceCapabilities(config),{original:true,images:false,documentPages:false})
  assert.deepEqual(await boot.nativeSourceCapabilities({...config,docVersions:[{docId:'d',versionId:'v',parseState:'failed'}]}),{original:true,images:false,documentPages:false})
  assert.equal(modelQueries,0)
  eligible=false;assert.deepEqual(await boot.nativeSourceCapabilities(config),{original:false,images:false,documentPages:false})
  eligible=true;delete services.fs;services.llm.resolveModelInfo=async()=>({inputModalities:['image']})
  assert.deepEqual(await boot.nativeSourceCapabilities({...config,docVersions:[{docId:'d',versionId:'v',format:'pdf',parseState:'failed',visualCoverage:{kind:'document-pages',availableAnchorCount:1}}]}),{original:false,images:true,documentPages:true})
})
