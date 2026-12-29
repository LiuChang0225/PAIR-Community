"""Windows-hosted, offline, synthetic-only document runtime W0 verification.

Run with the exact staged python.exe -I -B -X utf8. No PAIR host, profile,
KC native plugin, permission change, customer data or alternate interpreter.
"""
from __future__ import annotations
import argparse
import ctypes
import hashlib
import importlib
import importlib.metadata as metadata
import importlib.util
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import struct
import sys

ROOT = Path(__file__).resolve().parents[2]
LOCK = json.loads((Path(__file__).resolve().parent/"inputs.lock.json").read_bytes())
EXPECTED = {x["name"]: x["version"] for x in LOCK["wheels"]}


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def canonical_name(s):
    return re.sub(r"[-_.]+", "-", s).lower()


def no_external_execution(event, args):
    if event.startswith("socket.") or event in {"subprocess.Popen", "os.system", "os.posix_spawn", "os.exec"}:
        raise RuntimeError("W0 fixture forbids network and external process fallback")


def identity(runtime):
    assert sys.platform == "win32" and struct.calcsize("P") == 8
    assert sys.implementation.name == "cpython" and ".".join(map(str,sys.version_info[:3])) == LOCK["pythonVersion"]
    assert sys.executable and Path(sys.executable).resolve() == (runtime/"python.exe").resolve()
    assert Path(sys.prefix).resolve() == runtime and sys.flags.isolated and sys.flags.ignore_environment
    assert sys.flags.dont_write_bytecode and sys.flags.no_user_site
    assert [Path(p).resolve() for p in sys.path] == [runtime/"python314.zip",runtime,runtime/"site-packages"]
    assert importlib.util.find_spec("pip") is None
    modules = {"pyyaml":"yaml", "pypdf":"pypdf", "python-pptx":"pptx", "python-docx":"docx",
               "openpyxl":"openpyxl","pillow":"PIL","lxml":"lxml","xlsxwriter":"xlsxwriter",
               "typing-extensions":"typing_extensions","et-xmlfile":"et_xmlfile"}
    distributions = list(metadata.distributions(path=[str(runtime/"site-packages")]))
    installed = {canonical_name(d.metadata["Name"]): d.version for d in distributions}
    assert installed == EXPECTED and len(distributions) == len(EXPECTED)
    imported = {}
    for n, name in modules.items():
        m = importlib.import_module(name)
        p = Path(m.__file__).resolve()
        assert p.is_relative_to(runtime/"site-packages") and p.is_file()
        imported[n] = {"version":installed[n], "path":str(p.relative_to(runtime)).replace("\\","/"),
                       "sha256":sha(p)}
    import yaml, yaml._yaml, lxml.etree, PIL._imaging, ssl, sqlite3
    assert yaml.__with_libyaml__
    for m in (yaml._yaml,lxml.etree,PIL._imaging):
        assert Path(m.__file__).resolve().is_relative_to(runtime/"site-packages")
    # Read current process module locations only. The explicit packaged
    # dependencies must be loaded from the stage, not a global Python/VC DLL.
    k = ctypes.WinDLL(str(Path(os.environ["SystemRoot"])/"System32/kernel32.dll"))
    k.GetModuleHandleW.argtypes = (ctypes.c_wchar_p,)
    k.GetModuleHandleW.restype = ctypes.c_void_p
    k.GetModuleFileNameW.argtypes = (ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint32)
    k.GetModuleFileNameW.restype = ctypes.c_uint32
    native = {}
    for n in ("python314.dll","vcruntime140.dll","libcrypto-3.dll","libssl-3.dll","sqlite3.dll"):
        handle = k.GetModuleHandleW(n)
        assert handle, f"Expected parser/runtime DLL not loaded: {n}"
        buf = ctypes.create_unicode_buffer(32768)
        count = k.GetModuleFileNameW(handle,buf,len(buf))
        assert 0 < count < len(buf)-1
        path = Path(buf.value).resolve()
        assert path == (runtime/n).resolve(), f"Unexpected external DLL: {n}"
        native[n] = sha(path)
    return imported,native


def verify_runtime(runtime, stage_receipt):
    expected = stage_receipt["files"]
    actual = {p.relative_to(runtime).as_posix():p for p in runtime.rglob("*") if p.is_file()}
    assert set(actual) == set(expected) and not any(p.is_symlink() for p in runtime.rglob("*"))
    for n,p in actual.items():
        assert p.stat().st_size == expected[n]["size"] and sha(p) == expected[n]["sha256"], f"Runtime drift: {n}"


def verify_kc():
    vendor = ROOT/"plugins/kb-lite/vendor/knowledge-compiler"
    lock_path = ROOT/"plugins/kb-lite/runtime/kc-original-source-lock.json"
    lock = json.loads(lock_path.read_bytes())
    assert lock["version"] == "1.4.7" and lock["commit"] == "d79386923d6ada7de9c1deb3a5ae93e5a688bd59"
    files = {p.relative_to(vendor).as_posix():p for p in vendor.rglob("*") if p.is_file()}
    assert len(files) == 165 and set(files) == set(lock["files"])
    for n,p in files.items():
        assert not p.is_symlink() and p.stat().st_size == lock["files"][n]["bytes"] and sha(p) == lock["files"][n]["sha256"], f"KC vendor drift: {n}"
    return vendor,sha(lock_path)


def run_script(script, args):
    old = sys.argv
    try:
        sys.argv = [str(script), *map(str,args)]
        runpy.run_path(str(script), run_name="__main__")
    finally:
        sys.argv = old


def fixtures_and_parse(work):
    work.mkdir()
    source = work/"sources"
    source.mkdir()
    fixture_source = ROOT/"plugins/document-processing/test/fixtures.py"
    run_script(fixture_source,[source])
    from pypdf import PdfWriter
    from openpyxl import Workbook
    writer=PdfWriter()
    writer.add_blank_page(width=612,height=792)
    writer.write(source/"blank.pdf")
    dense=Workbook()
    dense.active.append(["Synthetic row"])
    for i in range(2,61):
        dense.active.append([f"Dense row {i}"])
    dense.save(source/"dense.xlsx")
    before={p.name:sha(p) for p in source.iterdir() if p.is_file()}
    proc = runpy.run_path(str(ROOT/"plugins/document-processing/runtime/document_processor.py"))
    receipts={}
    def process(name, options=None):
        fmt = Path(name).suffix[1:]
        job = work/("job-"+name)
        job.mkdir()
        copied = job/"original"
        shutil.copyfile(source/name,copied)
        result = proc["process"](job,{"source":{"format":fmt,"size":copied.stat().st_size,"sha256":before[name]},
                                     "options":options or {}})
        assert sha(copied)==before[name]
        receipts[name]={"sourceSha256":sha(copied),"coverage":result["coverage"],
                        "markdownSha256":hashlib.sha256(result["markdown"].encode("utf8")).hexdigest(),
                        "anchors":len(result["anchors"]),"assets":len(result["assets"])}
        return result,job
    pdf,_=process("source.pdf",{"pages":[2]})
    assert "Exact page two clearance 1.20 mm" in pdf["markdown"] and "Synthetic page one" not in pdf["markdown"]
    assert [x["locator"]["page"] for x in pdf["anchors"]]==[2] and pdf["coverage"]["kind"]=="partial"
    blank,_=process("blank.pdf")
    assert blank["coverage"]["kind"]=="unavailable"
    assert {"NO_EXTRACTABLE_TEXT","PDF_PAGE_WITHOUT_TEXT"} <= set(blank["coverage"]["warnings"])
    assert all(not x["snippet"].strip() for x in blank["anchors"])
    word,_=process("source.docx")
    assert "Exact heading" in word["markdown"] and "1.20 mm" in word["markdown"]
    assert word["markdown"].index("Before table")<word["markdown"].index("A-31")<word["markdown"].index("After table")
    slide,j=process("source.pptx",{"slides":[2],"notes":True})
    assert "Exact speaker note for slide two" in slide["markdown"] and "Synthetic slide 1" not in slide["markdown"]
    assert len(slide["assets"])==1 and slide["assets"][0]["sha256"]==before["fixture-image.png"]
    assert sha(j/slide["assets"][0]["assetId"])==before["fixture-image.png"]
    book,_=process("source.xlsx")
    assert "Beyond former fixed row cap" in book["markdown"] and "Other sheet exact" in book["markdown"]
    assert any(x["locator"].get("cell")=="A60" and x["snippet"]=="Beyond former fixed row cap" for x in book["anchors"])
    assert "XLSX_FORMULAS_NOT_RECALCULATED" in book["coverage"]["warnings"]
    assert any(x["locator"].get("cell")=="B2" and x["locator"].get("valueKind")=="formula" for x in book["anchors"])
    assert {p.name:sha(p) for p in source.iterdir() if p.is_file()}==before
    return receipts, source, before


def kc_extract(work, source, before, vendor):
    # Distinct stems avoid stock extractor filename collisions; operate only
    # on synthetic copies in a new local fixture vault, never any user's data.
    vault = work/"kc-vault"
    (vault/"raw").mkdir(parents=True)
    sources = work/"kc-inputs"
    sources.mkdir()
    checks={"pdf":("Exact page two clearance 1.20 mm",), "docx":("Exact heading","1.20 mm"),
            "pptx":("Synthetic slide 2","Exact speaker note for slide two"),"xlsx":("Other sheet exact","A-2")}
    results={}
    extractor=vendor/"scripts/extract_source.py"
    for format, expected in checks.items():
        n="fixture-"+format+"."+format
        p=sources/n
        shutil.copyfile(source/("source."+format),p)
        run_script(extractor,[p,"--vault",vault])
        out=vault/"raw"/("fixture-"+format+".md")
        text=out.read_text(encoding="utf8")
        assert all(x in text for x in expected), f"Missing original KC extraction evidence: {format}"
        if format=="xlsx":
            # KC's cap counts nonempty rows, not physical row indexes.
            assert "Beyond former fixed row cap" in text
        assert sha(p)==before["source."+format]
        results[format]={"sourceSha256":sha(p),"markdownSha256":sha(out)}
    dense=sources/"dense-fixture.xlsx"
    shutil.copyfile(source/"dense.xlsx",dense)
    run_script(extractor,[dense,"--vault",vault])
    dense_md=vault/"raw"/"dense-fixture.md"
    text=dense_md.read_text(encoding="utf8")
    assert "Dense row 2" in text and "Dense row 60" not in text
    assert sha(dense)==before["dense.xlsx"]
    results["xlsxDefaultRowCap"]={"sourceSha256":sha(dense),"markdownSha256":sha(dense_md)}
    for suffix in ("md","txt"):
        p=sources/("text-"+suffix+"."+suffix)
        p.write_text("Synthetic plain document",encoding="utf8")
        s=sha(p)
        run_script(extractor,[p,"--vault",vault])
        assert sha(p)==s
        results[suffix]={"sourceSha256":s,"plainTextNoConversion":True}
    cache=vault/".ingest_cache.json"
    assert cache.is_file()
    results["cacheSha256"]=sha(cache)
    return results


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--runtime",type=Path,required=True)
    ap.add_argument("--stage-receipt",type=Path,required=True)
    ap.add_argument("--work",type=Path,required=True)
    ap.add_argument("--receipt",type=Path,required=True)
    args=ap.parse_args()
    runtime=args.runtime.resolve()
    stage_receipt=json.loads(args.stage_receipt.read_bytes())
    assert stage_receipt["schema"]=="pair-win-document-runtime-w0-stage/v1" and not stage_receipt["nativeExecutionQualified"]
    assert stage_receipt["lockSha256"]==sha(Path(__file__).resolve().parent/"inputs.lock.json")
    assert not args.work.exists() and not args.receipt.exists()
    verify_runtime(runtime,stage_receipt)
    vendor,source_lock_sha=verify_kc()
    sys.addaudithook(no_external_execution)
    imported,native=identity(runtime)
    parsed,source,before=fixtures_and_parse(args.work)
    original=kc_extract(args.work,source,before,vendor)
    assert {p.name:sha(p) for p in source.iterdir() if p.is_file()}==before
    verify_runtime(runtime,stage_receipt)
    verify_kc()
    receipt={"schema":"pair-win-document-runtime-w0-smoke/v1","scope":"synthetic-parser-dependencies-only",
             "platform":"win32-x64","pythonVersion":LOCK["pythonVersion"],"pythonExeSha256":sha(runtime/"python.exe"),
             "samePhysicalInterpreterForBothConsumers":True,"imported":imported,"loadedPackageDlls":native,
             "fixtureSourceSha256":before,"sharedProcessor":parsed,"originalKcExtractor":original,
             "originalKcLockSha256":source_lock_sha,"allSourcesUnchanged":True,
             "kcNativePluginMounted":False,"networkOrExternalToolFallbackPermitted":False,
             "releaseQualified":False,
             "releaseSecurityHold":LOCK["publishedMetadataReview"]["releaseSecurityHold"]}
    with args.receipt.open("x",encoding="utf8") as f:
        json.dump(receipt,f,indent=2,sort_keys=True);f.write("\n")
    print("W0 native interpreter + ten pinned parser distributions + synthetic source extraction passed; no plugin enabled")


if __name__=="__main__":
    main()
