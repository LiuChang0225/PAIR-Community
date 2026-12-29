#!/usr/bin/env python3
"""Bind the observed Win64 Web, Reader and vendor Node files. Not a portable release."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import types
from zipfile import ZipFile, BadZipFile

HERE = Path(__file__).resolve().parent
REVIEWED_ASSEMBLER = "16302697f9d2a02b1660d4b99c386f54c447442b1b63fafc0f0494f240abc27a"
REF = "dd3e023327da0f4e76a56dbbfc6bcb6f82213ff7"
WEB = (176008046,"63f4cb1460e1f5cedd1101800c4c95833fcff930709d7706c4dee3928adb2604")
READER = (324132294,"8476c5aeabe28bee1d32dae71ddade2ceee35a6d69d813c059ffd229394d9641")
READER_RECEIPT = "5d972b48650ef3244975efeed56198dab9c728982d1fbb43f720973e47c95c5b"
READER_INDEX = "13f1bb38b1f0e43af9a256e0ae48b969bee623438a7fa77d264724cba5c773ac"
NODE = (37762649,"e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f")
LEAVES = {
    "node_modules/@pair/agent-factory/index.mjs": "a1beb1d89f6eac81db6d6c37dd70ff61199f9d37dfa87fea2e0908cb88237b52",
    "node_modules/@deepseek-ai/dsh-client-ui-settings-models/lib/client.js": "8fc5ff03b0970642706c80d836440f25703a911cf61050cf09f202632ac0f141",
    "node_modules/@pair/llm-provider/native-dsh.mjs": "f4bad9ff1ad6e82fb4cbad01fe0b50a4984e498d7a8205fc30eafa6f29fa060f",
    "node_modules/@pair/llm-provider/provider-account-remotes.mjs": "16cbfd3809523dc4921cd3507f3ed5ce51d32ac99dee0f032a5bedc9a726852c",
    "node_modules/@pair/llm-provider/provider-account-wire.mjs": "3aa20e12417a57aa475c62386d1a425d793c512979ce2da48eb0ec04eb301bfa",
    "node_modules/@pair/llm-provider/provider-connection-check.mjs": "00de8ce3f13ef419e890f1a38d47f033cc14fbc16ae6bd31da8f68457e5350fb",
}


def sha(body):
    return hashlib.sha256(body).hexdigest()


def need(ok,msg):
    if not ok:
        raise ValueError(msg)


def load_reference():
    path=HERE/"stage-native030-win-portable.py"
    with path.open("rb") as file:
        body=file.read(256*1024)
    need(sha(body)==REVIEWED_ASSEMBLER,"reviewed portable staging reference drifted")
    module=types.ModuleType("_pair_windows_native_stage")
    module.__file__=str(path)
    exec(compile(body,str(path),"exec"),module.__dict__)
    return module


def identity(st):
    return (st.st_dev,st.st_ino,st.st_size,st.st_mode,st.st_mtime_ns,st.st_ctime_ns)


@contextmanager
def reviewed_file(path,pin,expected_size=None):
    need(path.is_absolute() and path.resolve(strict=True)==path,"use a physical absolute input")
    initial=path.lstat()
    need(stat.S_ISREG(initial.st_mode) and
         (0<initial.st_size<=65536 if expected_size is None else initial.st_size==expected_size),
         "reviewed input size or kind differs")
    fd=os.open(path,os.O_RDONLY|getattr(os,"O_BINARY",0)|getattr(os,"O_NOFOLLOW",0))
    with os.fdopen(fd,"rb") as f:
        need(identity(os.fstat(f.fileno()))==identity(initial),"input changed before hashing")
        hashing=hashlib.sha256()
        while chunk:=f.read(1024*1024): hashing.update(chunk)
        digest=hashing.hexdigest()
        need(digest==pin,"reviewed input SHA-256 differs")
        f.seek(0)
        yield f
        need(identity(os.fstat(f.fileno()))==identity(path.lstat())==identity(initial),
             "reviewed input changed during verification")


def path_map(a,files,role,prefix):
    return {a.safe(prefix+name):[role,name,info.file_size,f"{info.CRC:08x}"] for name,info in files.items()}


def web(a,archive):
    files=a.zip_names(archive)
    need(len(files)==32062 and
         set(n for n in files if n.startswith("pair-overlays/"))==
         {"pair-overlays/10-engineering.patch.yml","pair-overlays/20-meeting.patch.yml"}
         and {"lib/bin.js","product.patch.yml"}<=files.keys(),"wrong Web carrier or overlay scope")
    pkg=a.data(a.entry_bytes(archive,files,"package.json"))
    need((pkg["name"],pkg["version"],pkg["bin"])==
         ("@pair/agent-runtime","0.3.0-alpha.1",{"pair":"./lib/bin.js"}),"not the PAIR 0.3 runtime")
    for name,digest in LEAVES.items():
        need(sha(a.entry_bytes(archive,files,name))==digest,"PAIR factory/Provider bytes differ")
    for package in ("dsh-base","dsh-sdk-minimal"):
        patch=a.entry_bytes(archive,files,f"node_modules/@deepseek-ai/{package}/cordis.patch.yml")
        need(b"name: '@pair/agent-factory'" in patch and not a.STOCK_FACTORY.search(patch.decode()),
             "a replacement preset is not PAIR Pi Core")
    native=sorted(x for x in files if x.endswith(".node"))
    need(len(native)==7,"wrong Windows native addon set")
    for entry in native:
        with archive.open(files[entry]) as f: a.pe64(f)
    return path_map(a,files,"web","product/"),native


def reader(a,archive,receipt):
    need(receipt["readerComponentOnly"] is True and receipt["nativeWindowsRuntimeTested"] is False
         and receipt["production"] is False and (receipt["zipBytes"],receipt["zipSha256"])==READER
         and receipt["inventorySha256"]==READER_INDEX,"Reader receipt is not the reviewed static input")
    files=a.zip_names(archive)
    raw=a.entry_bytes(archive,files,"docreader/reader-resources.json")
    need(sha(raw)==READER_INDEX,"Reader inventory differs")
    meta=a.data(raw)
    need(meta["v"]==1 and meta["upstream"]=="71c32af9273482e0dad013d0e3bea2f4d719516c",
         "wrong Reader inventory ancestry")
    vetted=meta["files"]
    prefix="docreader/"
    need(len(vetted)==12149 and len(files)==12150 and files.keys()==
         {prefix+x for x in vetted}|{prefix+"reader-resources.json"} and
         prefix+"docreader-loopback.py" in files,"Reader component paths differ from its file inventory")
    for rel,row in vetted.items():
        need(type(row["size"]) is int and row["size"]==files[prefix+rel].file_size and
             a.SHA.fullmatch(row["sha256"]) is not None, "invalid Reader inventory member")
    entry=next((n for n in ("docreader/runtime/python.exe","docreader/runtime/bin/python.exe") if n in files),None)
    need(entry is not None,"Windows Reader's Python executable is missing")
    with archive.open(files[entry]) as f: a.pe64(f)
    return path_map(a,files,"reader","pair-kb/"),entry


def node(a,archive):
    root="node-v24.22.3-win-x64/"
    wanted={root+"node.exe",root+"LICENSE"}
    folded={x.casefold() for x in wanted}
    selected=[z for z in archive.infolist() if z.orig_filename.casefold() in folded]
    need(len(selected)==2 and {z.orig_filename for z in selected}==wanted and
         all(not z.is_dir() and not z.flag_bits&1 and
             stat.S_IFMT(z.external_attr>>16) in (0,stat.S_IFREG) for z in selected),
         "the two reviewed Node projection members differ")
    files={z.filename:z for z in selected}
    with archive.open(files[root+"node.exe"]) as f: a.pe64(f)
    return {dst:["node",src,files[src].file_size,f"{files[src].CRC:08x}"] for src,dst in
            ((root+"node.exe","runtime/node.exe"),(root+"LICENSE","runtime/LICENSE"))}


def combine(a,*parts):
    target={}
    folded=set()
    for part in parts:
        for name,row in part.items():
            need(a.safe(name).casefold() not in folded,"conflicting composed Windows destination")
            folded.add(name.casefold())
            target[name]=row
    return target


def manifest(a, w, r, n, proof):
    with (reviewed_file(w,WEB[1],WEB[0]) as wf,reviewed_file(r,READER[1],READER[0]) as rf,
          reviewed_file(n,NODE[1],NODE[0]) as nf,reviewed_file(proof,READER_RECEIPT) as pf,
          ZipFile(wf) as wa,ZipFile(rf) as ra,ZipFile(nf) as na):
        web_map, addons=web(a,wa)
        reader_map, python=reader(a,ra,a.data(pf.read()))
        members=combine(a,web_map,reader_map,node(a,na))
        need(len(members)==44214,"unexpected combined member count")
    return {
        "schemaVersion":1,"kind":"pair-native030-win64-static-component-input",
        "sourceRevision":REF,"target":"win32-x64","entries":members,
        "entryFields":["archiveRole","sourceMember","uncompressedBytes","zipCrc32"],
        "archives":{"web":{"sha256":WEB[1],"bytes":WEB[0],"mappedFiles":32062},
                    "reader":{"sha256":READER[1],"bytes":READER[0],"mappedFiles":12150,
                              "receiptSha256":READER_RECEIPT,"inventorySha256":READER_INDEX},
                    "node":{"sha256":NODE[1],"bytes":NODE[0],"mappedFiles":2}},
        "verifiedPe32PlusAmd64":{"webNodeAddons":addons,"readerInterpreter":python,"node":"runtime/node.exe"},
        "ordinaryOverlayPaths":["product/pair-overlays/10-engineering.patch.yml","product/pair-overlays/20-meeting.patch.yml"],
        "missing":["reviewed Windows package-set and frozen lock for formal release",
                   "native Standard 3b254e Windows CGo engine and PE import closure",
                   "packaged Windows Graph and original Vue with verified owned lifecycle",
                   "Windows native Standard plugin/owner and PAIR launcher with exact binding",
                   "authorized Windows signing and actual managed Win11 acceptance"],
        "nativeWindowsRuntimeTested":False,"assembled":False,"releaseAdmission":False,"signed":False,
    }


def write_new(path,body):
    need(path.is_absolute() and path.parent.resolve(strict=True)==path.parent and not os.path.lexists(path),
         "use a new absolute output path")
    fd,temp=tempfile.mkstemp(prefix=".pair-win-input-",dir=path.parent)
    try:
        with os.fdopen(fd,"wb") as f:
            f.write(body)
            f.flush()
            os.fsync(f.fileno())
        os.link(temp,path,follow_symlinks=False)
    finally:
        os.unlink(temp)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("web","reader","node","reader-receipt","output"):
        p.add_argument("--"+name,type=Path,required=True)
    b=p.parse_args()
    try:
        m=manifest(load_reference(),b.web,b.reader,b.node,b.reader_receipt)
        data=(json.dumps(m,sort_keys=True,ensure_ascii=False,separators=(",",":"))+"\n").encode()
        write_new(b.output,data)
        print(json.dumps({"entries":len(m["entries"]),"receiptSha256":sha(data),
                          "nativeWindowsRuntimeTested":False,"releaseAdmission":False}))
    except (ValueError,OSError,BadZipFile,KeyError,TypeError) as e:
        p.exit(1,"Win64 component receipt rejected: "+str(e)+"\n")


if __name__=="__main__":
    main()
