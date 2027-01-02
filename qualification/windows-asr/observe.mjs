import {registerHooks,createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {ServerResponse} from 'node:http'
const root=process.env.PAIR_ASR_ROOT
if(!root)throw Error('missing isolated root')
const alias={
 '@deepseek-ai/schemastery':'vendor/dsh/vendor/schemastery/src/index.ts',
 '@deepseek-ai/cosmokit':'vendor/dsh/vendor/cosmokit/src/index.ts',
 '@deepseek-ai/dsh-timeout':'vendor/dsh/packages/util/timeout/src/index.ts',
 '@deepseek-ai/dsh-experimental-speech-to-text/wave':'vendor/dsh/packages/experimental/speech-to-text/src/wave.ts',
}
registerHooks({resolve(spec,ctx,next){return alias[spec]?{url:pathToFileURL(resolve(root,alias[spec])).href,shortCircuit:true}:next(spec,ctx)}})
const req=createRequire(pathToFileURL(resolve(root,'package.json')))
const sherpa=req('sherpa-onnx-node')
let pending=null
const vad=sherpa.Vad.prototype, rec=sherpa.OfflineRecognizer.prototype
for(const [obj,key] of [[vad,'front'],[rec,'getResult']])if(typeof obj[key]!=='function')throw Error('unobservable native VAD/recognition')
const front=vad.front, result=rec.getResult
vad.front=function(...args){const value=front.apply(this,args); if(pending!==null)throw Error('native segment observer out of order');pending={start:value.start,count:value.samples.length};return value}
rec.getResult=function(...args){const value=result.apply(this,args);if(pending===null)throw Error('native result without segment');process.stderr.write('PAIR_Q_ASR_SEG '+JSON.stringify({...pending,text:value.text})+'\n');pending=null;return value}

// Ordered stderr barrier from the actual HTTP server response completion, after
// all synchronous native front/result observations for that request.
let completed=0
const end=ServerResponse.prototype.end
ServerResponse.prototype.end=function(...args){
 if(pending!==null)throw Error('unfinished native VAD observation at response boundary')
 process.stderr.write('PAIR_Q_ASR_END '+JSON.stringify({request:++completed})+'\n')
 return end.apply(this,args)
}
