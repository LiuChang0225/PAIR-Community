"""PAIR shared structural document processing provider — no independent parser.
Uses the same installed pypdf/python-docx/python-pptx/openpyxl/Pillow libraries
as the PAIR R&D skills. Source-coordinate normalization only, offline.
"""
from __future__ import annotations
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import stat
import sys
import zipfile

# Match native OfficeKit default maxInputBytes/maxOutputBytes (50/100 MiB),
# not KB-specific storage limits. Output limits are hard failures, never clipping.
# Bound OOXML archive expansion as in pinned KC.
MAX_SOURCE = 50 * 1024 * 1024
MAX_RESULT = 100 * 1024 * 1024
MAX_ZIP_MEMBER = 100 * 1024 * 1024
MAX_ZIP_TOTAL = 500 * 1024 * 1024
MAX_ZIP_ENTRIES = 2000
# Explicit per-call spreadsheet work budget. Narrow the requested range on refusal.
MAX_CELLS = 1_000_000
RASTER = {"PNG":"image/png","JPEG":"image/jpeg","GIF":"image/gif","WEBP":"image/webp"}

class Refused(Exception):
    pass

def bad(code):
    raise Refused(code)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def deny_network(event, args):
    if event.startswith("socket.") or event in {"subprocess.Popen","os.system","os.posix_spawn","os.exec"}:
        bad("DOCUMENT_OFFLINE_REQUIRED")

def md_cell(value):
    return str(value).replace("|","\\|").replace("\r\n","\n").replace("\n","<br>")

def table(lines):
    if not lines:return ""
    return "\n".join(["| "+" | ".join(map(md_cell,row))+" |" for row in lines[:1]] + ["|"+"---|"*len(lines[0])] + ["| "+" | ".join(map(md_cell,row))+" |" for row in lines[1:]])

def zip_preflight(source):
    # This is a container admission check, not a document parser. No extraction
    # into the filesystem and no following external relationships.
    with zipfile.ZipFile(source) as z:
        infos=z.infolist();seen=set();total=0
        if len(infos)>MAX_ZIP_ENTRIES:bad("DOCUMENT_CONTAINER_LIMIT")
        for info in infos:
            n=info.filename
            key=n.casefold()
            if (not n or n.startswith(("/", "\\")) or "\\" in n or "\0" in n or
                ":" in n or ".." in PurePosixPath(n).parts or ".." in PureWindowsPath(n).parts or key in seen or
                info.flag_bits&1 or stat.S_ISLNK(info.external_attr>>16) or info.compress_type not in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED)):
                bad("DOCUMENT_CONTAINER_INVALID")
            seen.add(key);total+=info.file_size
            if info.file_size>MAX_ZIP_MEMBER or total>MAX_ZIP_TOTAL:bad("DOCUMENT_CONTAINER_LIMIT")
            if info.is_dir():continue
            is_xml=info.filename.lower().endswith((".xml",".rels"))
            tail=b"";count=0
            # The ordinary ZIP library performs CRC validation; stream all
            # members so metadata size alone cannot admit invalid contents.
            with z.open(info) as f:
                while chunk:=f.read(65536):
                    count+=len(chunk)
                    if count>MAX_ZIP_MEMBER or count>info.file_size:bad("DOCUMENT_CONTAINER_LIMIT")
                    if count>1024*1024 and (not info.compress_size or count/info.compress_size>100):
                        bad("DOCUMENT_CONTAINER_LIMIT")
                    if is_xml:
                        block=(tail+chunk).replace(b"\0",b"").upper()
                        if re.search(rb"<!\s*(?:DOCTYPE|ENTITY)\b",block):bad("DOCUMENT_CONTAINER_INVALID")
                        tail=(tail+chunk)[-256:]
            if count!=info.file_size:bad("DOCUMENT_CONTAINER_INVALID")
    return seen

def requested_indexes(options,key,total):
    rows=options.get(key)
    if rows is None:return list(range(1,total+1))
    if not rows or any(type(n) is not int or not 1<=n<=total for n in rows) or len(set(rows))!=len(rows):
        bad("DOCUMENT_SELECTION_INVALID")
    # Publication follows actual source order, not input ordering.
    return sorted(rows)

class Output:
    def __init__(self,job):
        self.job=job;self.lines=[];self.anchors=[];self.assets={}
        self.warnings=set();self.requested={};self.processed={};self.omitted={}
        self.readable=0;self.text_bytes=0;self.anchor_bytes=0;self.asset_bytes=0
    def warn(self,code):self.warnings.add(code)
    def budget(self):
        if self.text_bytes+self.anchor_bytes+self.asset_bytes>MAX_RESULT:bad("DOCUMENT_RESULT_TOO_LARGE")
    def add_line(self,text):
        self.text_bytes+=len(text.encode("utf-8"))+2
        self.budget()
        self.lines.append(text)
    def anchor(self,aid,kind,locator,text,quality="exact"):
        # The visible snippet is exact underlying extracted text, not a paraphrase.
        # Its bounded preview is labelled, and full exact text is digest sealed.
        row={"anchorId":aid,"locatorType":kind,"locator":locator,"locatorQuality":quality,
             "snippet":text[:1600],"textSha256":digest(text.encode("utf-8"))}
        if len(text)>1600:row["snippetTruncated"]=True
        self.anchor_bytes+=len(json.dumps(row,ensure_ascii=False).encode("utf-8"))
        self.budget()
        self.anchors.append(row)
        if text.strip():self.readable+=1
    def picture(self,shape,slide,ids):
        from pptx.oxml.ns import qn
        from pptx.opc.constants import RELATIONSHIP_TYPE as RT
        from PIL import Image
        try:
            el=shape._element;fill=el.find(qn("p:blipFill"));blip=fill.find(qn("a:blip")) if fill is not None else None
            rid=blip.get(qn("r:embed")) if blip is not None else None
            if not rid or blip.get(qn("r:link")):raise ValueError()
            relation=shape.part.rels[rid]
            if relation.is_external or relation.reltype!=RT.IMAGE:raise ValueError()
            data=relation.target_part.blob
            if len(data)>MAX_RESULT:bad("DOCUMENT_RESULT_TOO_LARGE")
            with Image.open(io.BytesIO(data),formats=list(RASTER)) as img:
                media=RASTER.get(img.format);w,h=img.size
                if not media or not (1<=w<=65535 and 1<=h<=65535 and w*h<=64_000_000):raise ValueError()
                animated=bool(getattr(img,"is_animated",False));img.seek(0);img.verify()
            with Image.open(io.BytesIO(data),formats=list(RASTER)) as img:
                img.seek(0);img.load()
        except Refused:raise
        except Exception:
            self.warn("PPTX_IMAGE_UNAVAILABLE");return
        sha=digest(data);asset_id="asset-"+sha
        shape_path=".".join(map(str,ids));loc={"slide":slide,"shapeIdPath":shape_path}
        if asset_id not in self.assets:
            self.asset_bytes+=len(data)
            self.budget()
            (self.job/asset_id).write_bytes(data)
            self.assets[asset_id]={"assetId":asset_id,"sha256":sha,"size":len(data),"mime":media,
                "width":w,"height":h,"animated":animated,"framePolicy":"first-frame","locations":[]}
        self.assets[asset_id]["locations"].append(loc)
        anchor={"anchorId":f"slide-{slide}-image-"+shape_path.replace(".","-"),"locatorType":"pptx-image","locator":loc,
            "locatorQuality":"exact","snippet":"","textSha256":digest(b""),"assetId":asset_id}
        self.anchor_bytes+=len(json.dumps(anchor,ensure_ascii=False).encode("utf-8"));self.budget();self.anchors.append(anchor)
        self.warn("PPTX_VISUAL_NOT_INTERPRETED")
        if animated:self.warn("PPTX_IMAGE_FIRST_FRAME_ONLY")
        self.add_line(f"[Embedded original raster — slide {slide}, shape {shape_path}, asset {asset_id}]")
    def selection(self,key,total,rows):
        self.requested[key]=rows;self.processed[key]=len(rows);self.omitted[key]=total-len(rows)
        if self.omitted[key]:self.warn("DOCUMENT_SELECTION_PARTIAL")
    def result(self):
        if not self.readable:self.warn("NO_EXTRACTABLE_TEXT")
        # No claim of visual/OCR fact verification. Complete = requested
        # structural extraction without known omissions, not semantic fidelity.
        coverage={"kind":"unavailable" if not self.readable else ("partial" if self.warnings else "complete"),
            "scope":"structural-text-and-original-raster","warnings":sorted(self.warnings),
            "requested":self.requested,"processed":self.processed,"omitted":self.omitted}
        markdown="\n\n".join(self.lines)+"\n" if self.lines else ""
        return {"markdown":markdown,"anchors":self.anchors,"assets":list(self.assets.values()),"coverage":coverage}

def pdf(source,opt,out):
    from pypdf import PdfReader
    doc=PdfReader(source)
    if doc.is_encrypted:bad("DOCUMENT_ENCRYPTED")
    pages=requested_indexes(opt,"pages",len(doc.pages))
    out.selection("pages",len(doc.pages),pages)
    for i in pages:
        p=doc.pages[i-1]
        text=p.extract_text() or ""
        out.add_line(f"## Page {i}")
        out.add_line(text)
        out.anchor(f"page-{i}","pdf-page",{"page":i,"display":f"PDF page {i}"},text)
        if not text.strip():out.warn("PDF_PAGE_WITHOUT_TEXT")
        try:
            if len(p.images):out.warn("PDF_IMAGES_NOT_OCR_VERIFIED")
        except Exception:out.warn("PDF_VISUAL_COVERAGE_UNKNOWN")
    out.warn("PDF_LAYOUT_NOT_VERIFIED")

def docx(source,opt,out,names):
    from docx import Document
    from docx.text.paragraph import Paragraph
    from docx.table import Table, _Cell
    from docx.oxml.ns import qn
    document=Document(source)
    ps=ts=0
    # Library's supported ordered body traversal; physical tc rows are used for
    # locators so merged-grid aliases are not falsely duplicated as new cells.
    for block in document.iter_inner_content():
        if isinstance(block,Paragraph):
            ps+=1;text=block.text
            name=block.style.name if block.style else ""
            m=re.fullmatch(r"Heading (\d+)",name)
            level=min(int(m.group(1)),6) if m else 0
            if text.strip():
                out.add_line(("#"*level+" " if level else "")+text)
                out.anchor(f"p-{ps}","docx-paragraph",{"paragraph":ps,"display":f"Word paragraph {ps}",**({"headingLevel":level} if level else {})},text)
        elif isinstance(block,Table):
            ts+=1;grid=[]
            for i,row in enumerate(block._tbl.tr_lst,1):
                vals=[]
                for j,tc in enumerate(row.tc_lst,1):
                    c=_Cell(tc,block);text=c.text
                    vals.append(text)
                    if text.strip():
                        out.anchor(f"t-{ts}-r-{i}-c-{j}","docx-table-cell",{"table":ts,"row":i,"column":j,"columnKind":"physical-cell-ordinal","display":f"Word table {ts}, row {i}, physical cell {j}"},text)
                    if c.tables:out.warn("DOCX_NESTED_TABLE_NOT_EXTRACTED")
                    if tc.xpath(".//w:gridSpan|.//w:vMerge"):out.warn("DOCX_MERGED_TABLE_GRID_NOT_RECONSTRUCTED")
                grid.append(vals)
            out.add_line(f"<!-- Table {ts} -->")
            width=max(map(len,grid),default=0)
            out.add_line(table([r+[""]*(width-len(r)) for r in grid]))
    out.processed.update(paragraphs=ps,tables=ts)
    if any(n.startswith(("word/media/","word/header","word/footer","word/comments","word/footnotes","word/endnotes")) for n in names):
        out.warn("DOCX_NON_BODY_OR_IMAGE_UNVERIFIED")
    if any(e.tag.rsplit("}",1)[-1] in {"fldSimple","instrText","drawing","txbxContent","ins","del","sdt","altChunk","footnoteReference","commentReference"} for e in document.element.iter()):
        out.warn("DOCX_COMPLEX_STRUCTURE_UNVERIFIED")

def pptx(source,opt,out,names):
    from pptx import Presentation
    from pptx.enum.shapes import MSO_SHAPE_TYPE
    prs=Presentation(source);slides=requested_indexes(opt,"slides",len(prs.slides));out.selection("slides",len(prs.slides),slides)
    out.requested["notes"]=opt.get("notes",False);out.processed["notes"]=0;omitted_notes=0
    def traverse(shapes,index,slide_text,parents=()):
        # Original placed shape IDs, not an invented visual coordinate.
        if len(parents)>32:bad("DOCUMENT_CONTAINER_LIMIT")
        ids=[shape.shape_id for shape in shapes]
        if len(set(ids))!=len(ids):bad("DOCUMENT_CONTAINER_INVALID")
        for shape in shapes:
            p=(*parents,shape.shape_id);loc={"slide":index,"shapeIdPath":".".join(map(str,p))}
            aid=f"slide-{index}-shape-"+"-".join(map(str,p))
            if shape.shape_type==MSO_SHAPE_TYPE.GROUP:
                traverse(shape.shapes,index,slide_text,p);continue
            if shape.has_text_frame:
                value=shape.text_frame.text
                if value.strip():
                    slide_text.append(value);out.add_line(value);out.anchor(aid,"pptx-shape",loc,value)
            if shape.has_table:
                grid=[]
                for r,row in enumerate(shape.table.rows,1):
                    vals=[]
                    for c,cell in enumerate(row.cells,1):
                        value=cell.text;vals.append(value)
                        if cell.is_spanned:out.warn("PPTX_MERGED_TABLE_GRID_UNVERIFIED");continue
                        if value.strip():
                            slide_text.append(value);out.anchor(f"{aid}-r-{r}-c-{c}","pptx-table-cell",{**loc,"row":r,"column":c},value)
                    grid.append(vals)
                out.add_line(table(grid))
            if shape._element.tag.endswith("}pic"):
                out.picture(shape,index,p)
            elif not shape.has_text_frame and not shape.has_table:
                if shape.shape_type not in (MSO_SHAPE_TYPE.LINE,):
                    out.warn("PPTX_NON_TEXT_SHAPE_NOT_INTERPRETED")
    for i in slides:
        slide=prs.slides[i-1]
        out.add_line(f"## Slide {i}");start=len(out.lines)
        slide_text=[];traverse(slide.shapes,i,slide_text)
        out.anchor(f"slide-{i}","pptx-slide",{"slide":i,"display":f"Slide {i}"},"\n".join(slide_text))
        if slide.has_notes_slide:
            frame=slide.notes_slide.notes_text_frame
            if frame is None:out.warn("PPTX_NOTES_UNAVAILABLE")
            else:
                value=frame.text
                if value.strip():
                    if opt.get("notes",False):
                        out.add_line("Speaker notes:\n"+value)
                        out.anchor(f"slide-{i}-notes","pptx-notes",{"slide":i,"display":f"Slide {i} speaker notes"},value)
                        out.processed["notes"]+=1
                    else:omitted_notes+=1
        # Slide locator is independent of render/layout fidelity.
        if len(out.lines)==start:out.warn("PPTX_SLIDE_WITHOUT_EXTRACTABLE_CONTENT")
    out.omitted["notes"]=omitted_notes
    if omitted_notes:out.warn("PPTX_NOTES_NOT_REQUESTED")
    if any(n.startswith(("ppt/charts/","ppt/diagrams/","ppt/embeddings/")) for n in names):out.warn("PPTX_NON_TEXT_CONTENT_UNVERIFIED")
    out.warn("PPTX_LAYOUT_NOT_VERIFIED")

def actual_sheet_extent(ws):
    """Discover actual stored cells using the pinned openpyxl row parser.

    The optional worksheet dimension ref is only a producer hint. In read-only
    mode openpyxl uses it to bound iter_rows(), so stale refs can hide otherwise
    valid later data. Scan stored rows without constructing their dense gaps;
    then the existing selected-rectangle budget controls actual rendering.
    """
    from openpyxl.worksheet._reader import WorkSheetParser
    max_row=max_col=1
    previous_row=0
    try:
        with ws._get_source() as src:
            parser=WorkSheetParser(src,ws._shared_strings,
                data_only=ws.parent.data_only,epoch=ws.parent.epoch,
                date_formats=ws.parent._date_formats,
                timedelta_formats=ws.parent._timedelta_formats)
            for row, cells in parser.parse():
                if type(row) is not int or not previous_row<row<=1048576:
                    bad("DOCUMENT_SHEET_EXTENT_UNAVAILABLE")
                previous_row=row
                columns=set()
                for cell in cells:
                    col=cell["column"]
                    # Reject contradictory/duplicated coordinates rather
                    # than silently dropping or relabelling a stored cell.
                    if cell["row"]!=row or type(col) is not int or not 1<=col<=16384 or col in columns:
                        bad("DOCUMENT_SHEET_EXTENT_UNAVAILABLE")
                    columns.add(col)
                    max_row=max(max_row,row)
                    max_col=max(max_col,col)
        # Same public reset used by original KC. Explicit rendering bounds
        # below now come solely from actual source records or user selection.
        ws.reset_dimensions()
        return max_row,max_col
    except Refused:raise
    except Exception:bad("DOCUMENT_SHEET_EXTENT_UNAVAILABLE")

def xlsx(source,opt,out,names):
    from openpyxl import load_workbook
    from openpyxl.utils.cell import range_boundaries,get_column_letter
    workbook=load_workbook(io.BytesIO(source.read_bytes()),read_only=True,data_only=False,keep_links=False)
    values=load_workbook(io.BytesIO(source.read_bytes()),read_only=True,data_only=True,keep_links=False) if opt.get("values",False) else None
    try:
        sheets=opt.get("sheets",workbook.sheetnames)
        if not sheets or len(set(sheets))!=len(sheets) or any(s not in workbook.sheetnames for s in sheets):bad("DOCUMENT_SELECTION_INVALID")
        sheets=[s for s in workbook.sheetnames if s in sheets]
        out.selection("sheets",len(workbook.sheetnames),sheets)
        out.requested.update(values=opt.get("values",False));out.processed["sheetRanges"]=[]
        out.omitted["rowsBySheet"]={};work_cells=0
        for name in sheets:
            ws=workbook[name]
            max_original_row,max_original_col=actual_sheet_extent(ws)
            if values:values[name].reset_dimensions()
            if "range" in opt:
                try:a,b,c,d=range_boundaries(opt["range"])
                except ValueError:bad("DOCUMENT_SELECTION_INVALID")
                if not (a and b and c and d and 1<=a<=c<=16384 and 1<=b<=d<=1048576):bad("DOCUMENT_SELECTION_INVALID")
                out.requested["range"]=opt["range"]
                if a>1 or b>1 or c<max_original_col or d<max_original_row:out.warn("XLSX_RANGE_PARTIAL")
            else:a,b,c,d=1,1,max_original_col,max_original_row
            selected_end=d
            if opt.get("maxRows") is not None:
                out.requested["maxRows"]=opt["maxRows"]
                d=min(d,b+opt["maxRows"]-1)
                if d<selected_end:out.warn("XLSX_MAX_ROWS_APPLIED")
            # Rows excluded by the explicit range or maxRows are measured
            # against actual source extent (rowLimitOmitted remains specific
            # to truncating the requested rectangle).
            processed_source_rows=max(0,min(d,max_original_row)-b+1)
            out.omitted["rowsBySheet"][name]=max_original_row-processed_source_rows
            work_cells+=(d-b+1)*(c-a+1)
            if work_cells>MAX_CELLS:bad("DOCUMENT_RANGE_TOO_LARGE")
            out.processed["sheetRanges"].append({"sheet":name,"range":f"{get_column_letter(a)}{b}:{get_column_letter(c)}{d}","rowLimitOmitted":max(0,selected_end-d),
                "originalExtent":f"A1:{get_column_letter(max_original_col)}{max_original_row}"})
            out.add_line(f"## Sheet: {name}")
            out.add_line(f"<!-- {get_column_letter(a)}{b}:{get_column_letter(c)}{d} -->")
            read=lambda ws:ws.iter_rows(min_row=b,max_row=d,min_col=a,max_col=c)
            primary=read(ws);secondary=read(values[name]) if values else None
            rows=["| "+" | ".join(get_column_letter(x) for x in range(a,c+1))+" |","|"+"---|"*(c-a+1)]
            row_bytes=sum(len(x.encode("utf-8"))+1 for x in rows)
            last_row=b-1
            for ri,row in enumerate(primary,b):
                last_row=ri
                cached=next(secondary,()) if secondary else ()
                vals=[]
                for ci,cell in enumerate(row,a):
                    original=cell.value
                    formula=getattr(cell,"data_type",None)=="f"
                    if formula:
                        out.warn("XLSX_FORMULAS_NOT_RECALCULATED")
                    shown=(cached[ci-a].value if ci-a<len(cached) else None) if formula and values else original
                    if formula and values and shown is None:out.warn("XLSX_FORMULA_CACHE_MISSING")
                    if shown is None:vals.append("");continue
                    if not isinstance(shown,(str,int,float,bool)) and not hasattr(shown,"isoformat"):
                        out.warn("XLSX_COMPLEX_CELL_UNVERIFIED");vals.append("");continue
                    value=str(shown);vals.append(value)
                    addr=f"{get_column_letter(ci)}{ri}"
                    kind="cached-formula-value" if formula and values else ("formula" if formula else "cell-value")
                    if value.strip():out.anchor(f"sheet-{workbook.sheetnames.index(name)+1}-{addr}","xlsx-cell",{"sheet":name,"cell":addr,"valueKind":kind},value)
                # Empty rows remain explicit within the requested range; not
                # confused with source truncation. Markdown rendering is bounded.
                row_md="| "+" | ".join(map(md_cell,vals))+" |"
                row_bytes+=len(row_md.encode("utf-8"))+1
                if out.text_bytes+out.anchor_bytes+out.asset_bytes+row_bytes>MAX_RESULT:bad("DOCUMENT_RESULT_TOO_LARGE")
                rows.append(row_md)
            if last_row<d:
                # ReadOnlyWorksheet stops at the original last data row.
                # No invented value/anchor; represent requested blank rows.
                blank="| "+" | ".join([""]*(c-a+1))+" |"
                extra=d-last_row
                if out.text_bytes+out.anchor_bytes+out.asset_bytes+row_bytes+extra*(len(blank)+1)>MAX_RESULT:bad("DOCUMENT_RESULT_TOO_LARGE")
                rows.extend([blank]*extra)
            out.add_line("\n".join(rows))
        if any(n.startswith(("xl/drawings/","xl/charts/","xl/media/","xl/externallinks/")) for n in names):
            out.warn("XLSX_NON_CELL_CONTENT_UNVERIFIED")
    finally:
        workbook.close()
        if values:values.close()

def process(job,req):
    f=req["source"]["format"];opt=req["options"];source=job/"original"
    data=source.read_bytes()
    if len(data)>MAX_SOURCE or len(data)!=req["source"]["size"] or digest(data)!=req["source"]["sha256"]:bad("DOCUMENT_SOURCE_CHANGED")
    out=Output(job)
    if f=="pdf":pdf(source,opt,out)
    elif f in ("docx","pptx","xlsx"):
        names=zip_preflight(source)
        if f=="docx":docx(source,opt,out,names)
        elif f=="pptx":pptx(source,opt,out,names)
        else:xlsx(source,opt,out,names)
    else:bad("DOCUMENT_FORMAT_UNSUPPORTED")
    if digest(source.read_bytes())!=req["source"]["sha256"]:bad("DOCUMENT_SOURCE_CHANGED")
    return out.result()

def main():
    sys.addaudithook(deny_network)
    result={"ok":False,"error":"DOCUMENT_PROCESS_FAILED"}
    with contextlib.redirect_stdout(io.StringIO()):
        try:
            request=json.load(sys.stdin)
            result={"ok":True,**process(Path.cwd(),request)}
        except Refused as e:result={"ok":False,"error":str(e)}
        except (ImportError,ModuleNotFoundError):result={"ok":False,"error":"DOCUMENT_PROCESSOR_UNAVAILABLE"}
        except zipfile.BadZipFile:result={"ok":False,"error":"DOCUMENT_CONTAINER_INVALID"}
        except Exception:pass
    print(json.dumps(result,ensure_ascii=False,separators=(",",":")))

if __name__=="__main__":main()
