"""Native component consumers on synthetic files only; not a mounted PAIR app."""
import argparse
import importlib
import importlib.metadata
import json
import os
from pathlib import Path
import runpy
import struct
import sys

BASE = Path(__file__).resolve().parents[2]
W0 = runpy.run_path(str(BASE/"qualification/windows-document-runtime/native_smoke.py"))

def main():
    ap = argparse.ArgumentParser()
    for arg in ("root","work","receipt","staged-kc"):
        ap.add_argument("--"+arg,type=Path,required=True)
    args = ap.parse_args()
    assert sys.platform == "win32" and struct.calcsize("P") == 8 and sys.version_info[:3] == (3,14,11)
    assert sys.flags.isolated and sys.flags.dont_write_bytecode and sys.flags.no_user_site
    prefix = (args.root/"dependencies/python").resolve(strict=True)
    site = (prefix/"Lib/site-packages").resolve(strict=True)
    exe = Path(sys.executable).resolve(strict=True)
    assert exe == prefix/"python.exe" and Path(sys.prefix).resolve(strict=True) == prefix
    assert [Path(p).resolve(strict=True) for p in sys.path] == [prefix/"python314.zip",prefix,site]
    norm = W0["canonical_name"]
    versions = {norm(d.metadata["Name"]):d.version for d in importlib.metadata.distributions(path=[str(site)])}
    assert versions == W0["EXPECTED"]
    for module in ("yaml._yaml","pypdf","pptx","docx","openpyxl","PIL._imaging","lxml.etree","xlsxwriter","typing_extensions","et_xmlfile"):
        assert Path(importlib.import_module(module).__file__).resolve(strict=True).is_relative_to(site)
    # Verify the relocated data script still resolves via its wheel RECORD.
    xw = importlib.metadata.distribution("xlsxwriter")
    recorded = [x for x in xw.files if x.name == "vba_extract.py"]
    assert len(recorded) == 1 and Path(recorded[0].locate()).resolve(strict=True) == prefix/"Lib/scripts/vba_extract.py"
    reference,lock_sha = W0["verify_kc"]()
    vendor = args.staged_kc.resolve(strict=True)
    assert vendor != reference.resolve(strict=True)
    originals = {p.relative_to(reference).as_posix(): W0["sha"](p) for p in reference.rglob("*") if p.is_file()}
    assert len(originals) == 165
    assert {p.relative_to(vendor).as_posix():W0["sha"](p) for p in vendor.rglob("*") if p.is_file()} == originals
    sys.addaudithook(W0["no_external_execution"])
    parsed,source,before = W0["fixtures_and_parse"](args.work)
    original = W0["kc_extract"](args.work,source,before,vendor)
    # Use the distributed PDF Skill's documented PdfReader API directly, not
    # an imitation of an Agent turn or a second parser service.
    assert "from pypdf import PdfReader" in (BASE/"skills/default/pair-bundled-skills/pdf/SKILL.md").read_text(encoding="utf8")
    from pypdf import PdfReader
    direct = PdfReader(source/"source.pdf").pages[1].extract_text()
    assert "Exact page two clearance 1.20 mm" in direct
    assert {p.name:W0["sha"](p) for p in source.iterdir() if p.is_file()} == before
    receipt = {"schema":"pair-win-relocated-document-consumers/v1","scope":"internal component on the native Windows runner; not a mounted plugin or company-device acceptance",
        "pythonSha256":W0["sha"](exe),"distVersions":versions,"pdfSkillDirectPage2":True,
        "originalKC":original,"originalKCLockSha256":lock_sha,"structuredProcessor":parsed,"syntheticSourceBytesUnchanged":True,
        "isolatedPythonSearchPath":True,"mountedKBLite":False,"releaseQualified":False}
    with args.receipt.open("x",encoding="utf8") as f:
        json.dump(receipt,f,indent=2,sort_keys=True);f.write("\n")
if __name__ == "__main__":
    main()
