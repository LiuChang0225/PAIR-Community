import React,{useEffect,useId,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ProviderHealth} from './ProviderHealth.jsx';
import {SharedAzureWorkspace} from './SharedAzureWorkspace.jsx';
import {OwnedRouteEditor} from './OwnedRouteEditor.jsx';
import {ProviderMark} from './ProviderMark.jsx';
import {surfaceStyles} from './compact-styles.mjs';

export const providers=Object.freeze({'github-copilot':'GitHub Copilot',azure:'Azure OpenAI','qwen-bailian':'Qwen AI / 百炼','opencode-go':'OpenCode Go'});
export function createSurfaceStore(){
 const subs=new Set(),mounted=new Map();let snapshot={active:null,visible:[]};
 const publish=next=>{snapshot=next;for(const fn of subs)fn();};
 return {get:()=>snapshot,subscribe:fn=>{subs.add(fn);return()=>subs.delete(fn);},
  open(key){if(snapshot.active&&snapshot.active!==key)return false;publish({...snapshot,active:key});return true;},
  close(key){if(snapshot.active===key)publish({...snapshot,active:null});},
  registerCard(id){mounted.set(id,(mounted.get(id)??0)+1);publish({...snapshot,visible:[...mounted.keys()]});return ()=>{const n=mounted.get(id)-1;if(n>0)mounted.set(id,n);else mounted.delete(id);publish({...snapshot,visible:[...mounted.keys()]});};}};
}
export function SettingsSurface({ops,loc,store,at,provider,form,setNativeKey,discoverModels}){
 const lang=useSyncExternalStore(cb=>loc.subscribe(cb),()=>loc.getSnapshot().active),zh=lang.startsWith('zh');
 const state=useSyncExternalStore(store.subscribe,store.get);
 const raw=provider?.provider,id=typeof raw==='string'&&raw.startsWith('pair-')?raw.slice(5):'',card=at==='card';
 const owner=card?'card:'+id:'footer',own=state.active===owner,externalBusy=!!state.active&&!own;
 const [route,setRoute]=useState(null),[aux,setAux]=useState(null),[showExtra,setExtra]=useState(false),[healthEpoch,setHealthEpoch]=useState(0);
 const uid=useId(),top=useRef(null),primary=useRef(null),listButtons=useRef(new Map()),restore=useRef(null),auxButton=useRef(null),healthButton=useRef(null),healthContainer=useRef(null),healthStale=useRef(false);
 useEffect(()=>{if(card&&Object.hasOwn(providers,id))return store.registerCard(id);},[store,card,id]);
 useEffect(()=>()=>store.close(owner),[store,owner]);
 const cfg=useSyncExternalStore(cb=>form.subscribe(cb),()=>form.getSnapshot());
 const missing=Object.keys(providers).filter(key=>!state.visible.includes(key));
 const shown=missing.filter(key=>key!=='opencode-go'||showExtra||!!cfg.value?.providers?.[key]);
 const later=missing.includes('opencode-go')&&!shown.includes('opencode-go');
 // All focus targets are owned by this slot. Never mutate host settings chrome or its selected route.
 useLayoutEffect(()=>{let t=restore.current;if(t){restore.current=null;t()?.focus();}else if(own)top.current?.focus();},[own,route,aux,showExtra]);
 if(card&&!Object.hasOwn(providers,id)||!card&&!own&&!missing.length)return null;
 function enter(){if(store.open(owner)){setAux(null);setExtra(false);setRoute(card?id:null);}}
 function select(key){setRoute(key);setAux(null);}
 function back(){if(!card&&route){const old=route;setRoute(null);setAux(null);restore.current=()=>listButtons.current.get(old);}
   else{setAux(null);setRoute(null);restore.current=()=>primary.current;store.close(owner);}}
 function openAux(name,el){auxButton.current=el;setAux(name);}
 function openAzureFromHealth(el){healthStale.current=false;healthButton.current=el;setAux('health-azure');}
 function closeAux(){if(aux==='health-azure'){if(healthStale.current){healthStale.current=false;setHealthEpoch(n=>n+1);restore.current=()=>healthContainer.current?.querySelector('button:not(:disabled)');}
   else restore.current=()=>healthButton.current;setAux('health');}
   else{setAux(null);restore.current=()=>auxButton.current;}}
 const activeAux=(aux==='azure'||aux==='health-azure')?'Azure CLI / Entra':zh?'账户与连接':'Account & connection';
 return <section className="pair-provider-studio-entry ps" aria-label={zh?'PAIR 模型插件':'PAIR model add-on'}><style>{surfaceStyles}</style>
 {!own?<button className="ps-launch" type="button" ref={primary} disabled={externalBusy} onClick={enter} aria-expanded="false" >
 {card?(zh?'配置此 PAIR 路由':'Configure PAIR route'):(zh?'配置 PAIR 提供商':'Configure PAIR providers')}<span aria-hidden="true">›</span></button>:
 <div id={uid} className="ps-surface">{!route?<><div className="ps-heading"><div><h3 ref={top} tabIndex="-1">{zh?'PAIR 提供商':'PAIR providers'}</h3><p>{zh?'这里的设置只影响 PAIR 插件。':'Settings here apply only to the PAIR add-on.'}</p></div><button className="ps-control" type="button" onClick={back}>{zh?'收起':'Close'}</button></div>
 {shown.map(key=>{const cfgRoute=cfg.value?.providers?.[key],n=Array.isArray(cfgRoute?.models)?cfgRoute.models.length:0;return <div className="ps-provider-row" key={key}><ProviderMark id={key}/><div className="ps-identity"><strong>{key==='qwen-bailian'&&!zh?'Qwen AI / Bailian':providers[key]}</strong><small>{key==='azure'?'Azure CLI / Entra ID':key==='github-copilot'?'GitHub OAuth':'API Key'}</small></div><span className="ps-meta">{cfg.status!=='ready'?'—':n?(zh?n+' 个模型':n+' models'):(zh?'未添加模型':'No models')}</span><button type="button" className="ps-control" ref={el=>{if(el)listButtons.current.set(key,el);else listButtons.current.delete(key);}} aria-label={(zh?'配置 ':'Configure ')+providers[key]} onClick={()=>select(key)}>{zh?'配置':'Configure'}</button></div>;})}
 {later&&<button className="ps-launch" type="button" onClick={()=>{restore.current=()=>listButtons.current.get('opencode-go');setExtra(true);}}>{zh?'＋ 添加提供商':'＋ Add provider'}</button>}
 </>:<><div className="ps-focus-title" ref={top} tabIndex="-1">{zh?'模型设置':'Model settings'} · {providers[route]}{aux?' / '+activeAux:''}</div>
 <div hidden={!!aux}><OwnedRouteEditor form={form} lang={lang} provider={route} compact mark={<ProviderMark id={route}/>} onClose={back} setNativeKey={setNativeKey} discoverModels={discoverModels} openAzure={el=>openAux('azure',el)} openHealth={el=>openAux('health',el)}/></div>
 {(aux==='azure'||aux==='health-azure')&&<SharedAzureWorkspace ops={ops} form={form} lang={lang} onAuthorityChange={()=>{healthStale.current=true;}} onClose={closeAux}/>}
 {(aux==='health'||aux==='health-azure')&&<div ref={healthContainer} hidden={aux==='health-azure'}><ProviderHealth key={healthEpoch} ops={ops} lang={lang} initialProvider={route} lockedProvider compact openAzure={route==='azure'?openAzureFromHealth:undefined} onClose={closeAux}/></div>}
 </>}</div>}
 </section>;
}
