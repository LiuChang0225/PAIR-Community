import { once } from 'node:events';
import { request } from 'node:http';
import { connect } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { acceptedStandardSocket } from './standard-owned-socket.ts';

const denied=()=>Error('KNOWLEDGE_STANDARD_091_OWNED_TRANSPORT_DENIED');
type Child=Readonly<{pid:number;port:number;current:()=>boolean;signal:AbortSignal}>;

// No credential is written until lsof observes the accepted server-side socket
// in the same captured child. Request bodies are only the shapes generated
// inside the native Standard client (JSON and native multipart/stream).
export async function exchangeWithStandardChild(child:Child,path:string,init:RequestInit){
  const {pid,port,current}=child;
  if(!Number.isSafeInteger(pid)||pid<=0||!Number.isSafeInteger(port)||port<1024||port>65535||
     !path.startsWith('/api/v1/')||path.includes('#')||path.includes('\\')||
     path.split('?')[0]!.split('/').some(part=>part==='.'||part==='..'))throw denied();
  const method=init.method??'GET';
  if(!['GET','POST','PATCH','PUT','DELETE'].includes(method)||(method==='GET'&&init.body!=null))throw denied();
  const headers=new Headers(init.headers);
  const body=init.body;
  const directBody=typeof body==='string'?Buffer.from(body):body instanceof ArrayBuffer?Buffer.from(body):undefined;
  const stream=body instanceof ReadableStream?body:undefined;
  if(body!=null&&!directBody&&!stream)throw denied();
  if(headers.has('host')||headers.has('upgrade')||headers.has('transfer-encoding'))throw denied();
  if(directBody)headers.set('content-length',String(directBody.length));
  if(stream&&!/^[1-9][0-9]{0,14}$/u.test(headers.get('content-length')??''))throw denied();
  headers.set('connection','close');
  const signal=init.signal?AbortSignal.any([child.signal,init.signal]):child.signal;
  signal.throwIfAborted();
  if(!current())throw denied();
  const socket=connect({host:'127.0.0.1',port,signal});
  socket.on('error',()=>{});
  try{
    await once(socket,'connect',{signal});
    if(!await acceptedStandardSocket(pid,port,socket,signal)||!current()||
      socket.destroyed||!socket.writable||!socket.readable)throw denied();
    signal.throwIfAborted();
    return await new Promise<Response>((resolve,reject)=>{
      const call=request({hostname:'127.0.0.1',port,path,method,headers:Object.fromEntries(headers),
        signal,createConnection:()=>socket},upstream=>{
        try{
          if(!current())throw denied();
          const status=upstream.statusCode??502;
          if(status>=300&&status<400)throw denied();
          const output=new Headers();
          for(const key of ['content-type','content-length','content-disposition','x-pair-read-scope',
            'x-pair-read-kb','x-pair-read-tenant','x-pair-read-expires']){
            const header=upstream.headers[key];
            if(typeof header==='string')output.set(key,header);
          }
          if(status===204||status===205){upstream.resume();resolve(new Response(null,{status,headers:output}));}
          else resolve(new Response(Readable.toWeb(upstream) as ReadableStream<Uint8Array>,{status,headers:output}));
        }catch(error){upstream.destroy();reject(error);}
      });
      call.once('error',reject);
      if(stream){
        const source=Readable.fromWeb(stream as import('node:stream/web').ReadableStream<Uint8Array>);
        void pipeline(source,call,{signal}).catch(reject);
      }else call.end(directBody);
    });
  }catch(error){socket.destroy();throw error;}
}
