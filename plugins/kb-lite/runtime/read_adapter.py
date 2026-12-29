"""One request on stdin; verified upstream code, scoped temporary Markdown view.

No source vault mutations, global imports/installers, shared or remote plane.
Output is MCP JSON (native KC tool schemas/results) or an offline HTML string.
"""
from __future__ import annotations
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import sys

LIMIT_NOTES = 384
LIMIT_FILE = 512 * 1024
LIMIT_TOTAL = 8 * 1024 * 1024
NAMES = {"kc_list_notes", "kc_query_vault", "kc_read_note", "kc_lint_vault", "kc_get_graph_summary"}
ROOT_FILES = {"index.md", "purpose.md", "log.md", "README.md"}
ID = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
class Refused(Exception):
    pass

def forbid_network(event, args):
    if event.startswith("socket.") or event in ("subprocess.Popen", "os.system", "os.posix_spawn"):
        raise Refused("OFFLINE_OPERATION")

def special(st):
    return bool(stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & 0x400)

def checked_dir(obj):
    if not obj.is_absolute():
        raise Refused("INVALID_VAULT")
    for p in (*reversed(obj.parents), obj):
        st = p.lstat()
        if not stat.S_ISDIR(st.st_mode) or special(st):
            raise Refused("LINK_OR_DIRECTORY_NOT_ALLOWED")
    return obj

def read_bound(path, limit):
    before = path.lstat()
    if special(before) or not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size > limit:
        raise Refused("FILE_NOT_ALLOWED")
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0))
    with os.fdopen(fd, "rb") as handle:
        opened = os.fstat(handle.fileno())
        if not os.path.samestat(before, opened) or special(opened):
            raise Refused("SOURCE_CHANGED")
        data = handle.read(limit + 1)
        after = os.fstat(handle.fileno())
    if (len(data) > limit or len(data) != before.st_size or
        not os.path.samestat(after, path.lstat()) or before.st_mtime_ns != after.st_mtime_ns):
        raise Refused("SOURCE_CHANGED")
    return data

@contextlib.contextmanager
def win_reader_module():
    # CPython -I deliberately excludes the script directory. Load this *fixed*
    # PAIR sibling from its installed path, not a package on a user search path.
    from importlib.util import module_from_spec, spec_from_file_location
    spec=spec_from_file_location("pair_selected_notes", Path(__file__).with_name("win_selected_notes.py"))
    if not spec or not spec.loader: raise Refused("PLATFORM_READ_BOUNDARY_UNVERIFIED")
    module=module_from_spec(spec)
    spec.loader.exec_module(module)
    try:
        yield module
    except module.ReadBlocked as e:
        raise Refused(str(e)) from None


def assert_pins(root, pins):
    if os.name=="nt":
        with win_reader_module() as native:
            if native.capture(root,pins)!=pins.get("windows"):
                raise Refused("VAULT_CHANGED")
        return
    for name, location in (("parent",root.parent),("base",root),("wiki",root/"wiki")):
        st=location.lstat()
        expected=pins.get(name,{})
        if (special(st) or not stat.S_ISDIR(st.st_mode) or st.st_ino<=0 or
                (str(st.st_dev),str(st.st_ino))!=(expected.get("dev"),expected.get("ino"))):
            raise Refused("VAULT_CHANGED")


class PosixReader:
    """The established dir_fd/no-follow read contract; no fallback to path traversal."""
    def __init__(self,base,wiki,dirflags):
        self.base=base; self.wiki=wiki; self.dirflags=dirflags

    def root_entries(self):
        return {name:None for name in os.listdir(self.base) if name in ROOT_FILES}

    def walk_entries(self,directory):
        names=os.listdir(directory)
        def visible():
            for name in sorted(names):
                if name.startswith("."): continue
                st=os.stat(name,dir_fd=directory,follow_symlinks=False)
                yield name,stat.S_ISDIR(st.st_mode) and not special(st),st
        return len(names),visible()

    @contextlib.contextmanager
    def folder(self,parent,name,expected=None):
        before=expected or os.stat(name,dir_fd=parent,follow_symlinks=False)
        fd=os.open(name,self.dirflags,dir_fd=parent)
        try:
            if special(before) or not os.path.samestat(before,os.fstat(fd)):
                raise Refused("SOURCE_CHANGED")
            yield fd
            if not os.path.samestat(os.fstat(fd),os.stat(name,dir_fd=parent,follow_symlinks=False)):
                raise Refused("SOURCE_CHANGED")
        finally:
            os.close(fd)

    def note(self,parent,name,expected,limit):
        a=os.stat(name,dir_fd=parent,follow_symlinks=False)
        if special(a) or not stat.S_ISREG(a.st_mode) or a.st_nlink!=1 or a.st_size>limit:
            raise Refused("FILE_NOT_ALLOWED")
        if expected is not None and not os.path.samestat(a,expected): raise Refused("SOURCE_CHANGED")
        fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|getattr(os,"O_NONBLOCK",0),dir_fd=parent)
        with os.fdopen(fd,"rb") as src:
            b=os.fstat(src.fileno())
            if not os.path.samestat(a,b) or b.st_nlink!=1: raise Refused("SOURCE_CHANGED")
            data=src.read(limit+1)
            after=os.fstat(src.fileno())
        named=os.stat(name,dir_fd=parent,follow_symlinks=False)
        if (not os.path.samestat(after,named) or after.st_nlink!=1 or special(named)
                or a.st_mtime_ns!=after.st_mtime_ns or len(data)!=a.st_size or len(data)>limit):
            raise Refused("SOURCE_CHANGED")
        return data


@contextlib.contextmanager
def selected_reader(root,pins,allowed,raw_allowed):
    if root==Path.home() or root==root.parent: raise Refused("NOT_AN_EXPLICIT_OKF_VAULT")
    if os.name=="nt":
        with win_reader_module() as native:
            with native.selected(root,pins,pins.get("windows"),allowed,raw_allowed) as tree:
                yield tree
        return
    checked_dir(root); assert_pins(root,pins)
    if (os.open not in os.supports_dir_fd or os.stat not in os.supports_dir_fd or
            os.listdir not in os.supports_fd or not hasattr(os,"O_DIRECTORY") or not hasattr(os,"O_NOFOLLOW")):
        raise Refused("PLATFORM_READ_BOUNDARY_UNVERIFIED")
    flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
    with contextlib.ExitStack() as stack:
        def held(path,pin,parent=None):
            fd=os.open(path,flags,dir_fd=parent)
            stack.callback(os.close,fd)
            st=os.fstat(fd)
            if special(st) or (str(st.st_dev),str(st.st_ino))!=(pin["dev"],pin["ino"]):
                raise Refused("VAULT_CHANGED")
            return fd
        parent=held(root.parent,pins["parent"])
        base=held(root.name,pins["base"],parent)
        wiki=held("wiki",pins["wiki"],base)
        yield PosixReader(base,wiki,flags)
        assert_pins(root,pins)


def project(root,dest,pins,allowed=None,raw_allowed=None):
    # Both native implementations feed the exact same scoped private projection,
    # budgets, root-index privacy and upstream KC commands. No raw plane by default.
    count=total=walked=knowledge_pages=0
    with selected_reader(root,pins,allowed,raw_allowed) as tree:
        dest.mkdir(mode=0o700); (dest/"wiki").mkdir(); (dest/"raw").mkdir()

        def copy(parent,name,ident,target):
            nonlocal count,total
            data=tree.note(parent,name,ident,LIMIT_FILE)
            count+=1; total+=len(data)
            if count>LIMIT_NOTES or total>LIMIT_TOTAL: raise Refused("PREVIEW_LIMIT")
            target.write_bytes(data)

        def walk(parent,out,depth,rel,paths):
            nonlocal walked,knowledge_pages
            if depth>20: raise Refused("PREVIEW_LIMIT")
            scanned,entries=tree.walk_entries(parent)
            walked+=scanned+1
            if walked>4096: raise Refused("PREVIEW_LIMIT")
            for name,is_directory,ident in entries:
                note_id=rel+"/"+name
                if is_directory:
                    if paths is not None and not any(p.startswith(note_id+"/") for p in paths): continue
                    with tree.folder(parent,name,ident) as child:
                        outdir=out/name; outdir.mkdir()
                        walk(child,outdir,depth+1,note_id,paths)
                elif name.lower().endswith(".md") and (paths is None or note_id in paths):
                    copy(parent,name,ident,out/name)
                    if (rel.split("/")[0]=="wiki" and "raw" not in rel.split("/")
                            and note_id not in {"wiki/index.md","wiki/skill-impact.md"}):
                        knowledge_pages+=1
        if allowed is None:
            roots=tree.root_entries()
            if "index.md" not in roots: raise Refused("SOURCE_CHANGED")
            for name in sorted(roots):
                copy(tree.base,name,roots[name],dest/name)
        else:
            (dest/"index.md").write_text("# Authorized project Wiki\n\n"+"\n".join(
                "- [["+a.removesuffix(".md")+"]]" for a in sorted(allowed))+"\n",encoding="utf-8")
        walk(tree.wiki,dest/"wiki",0,"wiki",allowed)
        if raw_allowed:
            with tree.folder(tree.base,"raw") as raw:
                walk(raw,dest/"raw",0,"raw",raw_allowed)
            if any(not (dest/rel).is_file() for rel in raw_allowed): raise Refused("SOURCE_CHANGED")
    return count,knowledge_pages


def mini_graph(data, seeds, hops):
    """Only bounded local neighborhood; no Markdown, absolute root, remote metadata or full graph."""
    if not isinstance(seeds, list) or len(seeds)>40 or hops not in (1,2) or any(not isinstance(x,str) for x in seeds):
        raise Refused("INVALID_FOCUS")
    known={n["id"]:n for n in data["nodes"] if isinstance(n.get("id"),str) and n["id"].startswith("wiki/")}
    edges=[e for e in data["edges"] if e.get("source") in known and e.get("target") in known]
    chosen=list(dict.fromkeys(s for s in seeds if s in known))
    seen=set(chosen)
    frontier=set(chosen)
    truncated=False
    for _ in range(hops):
        near=set()
        for e in edges:
            if e["source"] in frontier and e["target"] not in seen: near.add(e["target"])
            if e["target"] in frontier and e["source"] not in seen: near.add(e["source"])
        if len(near)>max(0,40-len(chosen)): truncated=True
        more=sorted(near)[:max(0,40-len(chosen))]
        chosen.extend(more);seen.update(more);frontier=set(more)
        if not frontier: break
    result_edges=[{"from":e["source"],"to":e["target"],"relation":str(e.get("type","LINKS_TO"))[:32]}
                  for e in edges if e["source"] in seen and e["target"] in seen]
    return {"nodes":[{"path":i,"label":str(known[i].get("label",i))[:160],"kind":str(known[i].get("type","note"))[:40],
                      "status":str(known[i].get("status",""))[:40]} for i in chosen],
            "edges":result_edges[:120],"truncated":truncated or len(result_edges)>120}


def family_graph_shell(render_graph_html, nonce):
    """Customize only KC v1.4.7's empty, pinned presentation template, before data serialization.

    KC still owns projection, serialization, camera, reader, WebGL/2D interaction
    and the nonce-bearing scripts. Nothing here parses a document or browser HTML
    containing note text. Missing upstream presentation anchors fail closed.
    """
    blank = render_graph_html({}, sidecar_mode=False, csp_nonce=nonce)
    marker = "const INITIAL_GRAPH_DATA = {};"
    if blank.count(marker) != 1:
        raise Refused("GRAPH_TEMPLATE_CHANGED")
    before, after = blank.split(marker)
    def once(s, old, new):
        if s.count(old) != 1:
            raise Refused("GRAPH_TEMPLATE_CHANGED")
        return s.replace(old, new, 1)
    def between(s, start, end):
        if s.count(start) != 1 or s.count(end) != 1 or s.index(start) >= s.index(end):
            raise Refused("GRAPH_TEMPLATE_CHANGED")
        return s[s.index(start):s.index(end)]
    # The portable export starts light. In the embedded PAIR view the initial
    # resolved scheme is applied below without changing the head/CSP shape.
    before = before.replace(':root[data-theme="light"]', ':root:not([data-theme="dark"])')
    for old, new in (
        ('id="btn-mode-2d" class="seg-btn"', 'id="btn-mode-2d" class="seg-btn active"'),
        ('id="btn-mode-3d" class="seg-btn active"', 'id="btn-mode-3d" class="seg-btn"'),
        ('>☰ Filters<', '>筛选<'), ('Quick filter nodes (/)', '筛选节点（/）'),
        ('>2D Obsidian<','>2D 平面<'), ('>3D WebGL Orbit<','>3D 空间<'),
        ('>1-Hop<','>1 跳<'), ('>2-Hop<','>2 跳<'),
        ('>Global<','>整库<'), ('>Local Graph<','>局部<'), ('>⌖ Fit<','>适应画布<'),
        ('>☀ Light<','>深色<'), ('>📖 Reader<','>节点详情<'),
        ('>🔍 Search Hub<','>搜索工作台<'),
    ):
        before = once(before, old, new)
    # Move only the upstream camera/scope controls, not their bindings. Keep the
    # main command strip for finding/reading notes; view navigation lives on the canvas.
    start = '<div class="seg-group" title="Neighborhood Spotlight Depth on Hover/Select">'
    end = '<button id="btn-toggle-theme"'
    controls = between(before, start, end)
    before = once(before, controls, "")
    # KC continues to populate all four live elements. Keep counts passive on
    # the canvas; put the keyboard/GPU readout next to the viewport controls.
    telemetry = between(before, '<div id="bottom-bar">', '\n  </div>\n\n  <script nonce=')
    before = once(before, telemetry, '<nav id="pair-camera-tools" aria-label="画布导航">' + controls + """
      <details class="pair-stats"><summary aria-label="查看图谱操作提示及渲染状态" title="图谱操作提示及渲染状态">?</summary>
        <div class="telemetry-pill"><span id="controls-hint">拖动可平移，滚轮可缩放，点击节点阅读笔记。</span><span id="gpu-renderer-lbl"></span><span id="fps-counter"></span></div>
      </details></nav><div id="bottom-bar"><span id="visible-counts">图谱统计</span></div>""")
    before = once(before, '<div id="top-bar">','<div id="top-bar" role="group" aria-label="图谱工具">')
    before = once(before, 'id="search-input" type="text"', 'id="search-input" aria-label="查找图谱节点" type="text"')
    before = once(before, 'id="fed-search-input" type="text"', 'id="fed-search-input" aria-label="搜索知识内容" type="text"')
    # The fixed, installed style is embedded in the export too: no external
    # font, icon, CSS request, arbitrary preference string, or parent DOM access.
    theme_css = Path(__file__).with_name("graph-workbench.css").read_text("utf-8")
    before = once(before, "</head>", "<style>" + theme_css + "</style></head>")
    start, end = '<div class="google-wordmark">','<div class="hub-omnibox-wrap">'
    before = once(before, between(before, start, end),
                  '<h1 class="google-wordmark">知识搜索</h1><p class="hub-subtitle">按标题、概念或原文关键词查找。选中结果可以阅读笔记并查看它的关联。</p>')
    for old, new in (
        ('<body>', '<body lang="zh-CN">'),
        ('title="Close Drawer"', 'title="关闭节点详情" aria-label="关闭节点详情"'),
        ('title="Neighborhood Spotlight Depth on Hover/Select"', 'title="显示所选节点的几跳关联"'),
        ('title="Global Vault vs Local Subgraph Focus"', 'title="在整库与局部关联之间切换"'),
        ('Search across Local Vault and shared sanitized patterns...', '搜索本库笔记与已授权的共享模式…'),
        ('>整库<','>全图<'), ('筛选节点（/）','查找节点（/）'),
        ('title="Toggle Filters & Physics Panel"', 'title="筛选节点、关系与布局"'),
        ('title="Toggle Note Reader Drawer"', 'title="显示或收起所选笔记"'),
        ('title="Fit & Reset Camera"', 'title="重置视角，适应画布"'),
        ('>OKF Node Categories<', '>节点类型<'),
        ('>Typed Relationships<','>关系类型<'), ('>Filter by OKF Tag<','>标签<'),
        ('>Display & Topology<','>显示设置<'), ('>Force Physics Engine<','>力导向布局<'),
        ('>All Wiki<','>全部 Wiki<'), ('>All Types<','>全部类型<'),
        ('>All Tags (No Filter)<','>不限标签<'), ('>Size Nodes By<','>节点大小依据<'),
        ('>Total Degree (In + Out)<','>关联总数<'), ('>Inbound Backlinks<','>反向链接<'),
        ('>PageRank Centrality<','>PageRank 中心性<'), ('>Uniform Size<','>统一大小<'),
        ('>Node Scale<','>节点尺寸<'), ('>Edge Opacity<','>连线不透明度<'),
        ('>Label Density (LOD)<','>标签密度<'), ('>Show Orphan Notes<','>显示未关联笔记<'),
        ('>Show Directional Arrows<','>显示关系方向<'), ('>3D Auto-Orbit Camera<','>3D 视角自动旋转<'),
        ('>⚡ Reheat<','>重新布局<'), ('>Repulsion Charge<','>节点斥力<'),
        ('>Link Distance<','>连线距离<'), ('>Center Gravity<','>向心力<'),
        ('>Freeze Layout Positions<','>固定节点位置<'),
        ('>🎯 Center Camera<','>居中显示<'), ('>🔍 Local Subgraph<','>只看关联<'),
        ('>Select a Node<','>选中节点查看笔记<'), ('>Inbound<','>被引用<'),
        ('>Outbound<','>引用<'), ('>2-Hop Reach<','>两跳可达<'),
        ('>OKF Frontmatter Tags<','>笔记标签<'), ('Inbound Backlinks (','被哪些笔记引用（'),
        ('Outbound Citations (','引用了哪些笔记（'),
        ('id="count-inbound">0</span>)','id="count-inbound">0</span>）'),
        ('id="count-outbound">0</span>)','id="count-outbound">0</span>）'),
        ('>Compiled Note Preview<','>笔记正文<'), ('>✕ Close (Esc)<','>关闭 · Esc<'),
        ('>Read-Only Preview<','>只读样例<'),
        ('Exploring the 21-note OKF v0.3 sample vault. Your personal vault is untouched.', '正在查看示例，不会更改本库。'),
        ('← Back to My Vault','返回本库'),
        ('Your OKF v0.3 Knowledge Vault is ready','当前是知识库的初始结构'),
        ('Initialized with 5 connected starter anchors. Preview the 21-note interactive graph read-only without modifying your files, or compile your first note below:', '这些索引不代表资料已经入库。可以先看只读样例，或让 Agent 根据原件编译第一篇笔记。'),
        ('✨ Explore 21-Note Sample Vault','浏览只读样例'),
        ('Compile a deck, PDF, or doc into linked OKF notes','把资料编译成关联笔记'),
        ("Save this conversation's findings to your vault",'提炼当前会话的知识'),
        ('Auto-clone &amp; sync shared team architecture patterns','拉取团队共享模式'),
        ('🔒 Local ObsidianVault (Private • Air-Gapped)','当前库'),
        ('🛡️ Shared shared-okf-patterns (Sanitized • Promotable)','共享模式'),
    ):
        before = once(before, old, new)
    for old, new in (
        # Only known upstream display colors are mapped, preserving the category
        # and relationship key, labels, filters, weights and public graph payload.
        ('const graphData = INITIAL_GRAPH_DATA;', """const graphData = INITIAL_GRAPH_DATA;
    const pairPalette = new Map(Object.entries({
      "#4285F4":"#4a6a88", "#34A853":"#437451", "#FBBC04":"#9a672b", "#00ACC1":"#317b7b",
      "#10B981":"#4c7768", "#A142F4":"#7b668c", "#78909C":"#586e79", "#EA4335":"#986454",
      "#5F6368":"#646961", "#94A3B8":"#798c83"
    }));
    function pairGraphColor(color) {
      return typeof color === "string" ? pairPalette.get(color.toUpperCase()) || color : color;
    }
    for (const type of [...Object.values(graphData.categories || {}), ...Object.values(graphData.epistemicTypes || {})]) {
      type.color = pairGraphColor(type.color);
    }"""),
        ('n.rgb = hexToRgbNormalized(n.color || "#4285F4");',
         'n.color = pairGraphColor(n.color || "#4285F4"); n.rgb = hexToRgbNormalized(n.color);'),
        ('const eColor = e.color || (epistemicTypes[eType] && epistemicTypes[eType].color) || "#94a3b8";',
         'const eColor = pairGraphColor(e.color) || (epistemicTypes[eType] && epistemicTypes[eType].color) || "#798c83";'),
        ('"rgba(15, 23, 42, 0.14)"','"rgba(32, 50, 38, 0.055)"'),
        ('"rgba(11, 15, 23, 0.78)"','"rgba(22, 29, 25, 0.94)"'),
        ('fallbackCtx.strokeStyle = themeState.isLight ? "#1a73e8" : "#ffffff";',
         'fallbackCtx.strokeStyle = themeState.isLight ? "#12603f" : "#a1dcb6";'),
        ('🔒 Local ObsidianVault (Air-Gapped)','本库笔记'),
        ('🛡️ Shared shared-okf-patterns (Sanitized)','共享模式'),
        ('🌐 Inspect in 3D Graph', '在图中查看'),
        (' • 🔒 Never sent to ACE',' · 仅在本地查询'),
        ('No matching local vault notes.','当前库没有匹配的笔记。'),
        ('const showCopied = () => {', 'const showCopied = (ok) => {'),
        ('descEl.textContent = "Copied! Paste into chat";',
         'descEl.textContent = ok ? "已复制，可粘贴到对话" : "未能自动复制，请手动复制左侧命令";'),
        ('navigator.clipboard.writeText(cmd).then(showCopied).catch(showCopied);',
         'navigator.clipboard.writeText(cmd).then(() => showCopied(true), () => showCopied(false));'),
        ('            showCopied();','            showCopied(false);'),
        ('WASD / Arrows: Move X/Y • Drag: Pan / Node • Scroll / Q,E: Zoom • Click: Inspect',
         '拖动平移或移动节点，滚轮缩放，点击节点阅读。键盘：WASD 或方向键移动，Q/E 缩放。'),
        ('WASD / Arrows: Move X/Y • Drag: 3D Orbit • Scroll / Q,E: Zoom • Click: Inspect',
         '拖动旋转，滚轮缩放，点击节点阅读。键盘：WASD 或方向键移动，Q/E 缩放。'),
        ('Unified Federated Query &amp; 3D WebGL Graph • Personal <code>ObsidianVault</code> is 100% Air-Gapped • Shared Sanitized Patterns',
         '按标题、概念或原文关键词查找。选中结果可以阅读笔记并查看它的关联。'),
        ('Search across Local Vault and shared sanitized patterns...', '搜索本库笔记与已授权的共享模式…'),
        ('${localHits.length} hits</span>', '${localHits.length} 条结果</span>'),
        ('${ceHits.length} patterns</span>', '${ceHits.length} 条结果</span>'),
        ('mode3D: true,', 'mode3D: false,'),
        ('isSample ? "← My Vault" : "✨ Sample Vault"', 'isSample ? "返回本库" : "浏览样例"'),
        ('defaultOpt.textContent = "All Tags (No Filter)"', 'defaultOpt.textContent = "不限标签"'),
        ('`${visibleNodes.length} Nodes / ${visibleEdges.length} Edges`',
         '`${visibleNodes.length} 个节点 · ${visibleEdges.length} 条关系`'),
        ('const isCompactViewport = window.innerWidth < 960 || window.innerHeight < 520;',
         'const isCompactViewport = window.parent !== window || window.innerWidth < 960 || window.innerHeight < 520;'),
        # Keep the native independent view modes, physics, category colors and
        # label LOD. Only the focus treatment and normal-node glow are subdued.
        ('smoothstep(1.0, coreRadius, dist) * 0.35', 'smoothstep(1.0, coreRadius, dist) * 0.12'),
        ('"rgba(26, 115, 232, 0.94)"', '"rgba(16, 101, 65, 0.96)"'),
        ('"rgba(30, 58, 138, 0.92)"', '"rgba(32, 91, 64, 0.96)"'),
        ('themeState.isLight ? "#1d4ed8" : "#60a5fa"', 'themeState.isLight ? "#12603f" : "#a1dcb6"'),

        ('mode: "dark",\n      isLight: false,\n      bgCanvas: "#0b0f17",\n      clearRgb: [0.043, 0.059, 0.09]',
         'mode: "light",\n      isLight: true,\n      bgCanvas: "#fbfcfb",\n      clearRgb: [0.984, 0.988, 0.984]'),
        ('next === "light" ? "🌙 Dark" : "☀ Light"', 'next === "light" ? "深色" : "浅色"'),
    ):
        after = once(after, old, new)
    # A sandboxed srcdoc cannot reliably infer an explicit PAIR preference
    # from OS media queries. Accept only the resolved scheme from the parent,
    # never arbitrary tokens, HTML, tool calls or results. This does not turn
    # on KC MCP/sidecar capabilities. Exports retain KC's independent toggle.
    toggle = "// Light / Dark Theme Toggle"
    after = once(after, toggle, """// Reflect KC's existing state; these buttons still use only KC's own handlers.
    const pairPressed = el => el.setAttribute("aria-pressed", String(el.classList.contains("active")));
    const pairControls = ["btn-mode-2d","btn-mode-3d","btn-mode-search","btn-hop-1","btn-hop-2",
      "btn-scope-global","btn-scope-local","btn-toggle-filters","btn-toggle-inspector","btn-toggle-sample"];
    const pairControlObserver = new MutationObserver(records => { for (const {target} of records) pairPressed(target); });
    for (const id of pairControls) {
      const el = document.getElementById(id);
      if (el) { pairPressed(el); pairControlObserver.observe(el, {attributes:true, attributeFilter:["class"]}); }
    }
    if (window.parent !== window && location.href === "about:srcdoc") {
      window.addEventListener("message", event => {
        const msg = event.data;
        if (event.source !== window.parent || !msg || msg.jsonrpc !== "2.0" ||
            msg.method !== "ui/notifications/host-context-changed") return;
        const mode = msg.params && msg.params.theme;
        if (mode !== "dark" && mode !== "light") return;
        // Only an embedding host that owns appearance removes the duplicate
        // switch. The original KC button remains available on standalone HTML.
        const localToggle = document.getElementById("btn-toggle-theme");
        if (localToggle) { localToggle.hidden = true; localToggle.disabled = true; }
        applyGraphTheme(mode);
      });
    }
    """ + toggle)
    return before, after


def offline_html(data, render_graph_html, serialize_payload, sample=None):
    # CSP goes inside the actual HTML, including if it is saved outside the native panel.
    from secrets import token_hex
    nonce = token_hex(24)
    before, after = family_graph_shell(render_graph_html, nonce)
    html = before + "const INITIAL_GRAPH_DATA = " + serialize_payload(data) + ";"
    if sample is not None:
        # Native KC's sample/vault switch calls its own two graph endpoints.
        # This sealed offline transport supplies the same full datasets from
        # memory; no request ever leaves the sandbox. It does not intercept
        # other endpoints, which remain blocked by the unchanged CSP.
        html += ("\nconst PAIR_LOCAL_GRAPH_JSON = JSON.stringify(INITIAL_GRAPH_DATA);"
                 "\nconst PAIR_SAMPLE_GRAPH_JSON = JSON.stringify(" + serialize_payload(sample) + ");"
                 "\n{window.fetch=function(url,options){"
                 "if(typeof url==='string'&&(!options||!options.method||options.method==='GET')){"
                 "const body=url==='/api/graph?source=sample&slim=1'?PAIR_SAMPLE_GRAPH_JSON:"
                 "url==='/api/graph?source=vault&slim=1'?PAIR_LOCAL_GRAPH_JSON:null;"
                 "if(body!==null)return Promise.resolve(new Response(body,{headers:{'Content-Type':'application/json'}}));}"
                 "return Promise.reject(new TypeError('Offline selected-vault workbench'));};}\n")
    html += after
    if "<head>" not in html:
        raise Refused("GRAPH_TEMPLATE_CHANGED")
    policy = ("default-src 'none'; script-src 'nonce-" + nonce
              + "'; style-src 'unsafe-inline'; img-src data:; font-src data:; "
                "connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; "
                "form-action 'none'; base-uri 'none';")
    blocker = ("<script nonce=\"" + nonce + "\">"
        "(() => {const guard=e=>{const a=e.target.closest&&e.target.closest('a');"
        "if(a&&!String(a.getAttribute('href')||'').startsWith('#')){e.preventDefault();"
        "e.stopImmediatePropagation()}};document.addEventListener('click',guard,true);"
        "document.addEventListener('auxclick',guard,true);})();</script>")
    return html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + blocker, 1)

def pinned_modules(root, job):
    lock = json.loads(Path(__file__).with_name("upstream-lock.json").read_text("utf-8"))
    target = job / "engine" / "scripts"
    target.mkdir(parents=True)
    for rel, sha in lock["gitBlobs"].items():
        data = read_bound(root / rel, 1024 * 1024)
        if hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest() != sha:
            raise Refused("UPSTREAM_PIN_MISMATCH")
        (target / Path(rel).name).write_bytes(data)
    sys.path.insert(0, str(target))

def pinned_sample(upstream, job, build_graph, shared):
    lock = json.loads(Path(__file__).with_name("upstream-lock.json").read_text("utf-8"))
    files = lock.get("sampleGitBlobs", {})
    sample = upstream / "examples" / "starter-vault"
    if not files or not sample.is_dir():
        return None  # The original supports installations without the optional sample.
    checked_dir(sample)
    dest = job / "verified-kc-sample"
    dest.mkdir(mode=0o700)
    for rel, sha in files.items():
        source = upstream / rel
        checked_dir(source.parent)
        data = read_bound(source, LIMIT_FILE)
        if hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest() != sha:
            raise Refused("UPSTREAM_PIN_MISMATCH")
        target = dest / source.relative_to(sample)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    return build_graph(dest, shared, include_remote_tier=False, has_sample_vault=True, is_sample_mode=True)


def present_graph(data, *, has_sample, sample=False):
    # The renderer must never receive the machine's projection/scratch paths.
    for key in ("vaultPath", "cePatternsPath"):
        data[key] = ""
    data.update({"vaultName": "Sample Vault (21 Notes)" if sample else "Project Wiki",
                 "hasRemoteTier": False, "hasSampleVault": has_sample,
                 "isSampleMode": sample, "customerNames": []})
    for node in data.get("nodes", []):
        for field in ("filePath", "absolutePath", "vaultPath", "cePatternsPath"):
            node.pop(field, None)
    return data


def note_scope(values, plane):
    if not isinstance(values, list) or len(values) > LIMIT_NOTES or any(
            not isinstance(x,str) or not x.startswith(plane + "/") or not x.endswith(".md")
            or "\\" in x or any(ord(c)<32 for c in x) or len(x)>240
            or any(not y or y.startswith(".") for y in x.split("/")) for x in values):
        raise Refused("INVALID_NOTE_SCOPE")
    return frozenset(values)


def run(job, upstream, vault, envelope):
    req, pins = envelope["request"], envelope["pins"]
    allowed = envelope.get("allowedNotes")
    if allowed is not None:
        allowed = note_scope(allowed, "wiki")
    raw_scope = note_scope(envelope.get("allowedRawNotes", []), "raw")
    allow_raw = envelope.get("allowRaw") is True
    msg = req.get("rpc")
    params = msg.get("params", {}) if isinstance(msg, dict) and msg.get("method") == "tools/call" else {}
    params = params if isinstance(params, dict) else {}
    args = params.get("arguments", {})
    args = args if isinstance(args, dict) else {}
    tool = params.get("name")
    raw_path = args.get("path") if tool == "kc_read_note" else None
    raw_read = isinstance(raw_path, str) and raw_path.startswith("raw/")
    raw_query = args.get("include_raw") is True
    raw_graph = req.get("kind") == "graph" and req.get("includeRaw") is True
    raw_intent = raw_read or raw_query or raw_graph
    if raw_read and (not allow_raw or raw_path not in raw_scope):
        raise Refused("NOTE_OUTSIDE_SCOPE")
    if (raw_query or raw_graph) and not allow_raw:
        raise Refused("READ_SCOPE_ONLY")
    # The profile owner, not the browser, selects and supplies these directories.
    if not job.is_dir() or job == job.parent or not upstream.is_dir() or not vault.is_dir():
        raise Refused("INVALID_RUNTIME_OR_VAULT")
    if sys.version_info < (3, 10):
        raise Refused("PYTHON_310_REQUIRED")
    from importlib.util import find_spec
    if find_spec("yaml") is None:
        raise Refused("PYYAML_REQUIRED")
    pinned_modules(upstream, job)
    root = job / "selected-vault"
    _, wiki_pages = project(vault, root, pins, allowed, raw_scope if raw_intent else None)
    shared = job / "empty-shared"
    shared.mkdir()
    self_patterns = root / ".kc_no_shared_plane"
    self_patterns.mkdir()
    os.environ["HOME"] = os.environ["USERPROFILE"] = str(job)
    os.environ["KC_VAULT_PATH"] = str(root)
    os.environ["OKF_PATTERNS_PATH"] = str(shared)
    sys.addaudithook(forbid_network)
    with contextlib.redirect_stdout(io.StringIO()):
        from mcp_stdio import LocalStdioMcpServer
        from vault_graph import build_vault_graph, render_graph_html, _serialize_graph_html_payload
        if req.get("kind") in ("graph","mini-graph"):
            # The graph contains only the immutable authorized projection.
            data = build_vault_graph(root, shared, include_remote_tier=False)
            if req.get('kind')=='mini-graph':
                result=mini_graph(data, req.get('seeds'), req.get('hops'))
                assert_pins(vault,pins)
                return result
            sample = pinned_sample(upstream, job, build_vault_graph, shared)
            present_graph(data, has_sample=sample is not None)
            if sample is not None:
                present_graph(sample, has_sample=True, sample=True)
            html = offline_html(data, render_graph_html, _serialize_graph_html_payload, sample)
            assert_pins(vault, pins)
            return {"html":html,"nodes":len(data["nodes"]),"edges":len(data["edges"]),"wikiPages":wiki_pages}
        msg = req.get("rpc")
        if not isinstance(msg, dict) or msg.get("method") not in ("initialize","tools/list","tools/call","resources/list","resources/read","ping"):
            raise Refused("READ_ONLY_RPC")
        if msg["method"] == "tools/call":
            params = msg.get("params") or {}
            name, args = params.get("name"), params.get("arguments", {})
            if name not in NAMES or not isinstance(args, dict) or any(k in args for k in ("tenant", "tenant_id", "org_id", "client_id", "bucket", "vault_root")):
                raise Refused("READ_SCOPE_ONLY")
            if "include_raw" in args and not isinstance(args["include_raw"], bool):
                raise Refused("READ_SCOPE_ONLY")
            if name == "kc_read_note":
                path = args.get("path")
                root_note = path == "index.md" or allowed is None and isinstance(path,str) and path in ROOT_FILES
                wiki_note = isinstance(path, str) and path.startswith("wiki/") and all(v and not v.startswith(".") for v in path.split("/"))
                if not (root_note or wiki_note or raw_read and allow_raw and path in raw_scope):
                    raise Refused("NOTE_OUTSIDE_SCOPE")
        result = LocalStdioMcpServer(root).handle_message(msg)
        if result is None: raise Refused("NO_RESPONSE")
        if "error" in result:
            raise Refused("KC_RPC_ERROR")
        if msg.get("method") == "tools/call" and result.get("result", {}).get("isError"):
            raise Refused("KC_TOOL_ERROR")
        if msg["method"] == "tools/list":
            for tool in result.get("result", {}).get("tools", []):
                tool["description"] = "PAIR scoped read-only projection. " + tool.get("description", "")
                props = tool.get("inputSchema", {}).get("properties", {})
                if "include_raw" in props and not allow_raw:
                    props["include_raw"] = {"type":"boolean", "const":False, "default":False,
                                            "description":"Raw sources are not granted in this task."}
        assert_pins(vault, pins)
        return {"rpc":result}

def main():
    result = {"ok":False, "error":"RUNTIME_ERROR"}
    try:
        if len(sys.argv)==3 and sys.argv[1] in ("--observe-selected-vault","--observe-selected-directory") and os.name=="nt":
            root=Path(sys.argv[2])
            pins=json.loads(sys.stdin.buffer.read(4097))
            with win_reader_module() as native:
                result={"ok":True,"windows":native.capture_destination(root,pins) if sys.argv[1]=="--observe-selected-directory" else native.capture(root,pins)}
        else:
            job, upstream, vault = map(Path, sys.argv[1:4])
            req = json.loads(sys.stdin.buffer.read(163841))
            result = {"ok":True, **run(job, upstream, vault, req)}
    except Refused as e:
        result = {"ok":False, "error":str(e)}
    except (OSError, ValueError, TypeError, KeyError, UnicodeError, ImportError):
        pass  # Local paths and source text are not diagnostics.
    sys.stdout.write(json.dumps(result, ensure_ascii=False))
    return 0 if result["ok"] else 1

if __name__ == "__main__":
    sys.exit(main())
