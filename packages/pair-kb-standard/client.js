/* PAIR native 0.3 Client Modules face. Reuses the already reviewed Standard Vue workbench. */
window.__ModuleLoader__.load({
  id: '@pair/kb-standard',
  factory(require) {
    const { createElement: h, useEffect, useLayoutEffect, useRef, useState } = require('react')
    const panelId = 'pair-kb-standard'
    const ns = panelId
    const inject = ['slots', 'locale']
    const frameURL = '/pair/knowledge-native/index.html'
    const route = '/api/pair-knowledge/project-workbench/'
    const pane = { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0 }
    const frameStyle = { width: '100%', height: '100%', minHeight: 0, flex: 1, border: 0 }
    const content = { padding: 'var(--dsh-frame-top-clearance, 0px) 24px 16px', overflow: 'auto' }
    const allowed = new Set(['catalog', 'select', 'documents', 'inspect', 'original'])
    const denied = () => { throw Error('KNOWLEDGE_RETRIEVE_SCOPE_DENIED') }
    const dictionaries = {
      zh: { title: '知识库', frame: 'Pair-KB 知识库', loading: '正在打开知识库…', unavailable: '本机知识库未能连接。',
        empty: '这个入口没有已授权的知识库。', retry: '重新读取', back: '返回文档', read: '正在核对原文…',
        noOriginal: '原文暂不可读取。', changed: '原文版本已变化，请重新核对。',
        unsupported: '此资料暂无可验证的原文。', verified: '已核对原文', status: '解析状态',
        verifiedFile: '原始文件已核对。此浏览视图暂不支持预览该格式。' },
      en: { title: 'Knowledge', frame: 'Pair-KB knowledge', loading: 'Opening the knowledge base…',
        unavailable: 'The local knowledge base is unavailable.', empty: 'No knowledge base is authorized for this entry.',
        retry: 'Retry', back: 'Back to documents', read: 'Verifying the original file…', noOriginal: 'The original file is unavailable.',
        changed: 'The original revision has changed.', unsupported: 'No verified original is available.',
        verified: 'Verified original', status: 'Parsing status', verifiedFile: 'Original file verified. This view cannot preview its format.',
      },
    }
    const statusLabels = { pending:'待处理',processing:'处理中',finalizing:'收尾中',completed:'已完成',
      failed:'失败',cancelled:'已取消',deleting:'正在删除',unknown:'状态未知' }

    function KnowledgeIcon({ size = 18 } = {}) {
      return h('svg', { width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
        strokeWidth:1.65, strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':'true', focusable:'false' },
        h('path', { d:'m12 3.25 8.25 4.25L12 11.75 3.75 7.5 12 3.25Z' }),
        h('path', { d:'m3.75 11.75 8.25 4.25 8.25-4.25M3.75 16l8.25 4.25L20.25 16' }))
    }

    async function requestRead(action, body, signal) {
      if (!allowed.has(action) || (action === 'catalog') !== (body === undefined)) return denied()
      signal.throwIfAborted()
      const init = body === undefined ? {} : { method: 'POST',
        headers: { 'content-type':'application/json', 'x-pair-knowledge':'1' }, body:JSON.stringify(body) }
      const response = await fetch(route + action, { ...init, signal, mode:'same-origin',
        credentials:'same-origin', redirect:'error', cache:'no-store' })
      if (!response.ok) { await response.body?.cancel(); return denied() }
      const result = await response.json()
      signal.throwIfAborted()
      return result
    }
    function readCatalog(result) {
      if (result?.mode === 'unconfigured' && Array.isArray(result.projects) && result.projects.length === 0) return null
      const project = result?.mode === 'live' && result.projects?.length === 1 && result.projects[0]
      const library = project?.libraries?.length === 1 && project.libraries[0]
      if (!project || !library || ![project.id, project.name,library.id,library.name].every(x => typeof x === 'string' && x)) return denied()
      return { id:project.id, name:project.name, libraries:[{ id:library.id, name:library.name }] }
    }
    function frameBinding(frame, signal, current) {
      const child = frame.contentWindow
      const expected = new URL(frameURL, location.href).href
      const check = () => {
        signal.throwIfAborted()
        if (!current() || !child || child !== frame.contentWindow || child.location.href !== expected) return denied()
      }
      check()
      if (typeof child.mountPairWorkspace !== 'function') return denied()
      return { child, check }
    }
    // PAIRNEW 600c StandardKnowledgeCatalog: same-origin exact frame; do not pass the optional creation capability.
    async function mountCatalog(frame, project, signal, current, pick) {
      const { child, check } = frameBinding(frame, signal, current)
      const catalog = project.libraries.map(({ id, name }) => ({ id, name, description:project.name }))
      const result = await child.mountPairWorkspace({ signal, catalog, standardCatalog:true,
        select(id) { check(); if (!project.libraries.some(row => row.id === id)) return denied(); pick(id) },
      })
      check()
      if (!result?.standardCatalog) return denied()
    }

    // PAIRNEW 600c standard-document-reader. Keep its folder/count/page and row-reference checks.
    async function mountStandardDocuments(frame, options, signal) {
      const { projectId, libraryId, viewId, epoch } = options.scope
      const scope = { projectId, libraryId, viewId, epoch }
      const { child, check } = frameBinding(frame, signal, options.current)
      const member = id => { check(); if (id !== libraryId) return denied() }
      const first = await requestRead('documents', { ...scope, page:1, folderPath:'', includeFolderTree:true }, signal)
      member(libraryId)
      const { folderTree: tree, pageSize } = first
      if (!tree || !Number.isSafeInteger(pageSize) || pageSize < 1 || tree.root_document_count !== first.total) return denied()
      const counts = new Map([['', tree.root_document_count]])
      function index(rows) {
        for (const row of rows) { counts.set(row.path, row.document_count); if (row.children) index(row.children) }
      }
      index(tree.folders)
      let firstRead = true, serial = 0, selection = 0, lastPath = '', lastPage = 0
      const refs = new Map()
      const checkPage = (result, path, page) => {
        if (result.folderPath !== path || result.page !== page || result.pageSize !== pageSize || counts.get(path) !== result.total ||
            result.rows.length !== Math.min(pageSize, Math.max(0,result.total - (page-1) * pageSize))) return denied()
      }
      const library = { id:libraryId, name:options.name, description:options.projectName, project:projectId }
      let workspace
      workspace = await child.mountPairWorkspace({
        signal, library, catalog:[library], pageSize, documentImport:false, wikiAvailable:false, actions:[],
        back() { member(libraryId); options.back() },
        openTool() { member(libraryId); return denied() },
        select(id) { member(id) },
        openDocument(id) {
          member(libraryId)
          const row = refs.get(id)
          if (!row) return denied()
          const token = ++selection
          const owns = () => {
            try { member(libraryId); return token === selection && refs.get(id) === row } catch { return false }
          }
          options.open(row, owns, (result, lifetime) =>
            openVerifiedPdf(workspace, row.title, result, owns, lifetime))
        },
        folders(id) { member(id); return { data:tree } },
        async documents(id, query) {
          member(id)
          const ticket = ++serial
          try {
            const { page, folder_path:path } = query
            if (!counts.has(path) || query.page_size !== pageSize || query.folder_recursive ||
                query.sort_by !== 'created_at' || query.sort_order !== 'desc' || !Number.isSafeInteger(page) || page < 1 ||
                (page !== 1 && (path !== lastPath || page !== lastPage + 1)) ||
                Object.entries(query).some(([k,v]) => v !== undefined && !['page','page_size','folder_path','folder_recursive','sort_by','sort_order'].includes(k))) return denied()
            if (page === 1) refs.clear()
            const initial = firstRead && page === 1 && path === ''
            firstRead = false
            const result = initial ? first : await requestRead('documents', {...scope,page,folderPath:path},signal)
            member(id)
            if (ticket !== serial) return denied()
            checkPage(result,path,page)
            lastPath = path; lastPage = page
            const data = result.rows.map(row => {
              refs.set(row.reference,row)
              return {id:row.reference,file_name:row.title,parse_status:row.status,folder_path:path,
                file_type:row.fileType,file_size:row.fileSize,updated_at:row.updatedAt}
            })
            return { data, total:result.total }
          } catch (error) {
            if (ticket === serial && !signal.aborted) options.fail()
            throw error
          }
        },
      })
      member(libraryId)
    }

    async function verifiedPDF(data, signal) {
      if (data.format !== 'pdf' || !/^[a-f0-9]{64}$/u.test(data.sha256) || typeof data.base64 !== 'string') return denied()
      const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0))
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('')
      signal.throwIfAborted()
      if (digest !== data.sha256) return denied()
      return bytes.buffer
    }
    async function openVerifiedPdf(workspace, title, result, current, signal) {
      signal.throwIfAborted()
      if (result.state !== 'verified-file' || !current() || typeof workspace?.previewVerifiedPdf !== 'function') return denied()
      const data = await verifiedPDF(result,signal)
      if (!current()) return denied()
      if (workspace.previewVerifiedPdf(data,title,signal) !== true) return denied()
    }
    function Original({source,scope,close,showPdf,t}) {
      const [state, setState] = useState({ kind:'loading' })
      useLayoutEffect(() => {
        const abort = new AbortController(), {signal} = abort
        const input = { ...scope, reference:source.row.reference }
        const current = () => !signal.aborted && source.current()
        if (source.row.status === 'failed') void requestRead('inspect',input,signal).then(data => {
          if (current()) setState(value => ({...value,status:data.status}))
        }).catch(() => {})
        void (async () => {
          try {
            const result = await requestRead('original',input,signal)
            if (!current()) return
            if (result.state === 'verified-file' && result.format === 'pdf') {
              await source.openPdf(result,signal)
              if (!current()) return
              setState(value => ({ kind:'pdf-source',status:value.status }))
              showPdf(source)
              return
            }
            setState(value => ({ kind:'ready',data:result,status:value.status }))
          } catch { if (current()) setState(value => ({ ...value,kind:'failed' })) }
        })()
        return () => abort.abort()
      },[source,scope])
      const original = state.data
      return h('section',{ style:state.kind==='pdf-source'?{...content,flex:'0 0 auto'}:{...pane,...content}, 'aria-label':t('verified') },
        h('div',{},h('button',{ type:'button',onClick:close },t('back')),h('h2',{},source.row.title),
          state.status ? h('p',{},t('status')+'：'+(statusLabels[state.status]??state.status)) : null),
        state.kind === 'loading' ? h('p',{ role:'status' },t('read')) :
        state.kind === 'failed' ? h('p',{ role:'alert' },t('noOriginal')) :
        state.kind === 'pdf-source' ? null :
        original.state === 'verified' ? h('pre',{style:{whiteSpace:'pre-wrap'}},original.text) :
        h('p',{role:'status'},t(original.state==='verified-file'?'verifiedFile':original.state==='changed'?'changed':
          original.state==='unsupported'?'unsupported':'noOriginal')))
    }

    function StandardFrame({ project, selected, scope, current, pick, back, fail, t }) {
      const binding = useRef()
      const [source,setSource] = useState(), [pdf,showPdf] = useState()
      const close = () => { showPdf(undefined);setSource(undefined) }
      useLayoutEffect(() => () => binding.current?.abort(), [])
      async function load(frame) {
        binding.current?.abort();close()
        const controller = binding.current = new AbortController(),{ signal } = controller
        const stop = () => { if (!signal.aborted) { controller.abort();fail() } }
        try {
          if (!selected) await mountCatalog(frame,project,signal,current,id => {controller.abort();pick(id)})
          else await mountStandardDocuments(frame,{scope,current,name:selected.name,projectName:project.name,
            open:(row,owns,openPdf)=>{ showPdf(undefined);setSource({row,current:owns,openPdf}) },
            back:()=>{controller.abort();back()},fail:stop},signal)
        } catch { stop() }
      }
      return h('section',{ style:pane, 'aria-label':t('frame') },
        source ? h(Original,{ key:source.row.reference,source,scope,close,showPdf,t }) : null,
        h('iframe',{ key:'workspace',title:t('frame'),src:frameURL,
          style:source&&source!==pdf?{...frameStyle,display:'none'}:frameStyle,
          onLoad:event=>void load(event.currentTarget) }))
    }
    function KnowledgeWorkspace({ t }) {
      const [viewId] = useState(() => crypto.randomUUID())
      const epoch = useRef(0), selection = useRef()
      const [attempt,reload] = useState(0)
      const [workspace,setWorkspace] = useState({ kind:'loading' })
      useLayoutEffect(() => () => { epoch.current++;selection.current?.abort() },[])
      useEffect(() => {
        const abort = new AbortController()
        setWorkspace({kind:'loading'})
        void requestRead('catalog',undefined,abort.signal).then(result => {
          if (abort.signal.aborted) return
          const project = readCatalog(result)
          setWorkspace(project ? {kind:'catalog',project} : {kind:'empty'})
        }).catch(() => { if (!abort.signal.aborted) setWorkspace({kind:'failed'}) })
        return () => abort.abort()
      },[attempt])
      const retry = () => { epoch.current++;selection.current?.abort();reload(n=>n+1) }
      function change(project, id) {
        selection.current?.abort()
        const abort = selection.current = new AbortController()
        const next = ++epoch.current, {signal} = abort
        const current = () => !signal.aborted && next === epoch.current
        if (id === undefined) {
          setWorkspace({kind:'catalog',project})
          void requestRead('select',{viewId,epoch:next,scope:null},signal).catch(() => {})
          return
        }
        const selected=project.libraries.find(row=>row.id===id)
        if (!selected) return denied()
        const scope={projectId:project.id,libraryId:selected.id}
        setWorkspace({kind:'loading'})
        void requestRead('select',{viewId,epoch:next,scope},signal).then(result => {
          if (!current()) return
          if (result.selected !== true || result.standardDocumentReader !== true) return denied()
          setWorkspace({kind:'documents',project,selected,scope:{...scope,viewId,epoch:next}})
        }).catch(() => { if (current()) setWorkspace({kind:'failed'}) })
      }
      if (workspace.kind === 'catalog' || workspace.kind === 'documents') {
        const pinned = epoch.current, {project,selected,scope} = workspace
        return h(StandardFrame,{ key:viewId+':'+pinned,project,selected,scope,t,
          current:()=>epoch.current===pinned,pick:id=>change(project,id),back:()=>change(project),
          fail:()=>{ if(epoch.current===pinned){epoch.current++;setWorkspace({kind:'failed'})} } })
      }
      return h('section',{style:content, 'aria-label':t('frame')},
        h('p',{role:workspace.kind==='failed'?'alert':'status'},t(workspace.kind==='failed'?'unavailable':workspace.kind==='empty'?'empty':'loading')),
        workspace.kind==='failed'?h('button',{type:'button',onClick:retry},t('retry')):null)
    }
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(ns,dictionaries), 'pair-kb-standard: dictionaries')
      const t = ctx.locale.bind(ns), face = Object.freeze({ t })
      ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:panelId,locale:ns,inject:()=>face},KnowledgeWorkspace))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({name:'sidebar.panellist',id:panelId,order:-11,
        locale:ns,label:()=>t('title')},KnowledgeIcon))
    }
    return { inject, apply }
  },
  meta: () => ({}),
})
