// Entrypoint of the independent profile package only. The approved original
// Skill Center still implements the service, UI, permissions and installation.
// Its frontend references the original loopback /pair/connectors/<file> URLs.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Service } from '@deepseek-ai/cordis'
import PairSkillCenter from './lib/index.js'
export * from './lib/index.js'
const root=new URL('./artwork/',import.meta.url)
const catalog=JSON.parse(readFileSync(new URL('sources.json',root),'utf8'))
const mimes={png:'image/png',svg:'image/svg+xml',ico:'image/vnd.microsoft.icon'}
export default class ProfileSkillCenter extends PairSkillCenter {
  async [Service.init]() {
    await super[Service.init]()
    const marks=new Map()
    for(const entry of catalog.assets){
      if(!/^[a-z0-9-]+\.(png|svg|ico)$/.test(entry.file)||marks.has('/pair/connectors/'+entry.file))throw Error('Invalid bundled connector artwork roster')
      const bytes=readFileSync(new URL(entry.file,root))
      if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Connector artwork is inconsistent with the bundled roster')
      marks.set('/pair/connectors/'+entry.file,{bytes,type:mimes[entry.file.split('.').pop()],etag:'"'+entry.sha256+'"'})
    }
    // Feature metadata only, no local paths, arbitrary file reads, login or
    // external fetch. The general PAIR /pair route is intentionally not claimed.
    this.ctx.effect(()=>this.ctx.webServer.register({kind:'prefix',path:'/pair/connectors',auth:'anonymous',handler(req,res){
      const file=marks.get((req.url||'').split('?',1)[0])
      if(!file){res.writeHead(404);res.end();return}
      if(req.method!=='HEAD'&&req.method!=='GET'){res.writeHead(405,{allow:'GET, HEAD'});res.end();return}
      const headers={'cache-control':'public, max-age=0, must-revalidate','x-content-type-options':'nosniff','content-type':file.type,etag:file.etag}
      if(req.headers['if-none-match']===file.etag){res.writeHead(304,headers);res.end();return}
      res.writeHead(200,{...headers,'content-length':file.bytes.byteLength});res.end(req.method==='HEAD'?undefined:file.bytes)
    }}),'skill-center: reviewed local connector artwork')
  }
}
