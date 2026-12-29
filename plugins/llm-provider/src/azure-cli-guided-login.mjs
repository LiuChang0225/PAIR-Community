// An opt-in, local-owner authentication helper. Azure CLI owns all interactive
// authentication and cache operations. This module neither binds a PAIR account
// nor reads credentials. The calling remote is responsible for owner authority.
import {spawn,execFile} from 'node:child_process';
import {win32} from 'node:path';
import {AzureCliAuth,classifyAzureCliFailure} from './dsh-azure-native.mjs';

const deviceURL='https://microsoft.com/devicelogin';
const methods=new Set(['browser','device']);
const timeout=5*60*1000;
const limit=8192;
const windowsRoot=()=>process.env.SystemRoot||process.env.SYSTEMROOT||'C:\\Windows';

// Windows az is commonly a .cmd batch entry point, requiring cmd.exe. Use only
// fixed literals, never interpolate configuration or account data into a shell.
// Preserve Azure CLI's default WAM/browser and subscription-picker behavior.
export function azureCliLoginInvocation(method,platform=process.platform) {
  if(!methods.has(method))throw Error('PAIR_AZURE_CLI_LOGIN_MODE_INVALID');
  const args=['login',...(method==='device'?['--use-device-code']:[]),'--output','none'];
  return platform==='win32'
    ? {file:win32.join(windowsRoot(),'System32','cmd.exe'),args:['/d','/s','/c','az '+args.join(' ')],cwd:windowsRoot(),detached:false}
    : {file:'az',args,cwd:'/bin',detached:true};
}

// Manage only the process tree created by this invocation, never other CLI
// logins or a browser/WAM owned by the system. Stop the child, not the user.
function terminateOwned(child,detached) {
  if(child.exitCode!==null||child.signalCode!==null||!Number.isSafeInteger(child.pid)||child.pid<=0)return;
  if(process.platform==='win32'){
    execFile(win32.join(windowsRoot(),'System32','taskkill.exe'),['/pid',String(child.pid),'/T','/F'],
      {windowsHide:true,timeout:5000},error=>{if(error&&child.exitCode===null&&child.signalCode===null)child.kill();});
  } else if(detached){
    try{process.kill(-child.pid,'SIGKILL');}catch(error){if(error?.code!=='ESRCH')child.kill('SIGKILL');}
  } else child.kill('SIGKILL');
}
function redactLine(line){
  // Device codes are intentionally returned ONLY via the owner-only signin
  // stream. Use a literal official URL and a strict format; never echo stdout.
  const prompt=/To sign in, use a web browser to open the page https:\/\/(?:www\.)?microsoft\.com\/devicelogin and enter the code ([A-Z0-9-]{4,18}) to authenticate\.?/u.exec(line);
  if(prompt)return {kind:'device',provider:'azure',label:'Azure OpenAI',url:deviceURL,code:prompt[1]};
}
function terminalRequired(line){
  return /Select a subscription and tenant|EOF when reading a line|input\(\).*EOF|requires an interactive terminal/i.test(line);
}
function failReason(line){
  if(terminalRequired(line))return 'manual-login-required';
  if(classifyAzureCliFailure({message:line})==='reauth-required')return 'reauth-required';
  if(/\bAADSTS5300[0-9]\b/i.test(line))return 'organization-policy-rejected';
  if(/User cancelled the Accounts Control Operation|\baccess_denied\b|\bauthentication_cancelled\b/i.test(line))return 'authentication-rejected';
  return undefined;
}

// Bounded process transport. Separate stream buffers, drain all output, and
// forward only allowlisted fields (device code, coarse reason). If the newer CLI
// asks for subscription selection in an interactive terminal, stop the login
// and ask the user to run the unchanged official command; never select for them,
// feed their input, or alter CLI broker/picker settings.
export function runAzureCliLogin(method,{signal,onDevice=()=>{},spawnChild=spawn,terminate=terminateOwned}={}){
  return new Promise(resolve=>{
    if(signal?.aborted)return resolve({status:'cancelled'});
    let invocation;
    try {invocation=azureCliLoginInvocation(method);}catch{return resolve({status:'failed',reason:'unavailable'});}
    let child;
    try{child=spawnChild(invocation.file,invocation.args,{cwd:invocation.cwd,detached:invocation.detached,
      stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});}
    catch{return resolve({status:'failed',reason:'unavailable'});}
    let settled=false,diagnostic,displayed=false;
    const finish=result=>{
      if(settled)return;
      settled=true;
      signal?.removeEventListener('abort',abort);
      resolve(result);
    };
    const stop=result=>{
      if(settled)return;
      // Settle before invoking termination, since a test process may signal
      // exit synchronously. Late output is ignored and continually drained.
      finish(result);
      try{terminate(child,invocation.detached);}catch{/* no unrelated kill or secret diagnostics */}
    };
    const abort=()=>stop({status:'cancelled'});
    signal?.addEventListener('abort',abort,{once:true});
    const inspect=part=>{
      if(settled)return;
      const reason=failReason(part);
      if(reason)diagnostic=reason;
      if(reason==='manual-login-required')return stop({status:'failed',reason});
      if(!displayed){
        const event=redactLine(part);
        if(event){displayed=true;try{onDevice(event);}catch{stop({status:'failed',reason:'unavailable'});}}
      }
    };
    for(const stream of [child.stdout,child.stderr]){
      if(!stream)continue;
      stream.setEncoding('utf8');
      let tail='';
      stream.on('data',chunk=>{
        if(settled)return;
        const parts=(tail+chunk).split(/[\r\n]/u);
        tail=parts.pop().slice(-limit);
        for(const part of parts)inspect(part.slice(0,limit));
        // A CLI prompt can omit its terminating newline.
        if(terminalRequired(tail))inspect(tail);
      });
      stream.on('end',()=>inspect(tail));
      stream.on('error',()=>stop({status:'failed',reason:'unavailable'}));
    }
    child.once('error',()=>finish({status:'failed',reason:'unavailable'}));
    child.once('close',code=>finish(code===0?{status:'authorized'}:{status:'failed',reason:diagnostic??'unknown-login-result'}));
    if(signal?.aborted)abort();
  });
}

export class AzureCliGuidedLogin {
  constructor({auth=new AzureCliAuth(),runner=runAzureCliLogin,timeoutMs=timeout}={}){
    this.auth=auth;this.runner=runner;this.timeoutMs=timeoutMs;this.active=false;
  }
  async *login(method,request){
    if(!methods.has(method)){yield {kind:'outcome',status:'failed',reason:'unavailable'};return;}
    if(this.active){yield {kind:'outcome',status:'failed',reason:'busy'};return;}
    this.active=true;
    const stop=new AbortController(),deadline=AbortSignal.timeout(this.timeoutMs);
    const signal=AbortSignal.any([stop.signal,deadline,...(request?[request]:[])]);
    let wake=Promise.withResolvers(),pending,result;
    const notify=()=>wake.resolve();
    signal.addEventListener('abort',notify,{once:true});
    const outcome=reason=>({kind:'outcome',status:request?.aborted?'cancelled':'failed',...request?.aborted?{}:{reason}});
    try{
      if(signal.aborted){yield outcome('timeout');return;}
      // Account detection contains no token acquisition. Current cached identity
      // is not automatic consent and may require MFA; permit explicit re-login.
      const probe=await this.auth.probe(signal);
      if(probe.kind==='not-installed'||probe.kind==='unavailable'){
        yield {kind:'outcome',status:'failed',reason:probe.kind};return;
      }
      const task=Promise.resolve().then(()=>this.runner(method,{signal,onDevice:event=>{
        if(signal.aborted||pending)return;
        pending=event;notify();
      }})).then(async reply=>{
        // A successful process exit is necessary but not sufficient. Verify
        // fresh supported account metadata; caller must still confirm binding.
        if(reply.status==='authorized'&&!signal.aborted){
          const verified=await this.auth.probe(signal);
          if(verified.kind!=='ready')return {status:'failed',reason:verified.kind};
          return {status:'authorized',probe:verified};
        }
        return reply;
      }).then(reply=>{result=reply;notify();},()=>{result={status:'failed',reason:'unknown-login-result'};notify();});
      yield {kind:'waiting',method};
      while(!signal.aborted){
        if(pending){const event=pending;pending=undefined;yield event;continue;}
        if(result){yield {kind:'outcome',...result};return;}
        wake=Promise.withResolvers();await wake.promise;
      }
      // The child runner observes abort and terminates its own process. We do
      // not permit a late success to supersede a cancelled/expired request.
      yield outcome('timeout');
      void task;
    }catch{
      yield outcome(deadline.aborted?'timeout':'unavailable');
    }finally{
      stop.abort();
      signal.removeEventListener('abort',notify);
      this.active=false;
    }
  }
}
