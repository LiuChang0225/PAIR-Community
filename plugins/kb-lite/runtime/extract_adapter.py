"""Local deterministic extraction and structural checking for PAIR KB Lite P0.

Runs only for a new private staging directory. Import actual pinned Google KC
code, and augment it with source-coordinate/coverage observations. No model,
network, global installation, auto vault discovery, or shell command.
"""
from __future__ import annotations
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import posixpath
import re
import stat
import sys
import zipfile

MAX_ANCHORS = 1800
MAX_TEXT = 4 * 1024 * 1024
MAX_SNIPPET = 1600
# Existing source-size/anchor budgets: retain at most one source-sized cache.
# Pixel/side limits follow the qualified PAIR attachment-local input defaults;
# actual render delivery can obey a narrower current model/store config.
MAX_VISUAL_BYTES = 32 * 1024 * 1024
MAX_VISUAL_TOTAL = 32 * 1024 * 1024
MAX_VISUAL_PIXELS = 64_000_000
MAX_VISUAL_SIDE = 65_535
MAX_VISUAL_ASSETS = MAX_ANCHORS
MAX_VISUAL_OCCURRENCES = MAX_ANCHORS
FORMATS = {"pdf","docx","xlsx","pptx","md","txt"}
class Refused(Exception):
    pass

def pin(root, job, lock):
    target = job / "pinned"
    target.mkdir(mode=0o700)
    for rel, expected in lock["gitBlobs"].items():
        p = root / rel
        st = p.lstat()
        if p.is_symlink() or not stat.S_ISREG(st.st_mode) or st.st_size>1024*1024:
            raise Refused("KC_PIN_MISMATCH")
        data = p.read_bytes()
        actual=hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()
        if actual!=expected:
            raise Refused("KC_PIN_MISMATCH")
        if rel.endswith(".py"):
            (target / p.name).write_bytes(data)
        elif rel.endswith("SKILL.md"):
            (target / "INGEST.md").write_bytes(data)
    sys.path.insert(0,str(target))
    return target

def offline(event,args):
    if event.startswith("socket.") or event in {"subprocess.Popen","os.system","os.posix_spawn","os.exec"}:
        raise Refused("OFFLINE_OPERATION")

def plain(text):
    return re.sub(r"\s+"," ",str(text)).strip()[:MAX_SNIPPET]

def number_blocks(content,label):
    pattern=rf"(?m)^## {label} (\d+)\s*$"
    found=list(re.finditer(pattern,content))
    for i,m in enumerate(found):
        end=found[i+1].start() if i+1<len(found) else len(content)
        block=content[m.end():end].strip()
        block=re.sub(r"\n?---\s*$","",block).strip()
        yield int(m.group(1)),block

def from_docx(z, ex, add, warnings):
    def local(tag): return tag.rsplit("}",1)[-1]
    x=ex._safe_parse_xml(ex._read_member_bytes(z,"word/document.xml"))
    body=next((a for a in x.iter() if local(a.tag)=="body"),None)
    if body is None: warnings.add("DOCX_STRUCTURE_UNAVAILABLE");return
    ns="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    def text(node): return "".join(n.text or "" for n in node.iter(ns+"t"))
    p=0;t=0
    for ch in body:
        typ=local(ch.tag)
        if typ=="p":
            p+=1; value=text(ch)
            if value.strip():add("p-"+str(p),"docx-paragraph",{"paragraph":p,"display":f"Word paragraph {p}"},value)
        elif typ=="tbl":
            t+=1
            for i,row in enumerate(ch.findall(ns+"tr"),1):
                for j,c in enumerate(row.findall(ns+"tc"),1):
                    value=text(c)
                    if value.strip():add(f"t-{t}-r-{i}-c-{j}","docx-table-cell",{"table":t,"row":i,"column":j,"display":f"Word table {t}, row {i}, cell {j}"},value)
        elif typ not in {"sectPr","bookmarkStart","bookmarkEnd"}:
            warnings.add("DOCX_COMPLEX_STRUCTURE")
    if any(n.startswith("word/media/") or "word/header" in n or "word/footer" in n for n in z.namelist()):
        warnings.add("DOCX_NON_BODY_OR_IMAGE_UNVERIFIED")
    if any(local(n.tag) in {"fldSimple","instrText","drawing","txbxContent","ins","del","footnoteReference","commentReference"} for n in x.iter()):
        warnings.add("DOCX_COMPLEX_STRUCTURE")

def from_xlsx(z,ex,add,warnings):
    NS="{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    RN="{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
    names=set(z.namelist())
    def xml(path):return ex._safe_parse_xml(ex._read_member_bytes(z,path))
    strings=[]
    if "xl/sharedStrings.xml" in names:
        for si in xml("xl/sharedStrings.xml").findall(NS+"si"):
            strings.append("".join(n.text or "" for n in si.iter(NS+"t")))
    rels={a.attrib.get("Id"):a.attrib.get("Target") for a in xml("xl/_rels/workbook.xml.rels") if a.attrib.get("TargetMode")!="External"}
    book=xml("xl/workbook.xml")
    for si,sheet in enumerate(book.iter(NS+"sheet"),1):
        name=sheet.attrib.get("name",str(si)); target=rels.get(sheet.attrib.get(RN+"id"))
        if not target: warnings.add("XLSX_SHEET_LOCATION_UNKNOWN");continue
        path=posixpath.normpath(target.lstrip("/") if target.startswith("/") else "xl/"+target)
        if not path.startswith("xl/") or path not in names:
            warnings.add("XLSX_SHEET_LOCATION_UNKNOWN");continue
        sheet_xml=xml(path); nonempty=0
        for row in sheet_xml.iter(NS+"row"):
            vals=[]
            for cell in row.findall(NS+"c"):
                address=cell.attrib.get("r","")
                m=re.fullmatch(r"([A-Z]+)([1-9][0-9]*)",address)
                if not m: warnings.add("XLSX_CELL_LOCATION_UNKNOWN"); continue
                col=0
                for c in m.group(1):col=col*26+ord(c)-64
                vt=cell.find(NS+"v");value=vt.text if vt is not None else None
                typ=cell.attrib.get("t")
                if cell.find(NS+"f") is not None:
                    warnings.add("XLSX_FORMULAS_CACHED_NOT_RECALCULATED")
                    if value is None or value=="":warnings.add("XLSX_FORMULA_CACHE_MISSING")
                if typ=="s" and value is not None:
                    try:value=strings[int(value)]
                    except (ValueError,IndexError):warnings.add("XLSX_CELL_LOCATION_UNKNOWN");continue
                elif typ=="inlineStr":
                    value="".join(n.text or "" for n in cell.iter(NS+"t"))
                if value is not None and str(value).strip():vals.append((address,col,value))
            if not vals:continue
            nonempty+=1
            if nonempty>50:
                warnings.add("XLSX_ROWS_TRUNCATED_AT_50"); continue
            for address,col,value in vals:
                if col>100: warnings.add("XLSX_COLUMNS_TRUNCATED_AT_100");continue
                add(f"s-{si}-{address}","xlsx-cell",{"sheet":name,"cell":address,"display":f"{name}!{address}"},value, quality="exact")
        if any(local.startswith("xl/drawings/") for local in names):warnings.add("XLSX_DRAWING_IMAGE_UNVERIFIED")

def preserve_pptx_images(presentation, archive, ex, raw, job, add, warnings):
    """Preserve actual KC-extracted raster bytes tied to original placed pictures.
    The locator identifies the embedded image/shape, never the composed slide,
    crop, presentation geometry, or interpreted engineering text.
    """
    from pptx.oxml.ns import qn
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT
    from PIL import Image
    from collections import Counter
    import unicodedata
    names=Counter(archive.namelist())
    media={p for p in names if re.fullmatch(r"ppt/media/[^/\\]+",p) and not archive.getinfo(p).is_dir()}
    normalized=Counter(unicodedata.normalize("NFC",Path(p).name).casefold() for p in media)
    package_names=Counter(unicodedata.normalize("NFC",p).casefold() for p in archive.namelist())
    if any(n!=1 for n in package_names.values()):
        warnings.add("PPTX_VISUAL_RELATION_UNVERIFIED")
        return {"kind":"embedded-images","assetCount":0,"availableAnchorCount":0,
                "omittedCount":0,"unmappedMediaCount":len(media),"traversalLimited":True,"understood":False}
    found=set()
    kept={}
    used=0
    occurrences=0
    omitted=0
    visited=0
    seen=set()
    candidates=[]
    limited=False
    target=job/"visual-assets"
    def deny(code):
        nonlocal omitted
        omitted+=1
        warnings.add(code)
    def inspect_picture(shape, slide, path_ids):
        nonlocal used,occurrences,limited
        el=shape._element
        try:
            fill=el.find(qn("p:blipFill"))
            blip=fill.find(qn("a:blip")) if fill is not None else None
            rid=blip.get(qn("r:embed")) if blip is not None else None
            if not rid or blip.get(qn("r:link")):
                deny("PPTX_VISUAL_RELATION_UNVERIFIED");return
            rel=shape.part.rels[rid]
            if rel.is_external or rel.reltype!=RT.IMAGE:
                deny("PPTX_VISUAL_RELATION_UNVERIFIED");return
            member=str(rel.target_partname).lstrip("/")
            if member not in media:
                deny("PPTX_VISUAL_RELATION_UNVERIFIED");return
            found.add(member)
            name=Path(member).name
            if names[member]!=1 or normalized[unicodedata.normalize("NFC",name).casefold()]!=1:
                deny("PPTX_VISUAL_RELATION_UNVERIFIED");return
            ext=Path(name).suffix.lower()
            formats={".png":("PNG","image/png",".png"),".jpeg":("JPEG","image/jpeg",".jpg"),".jpg":("JPEG","image/jpeg",".jpg"),
                     ".webp":("WEBP","image/webp",".webp"),".gif":("GIF","image/gif",".gif")}
            if ext not in formats:
                deny("PPTX_VISUAL_FORMAT_UNSUPPORTED");return
            if archive.getinfo(member).file_size>MAX_VISUAL_BYTES:
                deny("PPTX_VISUAL_ASSET_LIMIT");return
            data=ex._read_member_bytes(archive,member,max_bytes=MAX_VISUAL_BYTES)
            dumped=raw/"assets"/"original"/name
            if (not dumped.is_file() or dumped.is_symlink() or dumped.stat().st_size!=len(data)
                    or dumped.read_bytes()!=data or rel.target_part.blob!=data):
                deny("PPTX_VISUAL_RELATION_UNVERIFIED");return
            fmt,mime,suffix=formats[ext]
            if not data:
                deny("PPTX_VISUAL_ASSET_UNVERIFIED");return
            digest=hashlib.sha256(data).hexdigest()
            asset_id="asset-"+digest
            if occurrences>=MAX_VISUAL_OCCURRENCES:
                deny("PPTX_VISUAL_ASSET_LIMIT");return
            if asset_id not in kept:
                if len(kept)>=MAX_VISUAL_ASSETS or used+len(data)>MAX_VISUAL_TOTAL:
                    deny("PPTX_VISUAL_ASSET_LIMIT");return
                with Image.open(io.BytesIO(data),formats=[fmt]) as img:
                    w,h=img.size
                    if (img.format!=fmt or not isinstance(w,int) or not isinstance(h,int) or w<=0 or h<=0
                            or w>MAX_VISUAL_SIDE or h>MAX_VISUAL_SIDE or w*h>MAX_VISUAL_PIXELS):
                        deny("PPTX_VISUAL_ASSET_LIMIT");return
                    # A first-frame qualified asset is still the original
                    # immutable bytes. Do not scan/render every animation frame.
                    animated=bool(getattr(img,"is_animated",False))
                    img.seek(0)
                    img.verify()
                with Image.open(io.BytesIO(data),formats=[fmt]) as img:
                    img.seek(0);img.load()
                asset={"assetId":asset_id,"sha256":digest,"mime":mime,"size":len(data),"width":w,"height":h,
                       "animated":animated,"framePolicy":"first-frame"}
            else:
                asset=kept[asset_id]
                if asset["mime"]!=mime:
                    deny("PPTX_VISUAL_ASSET_UNVERIFIED");return
            shape_path=".".join(map(str,path_ids))
            anchor_id=f"slide-{slide}-image-"+shape_path.replace(".","-")
            if anchor_id in seen or len(anchor_id)>128:
                deny("PPTX_VISUAL_RELATION_UNVERIFIED");return
            if not add(anchor_id,"pptx-image",{"slide":slide,"shapeIdPath":shape_path,
                       "display":f"Slide {slide}, embedded image {shape_path} (original raster, not rendered slide"+(", first frame only)" if asset["animated"] else ")")},
                       "",visual={"kind":"embedded-image"},asset=asset):
                deny("PPTX_VISUAL_ASSET_LIMIT");return
            if asset_id not in kept:
                target.mkdir(mode=0o700,exist_ok=True)
                with (target/(asset_id+suffix)).open("xb") as stream:stream.write(data)
                kept[asset_id]=asset;used+=len(data)
            if asset["animated"]:warnings.add("PPTX_VISUAL_FIRST_FRAME_ONLY")
            seen.add(anchor_id);occurrences+=1
        except (OSError,ValueError,KeyError,TypeError,AttributeError,Image.DecompressionBombError):
            deny("PPTX_VISUAL_ASSET_UNVERIFIED")
    def walk(shapes, slide, parents=()):
        nonlocal visited,limited
        for shape in shapes:
            visited+=1
            if len(parents)>=12 or visited>8192:
                limited=True;return
            try:sid=shape.shape_id
            except Exception:limited=True;continue
            if not isinstance(sid,int) or sid<=0 or sid>4294967295:
                limited=True;continue
            path_ids=(*parents,sid)
            tag=shape._element.tag
            if tag==qn("p:pic"):
                if len(candidates)<8192:candidates.append((shape,slide,path_ids))
                else:limited=True
            elif tag==qn("p:grpSp"):walk(shape.shapes,slide,path_ids)
            if limited and visited>8192:return
    for i,slide in enumerate(presentation.slides,1):
        walk(slide.shapes,i)
        if limited and visited>8192:break
    # A malformed duplicate shape identifier cannot prove exact placement;
    # reject each duplicate rather than picking the first occurrence.
    placements=Counter((slide,path_ids) for _,slide,path_ids in candidates)
    for shape,slide,path_ids in candidates:
        if placements[(slide,path_ids)]!=1:deny("PPTX_VISUAL_RELATION_UNVERIFIED")
        else:inspect_picture(shape,slide,path_ids)
    unmapped=len(media-found)
    if limited:warnings.add("PPTX_VISUAL_TRAVERSAL_LIMIT")
    if media or occurrences or omitted:
        warnings.add("PPTX_VISUAL_CONTENT_NOT_INTERPRETED")
    if unmapped:warnings.add("PPTX_VISUAL_ASSETS_UNMAPPED")
    return {"kind":"embedded-images","assetCount":len(kept),"availableAnchorCount":occurrences,
            "omittedCount":omitted,"unmappedMediaCount":unmapped,"traversalLimited":limited,"understood":False}

def extract(job,req):
    import extract_source as ex
    source=job/("original."+req["format"])
    fmt=req["format"]
    if fmt not in FORMATS or not source.is_file() or source.is_symlink():raise Refused("INPUT_INVALID")
    vault=job/"extract-vault"; raw=vault/"raw"; (raw/"assets").mkdir(parents=True)
    anchors=[];warnings=set();visual_coverage=None
    def add(aid,kind,locator,value,quality="exact",**metadata):
        if len(anchors)>=MAX_ANCHORS: warnings.add("ANCHOR_LIMIT_REACHED");return False
        if len(str(value))>MAX_SNIPPET: warnings.add("ANCHOR_EXCERPT_BOUNDED")
        anchors.append({"anchorId":aid,"locatorType":kind,"locator":locator,"locatorQuality":quality,"snippet":plain(value),**metadata})
        return True
    if fmt in {"md","txt"}:
        content=source.read_text("utf-8")
        lines=content.splitlines()
        for k in range(0,len(lines),6):
            end=min(k+6,len(lines));add(f"l-{k+1}-{end}","md-lines",{"lineStart":k+1,"lineEnd":end,"display":f"Lines {k+1}–{end}"},"\n".join(lines[k:end]))
        if not content.strip():warnings.add("NO_EXTRACTABLE_TEXT")
    else:
        if fmt=="pdf":
            try: import pypdf
            except ImportError: raise Refused("PDF_PARSER_UNAVAILABLE")
        fn={"pdf":ex.extract_pdf,"docx":ex.extract_docx,"xlsx":ex.extract_xlsx,"pptx":ex.extract_pptx}[fmt]
        try: ok=fn(source,vault)
        except Exception: ok=False
        output=raw/"original.md"
        if not ok or not output.is_file():raise Refused("EXTRACTION_FAILED")
        if output.stat().st_size>MAX_TEXT:raise Refused("EXTRACT_LIMIT")
        content=output.read_text("utf-8")
        if not content.strip():warnings.add("NO_EXTRACTABLE_TEXT")
        if fmt=="pdf":
            pages=list(number_blocks(content,"Page"))
            try:
                reader=pypdf.PdfReader(source)
                page_count=len(reader.pages)
                direct={}
                valid_pages=set()
                # Independent PDF structural page identity; text extraction or
                # generated-heading mismatch must never fabricate a page snippet.
                for j in range(min(page_count,MAX_ANCHORS)):
                    try:
                        pg=reader.pages[j]
                        valid_pages.add(j+1)
                        direct[j+1]=(pg.extract_text() or "").strip()
                        if not direct[j+1]:warnings.add("PDF_PAGE_WITHOUT_TEXT")
                        if len(pg.images)>0:warnings.add("PDF_IMAGES_NOT_OCR_VERIFIED")
                    except Exception:warnings.add("PDF_PAGE_OR_VISUAL_COVERAGE_UNKNOWN")
                norm=lambda x: re.sub(r"\s+"," ",x).strip()
                text_map={i:t for i,t in pages}
                mapped=([i for i,_ in pages]==list(range(1,page_count+1))
                       and len(direct)==min(page_count,MAX_ANCHORS)
                       and all(norm(text_map.get(i,""))==norm(t) for i,t in direct.items()))
                if not mapped:warnings.add("PDF_PAGE_MAP_UNVERIFIED")
                if valid_pages and not any(direct.values()):warnings.add("NO_EXTRACTABLE_TEXT")
                count=0
                for i in sorted(valid_pages):
                    snippet=direct.get(i,"") if mapped else ""
                    if add(f"page-{i}","pdf-page",{"page":i,"display":f"PDF page {i}"},snippet,
                           visual={"kind":"document-page","page":i}):count+=1
                if count<page_count:warnings.add("PDF_VISUAL_PAGE_COVERAGE_PARTIAL")
                visual_coverage={"kind":"document-pages","assetCount":0,"availableAnchorCount":count,
                                 "omittedCount":page_count-count,"totalPageCount":page_count,"understood":False}
            except Exception:
                warnings.add("PDF_PAGE_OR_VISUAL_COVERAGE_UNKNOWN")
        else:
            if not ex.validate_safe_ooxml_zip(source):raise Refused("EXTRACTION_FAILED")
            with zipfile.ZipFile(source) as z:
                if fmt=="docx":from_docx(z,ex,add,warnings)
                elif fmt=="xlsx":
                    from_xlsx(z,ex,add,warnings)
                    if "[TRUNCATED:" in content:warnings.add("XLSX_EXTRACT_TRUNCATED")
                elif fmt=="pptx":
                    slides=list(number_blocks(content,"Slide"))
                    presentation=None
                    # python-pptx resolves the original presentation slide-id order;
                    # text heading numbers alone are not source coordinates.
                    try:
                        from pptx import Presentation
                        presentation=Presentation(source)
                        norm=lambda x: re.sub(r"\s+"," ",x).strip()
                        if [i for i,_ in slides]!=list(range(1,len(presentation.slides)+1)):raise Refused("PPTX_SLIDE_MAP_UNVERIFIED")
                        for (i,txt),slide in zip(slides,presentation.slides):
                            markers=[]
                            for shape in slide.shapes:
                                if shape.has_text_frame and norm(shape.text_frame.text):markers.append(norm(shape.text_frame.text))
                                if shape.has_table:
                                    for row in shape.table.rows:
                                        for cell in row.cells:
                                            if norm(cell.text):markers.append(norm(cell.text))
                            # At least one independently read original text marker
                            # must be present; otherwise no exact anchor emitted.
                            body=norm(txt)
                            if markers and all(m in body for m in markers):add(f"slide-{i}","pptx-slide",{"slide":i,"display":f"Slide {i}"},txt)
                            else:warnings.add("PPTX_SLIDE_MAP_UNVERIFIED")
                    except Exception:warnings.add("PPTX_SLIDE_MAP_UNVERIFIED")
                    # Resolve actual presentation-order shape relations independently
                    # of text headings, so image-only slides remain addressable.
                    # KC has already unpacked the raw media; only byte-equal,
                    # checked embedded raster occurrences get new evidence IDs.
                    before_visual=len(anchors)
                    try:
                        if presentation is None:presentation=Presentation(source)
                        visual_coverage=preserve_pptx_images(presentation,z,ex,raw,job,add,warnings)
                    except ImportError:warnings.add("PPTX_VISUAL_ADAPTER_UNAVAILABLE")
                    except Exception:
                        # Keep independently qualified text. No partially
                        # discovered visual records or claims are committed.
                        del anchors[before_visual:]
                        warnings.add("PPTX_VISUAL_EXTRACTION_FAILED")
                    # Upstream's scratch inventory count is not the count of
                    # admitted evidence. Never point a caller at discarded
                    # scratch media or imply that all listed media were kept.
                    content=content.replace(" (saved to `raw/assets/original/`)"," (KC scratch inventory; use registered exact evidence anchors for admitted embedded rasters)",1)
        if not any(a.get("snippet") for a in anchors):warnings.add("NO_RELIABLE_TEXT_ANCHORS")
    if len(content.encode("utf-8"))>MAX_TEXT:raise Refused("EXTRACT_LIMIT")
    anchors.insert(0,{"anchorId":"file","locatorType":"file","locator":{"display":"Original file"},"locatorQuality":"file-level","snippet":""})
    if any(x in warnings for x in {"NO_EXTRACTABLE_TEXT","NO_RELIABLE_TEXT_ANCHORS"}):kind="unavailable"
    else:kind="partial" if warnings else "complete"
    (job/"extracted.md").write_text(content,"utf-8")
    (job/"anchors.json").write_text(json.dumps(anchors,ensure_ascii=False),"utf-8")
    result={"coverage":{"kind":kind,"warnings":sorted(warnings),"textOnly":True},"anchorCount":len(anchors)}
    if visual_coverage is not None:result["visualCoverage"]=visual_coverage
    return result

def inspect(root,req,script_dir):
    import yaml
    from vault_lint import run_vault_lint
    findings=[];notes=[]; changed=set(req.get("changed",[])); allowed=req.get("allowed",{}); known=req.get("known",{}); native=req.get("nativeCanonical") is True; native_operation=req.get("nativeOperation") is True; native_authoring=req.get("nativeAuthoring") is True
    if not isinstance(known,dict) or not isinstance(allowed,dict):raise Refused("REVIEW_REQUEST_INVALID")
    def bad(path,code):findings.append({"path":path,"code":code})
    for file in sorted((root/"wiki").rglob("*.md")):
        rel=file.relative_to(root).as_posix()
        if file.name=="index.md":continue
        text=file.read_text("utf-8")
        fm=re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|\Z)",text,re.S)
        if not fm:
            if native and (native_operation or rel not in changed):
                notes.append({"path":rel,"title":file.stem,"evidence":[],"provenance":"unverified"});continue
            bad(rel,"FRONTMATTER_REQUIRED");continue
        try: meta=yaml.safe_load(fm.group(1))
        except Exception:bad(rel,"INVALID_FRONTMATTER");continue
        if not isinstance(meta,dict):bad(rel,"INVALID_FRONTMATTER");continue
        if native_authoring and rel in changed and meta.get("verified"):bad(rel,"AGENT_CANNOT_STAMP_HUMAN_REVIEW")
        if native and "x-pair-evidence" not in meta and (native_operation or rel not in changed):
            notes.append({"path":rel,"title":str(meta.get("title") or file.stem),"evidence":[],"provenance":"unverified"});continue
        if not all(isinstance(meta.get(k),str) and meta.get(k).strip() for k in ("title","description","type","status")):bad(rel,"REQUIRED_NOTE_FIELDS")
        generated=meta.get("generated")
        if not isinstance(generated,dict) or not generated.get("by") or not generated.get("at"):bad(rel,"GENERATION_METADATA_REQUIRED")
        if rel in changed and meta.get("verified") and not native_operation:bad(rel,"AGENT_CANNOT_STAMP_HUMAN_REVIEW")
        refs=meta.get("x-pair-evidence")
        if not isinstance(refs,list) or not refs or len(refs)>256:bad(rel,"STRUCTURED_EVIDENCE_REQUIRED");continue
        resolved=[]
        for item in refs:
            if not isinstance(item,dict) or not all(isinstance(item.get(k),str) for k in ("docId","versionId","anchorId")):
                bad(rel,"INVALID_EVIDENCE");continue
            doc,ver,anchor=(item[k] for k in ("docId","versionId","anchorId"));key=doc+"/"+ver
            if anchor not in known.get(key,[]):bad(rel,"EVIDENCE_NOT_FOUND");continue
            if rel in changed and anchor not in allowed.get(key,[]):bad(rel,"SOURCE_NOT_IN_DRAFT_SCOPE");continue
            resolved.append({"docId":doc,"versionId":ver,"anchorId":anchor})
        resources=meta.get("sources")
        listed={a.get("resource") for a in resources if isinstance(a,dict) and isinstance(a.get("resource"),str)} if isinstance(resources,list) else set()
        for e in resolved:
            if "/raw/"+e["docId"]+"/"+e["versionId"]+".md" not in listed:bad(rel,"OKF_SOURCE_REFERENCE_REQUIRED")
        if req.get("templateId")=="product-v1" and not native_operation:
            prod=meta.get("x-pair-product")
            if not isinstance(prod,dict) or not all(isinstance(prod.get(k),str) and prod.get(k).strip() for k in ("product","variant","topic","conditions")):bad(rel,"PRODUCT_TEMPLATE_FIELDS_REQUIRED")
        schema=req.get("templateSchema")
        if isinstance(schema,dict) and not schema.get("stock",True) and not native_operation:
            custom=meta.get("x-pair-template")
            if not isinstance(custom,dict) or custom.get("templateId")!=schema.get("templateId") or custom.get("version")!=schema.get("version"):
                bad(rel,"CUSTOM_TEMPLATE_VERSION_REQUIRED")
            else:
                classification=custom.get("classification")
                levels=schema.get("levels",[])
                def value_ok(value):return isinstance(value,str) and 0<len(value.strip())<=160
                if (not isinstance(classification,list) or len(classification)!=len(levels)
                        or any(not isinstance(item,dict) or item.get("levelId")!=level.get("id") or not value_ok(item.get("value")) for item,level in zip(classification,levels))):
                    bad(rel,"CUSTOM_TEMPLATE_CLASSIFICATION_REQUIRED")
                fields=custom.get("fields")
                missing=custom.get("unknownFields",[])
                permitted={f["id"] for f in schema.get("fields",[])}
                unknown=set()
                if not isinstance(missing,list) or len(missing)>32:
                    bad(rel,"CUSTOM_TEMPLATE_UNKNOWN_DECLARATION_INVALID")
                else:
                    for x in missing:
                        if (not isinstance(x,dict) or x.get("id") not in permitted or x.get("id") in unknown
                                or not value_ok(x.get("reason"))):
                            bad(rel,"CUSTOM_TEMPLATE_UNKNOWN_DECLARATION_INVALID")
                        else:unknown.add(x["id"])
                if not isinstance(fields,dict):
                    bad(rel,"CUSTOM_TEMPLATE_FIELDS_REQUIRED")
                else:
                    if set(fields)-permitted:bad(rel,"CUSTOM_TEMPLATE_UNKNOWN_FIELD")
                    for f in schema.get("fields",[]):
                        value=fields.get(f["id"])
                        if f["id"] in unknown:
                            if value is not None and value!="":bad(rel,"CUSTOM_TEMPLATE_UNKNOWN_CONFLICT:"+f["id"])
                        elif f.get("required") and not value_ok(value):
                            bad(rel,"CUSTOM_TEMPLATE_FIELD_REQUIRED:"+f["id"])
                        elif value is not None and (not value_ok(value) or f.get("type")=="enum" and value not in f.get("options",[])):
                            bad(rel,"CUSTOM_TEMPLATE_FIELD_INVALID:"+f["id"])
        notes.append({"path":rel,"title":str(meta.get("title",""))[:200],"evidence":resolved})
    with contextlib.redirect_stdout(io.StringIO()):
        result=run_vault_lint(root,auto_fix=False,as_json=True)
    keys=("broken_links","orphan_notes","missing_from_index","conformance_errors")
    for k in keys:
        count=len(result.get(k,[]))
        if count:findings.append({"code":"OKF_"+k.upper(),"count":count,**({"nonBlocking":True} if native else {})})
    return {"canApprove":not any(not x.get("nonBlocking") for x in findings) and (native or bool(result.get("is_healthy",False))),"findings":findings,"notes":notes,
            "lint":{"healthy":bool(result.get("is_healthy",False)),**{k:len(result.get(k,[])) for k in keys}}}

def manual_edit(req):
    import yaml
    note=req.get("note")
    body=req.get("body")
    actor=req.get("actor")
    when=req.get("at")
    if not isinstance(note,str) or not isinstance(body,str) or len(body.encode("utf-8"))>512*1024:
        raise Refused("INVALID_MANUAL_EDIT")
    if not isinstance(actor,str) or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}",actor):
        raise Refused("INVALID_MANUAL_EDIT")
    match=re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|\Z)",note,re.S)
    if not match:raise Refused("FRONTMATTER_REQUIRED")
    meta=yaml.safe_load(match.group(1))
    if not isinstance(meta,dict) or not isinstance(meta.get("x-pair-evidence"),list):raise Refused("INVALID_MANUAL_EDIT")
    # The editor submits body only. No new sources or claims of human verification
    # in metadata; trusted provenance is preserved and prior approval becomes stale.
    meta.pop("verified",None)
    meta["generated"]={"by":"human-draft:"+actor,"at":when}
    result="---\n"+yaml.safe_dump(meta,sort_keys=False,allow_unicode=True)+"---\n\n"+body.strip()+"\n"
    return {"markdown":result}

def main():
    out={"ok":False,"error":"LOCAL_PARSER_FAILED"}
    with contextlib.redirect_stdout(io.StringIO()):
        try:
            lock=json.loads(Path(__file__).with_name("extract-lock.json").read_text())
            job,upstream=map(Path,sys.argv[1:3]);req=json.loads(sys.stdin.buffer.read(8*1024*1024+1))
            if not job.is_absolute() or not job.is_dir() or not upstream.is_absolute() or not upstream.is_dir():raise Refused("INVALID_RUNTIME")
            target=pin(upstream,job,lock)
            os.environ.update({"HOME":str(job),"USERPROFILE":str(job),"OBSIDIAN_VAULT_PATH":str(job/"extract-vault"),"KC_VAULT_PATH":str(job/"extract-vault")})
            sys.addaudithook(offline)
            if req.get("kind")=="extract": result=extract(job,req)
            elif req.get("kind")=="inspect": result=inspect(job/"candidate",req,target)
            elif req.get("kind")=="manual-edit":result=manual_edit(req)
            elif req.get("kind")=="instruction":result={"skill":(target/"INGEST.md").read_text("utf-8")}
            else:raise Refused("INVALID_WORKER_REQUEST")
            out={"ok":True,**result}
        except Refused as e:out={"ok":False,"error":str(e)}
        except Exception:pass
    sys.stdout.write(json.dumps(out,ensure_ascii=False))
    return 0 if out["ok"] else 1
if __name__=="__main__":sys.exit(main())
