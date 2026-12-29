
  const modules=new Map(),instances=new Map();
  window.__ModuleLoader__={load(def){if(def.chunk)modules.set('./'+def.chunk,def);else{modules.set(def.id,def);for(const[k,fn]of Object.entries(def.provides||{}))modules.set(k,{factory:fn})}}};
  // This is a slot fixture, not the PAIR shell. The native Markdown renderer
  // is real. Its unrelated settings-store capability must never be exercised.
  instances.set('@deepseek-ai/dsh-client-store',{createSnapshotStore(){throw Error('unexpected native store use in presentation fixture')}})
  function require(id){if(instances.has(id))return instances.get(id);if(!modules.has(id))throw Error('missing '+id);const x=modules.get(id).factory(require);instances.set(id,x);return x}
  window.mountNativeFace=()=>{const React=require('react'),{createRoot}=require('react-dom/client'),root=createRoot(document.querySelector('#view')), entries=new Map(),origins=[],disposers=[],sources=[];
    let task='alpha',mounted='alpha',screen='main',clock=0,shown=true,focus=null,scopeNow={key:task},tail={number:1,seq:42,id:'answer-one',completed:true},historyRows=1
    const listeners=new Set(),mountListeners=new Set(),tabAbort=new AbortController(),react=h=>React.createElement(h)
    const active={getSnapshot:()=>scopeNow,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)}},sidebarMounted={getSnapshot:()=>mounted,subscribe:f=>{mountListeners.add(f);return()=>mountListeners.delete(f)}}
    const host={locale:{register(){return()=>{}},bind(){return k=>k}},uiSession:{adapter:{current:active}},sidebarRight:{mounted:sidebarMounted,openTab(){clock++;if(screen==='chat')shown=true;else screen='context';draw()}},sidebarRightTabs:{register(d){origins.push(d);return()=>origins.splice(origins.indexOf(d),1)}},
      slots:{inject(_k,f){return f()},register(d,v){entries.set(d.name+':'+(d.key||d.id),{d,v});return()=>entries.delete(d.name+':'+(d.key||d.id))}},
      inputTriggers:{registerSource(s){sources.push(s);return()=>sources.splice(sources.indexOf(s),1)}},
      reflect:{provide(k,v){host[k]=v;return()=>delete host[k]}},get(k){return host[k]},effect(f){const x=f();if(typeof x==='function')disposers.push(x)},inject(ks,f){if(ks.every(k=>host[k])){const x=f(host);if(typeof x==='function')disposers.push(x)}}}
    require('@pair/kb-lite').apply(host)
    function draw(){
      const create=(entry,extra={})=>entry?React.createElement(entry.v,{...(entry.d.inject?.(task)||{}),useTabInfo:()=>({sidebar:{expanded:shown},panel:{isFloating:false},tab:{id:'tab1',visible:shown,signal:tabAbort.signal}}),...extra}):React.createElement('span',{},'没有该原生插槽')
      if(screen==='chat'){
        const entry=entries.get('conversation.chat.turnTail:pair-kb-lite-citations'),userAction=entries.get('conversation.chat.user-actions:pair-kb-lite-distill-user'),assistantAction=entries.get('conversation.chat.assistant-actions:pair-kb-lite-distill-assistant'),right=entries.get('sidebar.right.pane.tab:@pair/kb-lite/context')
        const rows=[...Array.from({length:historyRows},(_,i)=>({number:tail.number-i-1,seq:i,id:'old-'+i,completed:true})),tail]
        const nodes=new Map(rows.map(row=>['turn-'+row.number,{kind:'turn-tail',data:{closing:{status:'settled',finalNode:{seq:row.seq,messageId:row.id}}}}]))
        nodes.set('user-one',{kind:'user',data:{seq:41,messageId:'user-one'}});const chat={timeline:{turnOrder:rows.map(x=>x.number)},locations:{getTurn:n=>['turn-'+n]},nodes},useChat=f=>f(chat)
        root.render(React.createElement('div',{style:{display:'grid',gridTemplateColumns:shown?'2fr 1fr':'1fr',gap:12,padding:16}},React.createElement('article',null,React.createElement('h2',null,'合成对话宿主'),React.createElement('section',{'aria-label':'合成用户消息'},create(userAction,{messageId:'user-one',sessionId:task,useChat})),...rows.map(row=>React.createElement(React.Fragment,{key:row.number},create(assistantAction,{messageId:row.id,sessionId:task,useChat}),create(entry,{sessionId:task,seq:row.seq,turn:{turn:row.number,status:row.completed?'closed':'open',end:row.completed?{data:{reason:{kind:'completed'}}}:null},useChat})))),shown&&React.createElement('aside',null,create(right))))
      }else{const k=(screen==='main'?'main:pair-kb-lite':'sidebar.right.pane.tab:@pair/kb-lite/context');root.render(create(entries.get(k)))}
    }
    window.qa={area(s){screen=s;draw()},turn(number,id,seq,completed=true){tail={number,id,seq,completed};draw()},historyRows(n){historyRows=n;draw()},scope(k){mounted=k;scopeNow={key:k};for(const x of listeners)x();for(const x of mountListeners)x();draw()},hidden(x){shown=!x;draw()},guide(){return origins.map(x=>x.kind)},slots(){return [...entries.keys()]},notify(){return host.pairKbLiteUi?.invalidate?.()},dispose(){root.unmount();tabAbort.abort();for(const x of disposers.reverse())x();return {entries:entries.size,sources:sources.length,types:origins.length}},clock:()=>clock,source:()=>sources[0]};draw()}
