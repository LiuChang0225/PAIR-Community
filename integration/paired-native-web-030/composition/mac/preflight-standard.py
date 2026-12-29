#!/usr/bin/env python3
"""Read-only PAIR 0.3 + Standard Mac input preflight. Packaging/activation are unavailable."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import stat
import subprocess
import sys
import types

HERE = Path(__file__).resolve().parent
LOCK = HERE / "preflight-standard.lock.json"
LOCK_PIN = "f3236ed0348ff6413e1787d57a0fd2470ea0d44b0533925410ce3d20343351fe"
HELPER = HERE / "assemble_pair_web_reference.py"
HELPER_PIN = "1bd36af38b27904b6d5018e76fd7f141c9d979a8890ecf4dd1ea1beb12161b19"
NATIVE = "native-knowledge/darwin-arm64"
STD = NATIVE + "/standard-091"
READER = NATIVE + "/docreader"
GRAPH = NATIVE + "/graph"
WEB = "dist/workbench/pair"
ENGINE = STD + "/WeKnora"
DATA = "pairkb-standard-091-production.json"
INDEX = READER + "/reader-resources.json"
BLOCK = 1024 * 1024
HEX = re.compile(r"[0-9a-f]{64}")
REL = re.compile(r"[A-Za-z0-9_.+@ -]+(?:/[A-Za-z0-9_.+@ -]+)*")
MUTABLE_NEO = {"data","run","logs","transactions","import","tmp","backup","backups","certificates","licenses"}
DICT = {"jieba.dict.utf8","hmm_model.utf8","user.dict.utf8","idf.utf8","stop_words.utf8"}
GRAPH_EXEC = {
    "java/bin/java", "java/bin/jfr", "java/bin/jrunscript", "java/bin/jwebserver",
    "java/bin/keytool", "java/bin/rmiregistry", "java/lib/jspawnhelper",
    "neo4j/bin/completion/neo4j-admin_completion", "neo4j/bin/completion/neo4j_completion",
    "neo4j/bin/cypher-shell", "neo4j/bin/neo4j", "neo4j/bin/neo4j-admin",
}

def need(ok, msg):
    if not ok:
        raise ValueError(msg)

def identity(s):
    return (s.st_dev,s.st_ino,s.st_size,s.st_mode,s.st_nlink,s.st_mtime_ns,s.st_ctime_ns)

def digest(body):
    return hashlib.sha256(body).hexdigest()

def decode(body):
    def unique(pairs):
        out = {}
        for key, value in pairs:
            need(key not in out, "duplicate preflight JSON field")
            out[key] = value
        return out
    def invalid(_):
        raise ValueError("nonfinite preflight JSON field")
    result = json.loads(body, object_pairs_hook=unique, parse_constant=invalid)
    need(isinstance(result, dict), "invalid preflight JSON root")
    return result

def read_file(path, limit, expected, *, mode=None, size=None, retain=False):
    """Same physical-file, exact mode and no-hardlink gate as the 600c resource preseal."""
    need(path.is_absolute() and path.resolve(strict=True) == path, "noncanonical reviewed file")
    need(isinstance(expected,str) and HEX.fullmatch(expected), "missing independently reviewed digest")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as stream:
        before = os.fstat(fd)
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and not before.st_mode & 0o7022
             and 0 <= before.st_size <= limit
             and (mode is None or stat.S_IMODE(before.st_mode) == mode)
             and (size is None or before.st_size == size), "unreviewed resource size or mode")
        if retain:
            body = stream.read(before.st_size+1)
            need(len(body) == before.st_size, "changed reviewed file length")
            sha = digest(body)
        else:
            sha = hashlib.file_digest(stream,"sha256").hexdigest()
            body = None
        need(sha == expected, "reviewed input SHA mismatch: " + path.name)
        need(identity(before) == identity(os.fstat(fd)) == identity(path.lstat()), "reviewed file changed while reading")
    return body, identity(before)

def approved_path(root):
    need(root.is_absolute() and root.resolve(strict=True) == root and root.is_dir() and
         all(p.suffix.casefold() != ".app" for p in (root,*root.parents)),
         "use the physical isolated stage outside any app")

def pinned_metadata():
    raw, lock_stat = read_file(LOCK,4*BLOCK,LOCK_PIN,retain=True)
    lock = decode(raw)
    need(lock["schemaVersion"] == 1 and lock["platform"] == "darwin-arm64", "unexpected preflight lock")
    return lock,lock_stat

def load_web_reference():
    raw,_ = read_file(HELPER,262144,HELPER_PIN,retain=True)
    name = "_trusted_pair_native_preflight_web_ref"
    m = types.ModuleType(name)
    m.__file__ = str(HELPER)
    sys.modules[name] = m
    exec(compile(raw,str(HELPER),"exec"),m.__dict__)
    return m

def validate_web_metadata(plan, manifest, verified, closure):
    p = plan["web"]
    need(manifest["product"] == verified["product"] == plan["product"]
         and manifest["upstreamDsh"] == plan["upstreamDsh"]
         and manifest["candidateTreeSha256"] == verified["candidateTreeSha256"] == p["tree"]
         and manifest["candidatePathCount"] == verified["candidatePathCount"] == p["paths"]
         and manifest["factorySha256"] == verified["factorySha256"] == p["factory"]
         and manifest["inventorySha256"] == verified["inventorySha256"] == p["inventory"]
         and manifest["closureSha256"] == verified["closureSha256"] == p["closure"]
         and verified["manifestSha256"] == p["manifest"]
         and verified["launched"] is False and verified["signed"] is False and verified["switched"] is False
         and verified["activePointerUnchanged"] is True and verified["status"] == "verified isolated product assembly"
         and manifest["effectiveFeatureOverlayFiles"] == ["pair-overlays/10-engineering.patch.yml","pair-overlays/20-meeting.patch.yml"]
         and manifest["knowledgeBase"] == "Standard pending: no package activation, owner bridge or user database"
         and closure == {"inventory":819,"internalRelativeLinks":3553,"stockPackages":0,"pairFactory":"PairAgentFactory",
             "replacementSlots":["@deepseek-ai/dsh-base","@deepseek-ai/dsh-sdk-minimal"]},
         "unapproved native Web composition")

def check_web(plan, root):
    p = plan["web"]
    a = load_web_reference()
    pins = {"manifest.json":p["manifest"],"verified.json":p["verified"],"closure.json":p["closure"],"inventory.json":p["inventory"]}
    need({entry.name for entry in root.iterdir()} ==
         {"product","product.patch.yml","preview-policy.patch.yml",*pins}, "unexpected Web carrier root")
    records = {
        name:decode(read_file(root/name,32*BLOCK if name=="inventory.json" else 131072,expected,retain=True)[0])
        for name,expected in pins.items()
    }
    validate_web_metadata(plan,records["manifest.json"],records["verified.json"],records["closure.json"])
    entries,modes = a.product_map(root)
    need(records["inventory.json"] == {"entries":entries,"modes":modes}
         and len(entries) == p["paths"] and a.sha(a.canonical_json(entries)) == p["tree"],
         "sealed Mac Web input differs from its actual complete inventory")
    for name,expected in pins.items():
        read_file(root/name,32*BLOCK if name=="inventory.json" else 131072,expected)

def safe_path(name, reader=False):
    return (isinstance(name,str) and 0 < len(name) <= 512 and
            (re.fullmatch(r"[\x20-\x7e]+",name) if reader else REL.fullmatch(name))
            and "\\" not in name and not {"",".",".."}.intersection(name.split("/")))

def scoped_standard_paths(plan, m):
    p = plan["standard"]
    expected_engine = {"sha256":p["engine"],"vcsRevision":p["engineSource"],"vcsModified":False,
                       "goVersion":"go1.26.0","goOS":"darwin","goArch":"arm64","buildTags":"sqlite_fts5"}
    need(set(m)=={"schema","layout","edition","version","upstream","engine","files"}
         and type(m["schema"]) is int and m["schema"] == 1 and m["layout"] == "standard-091-production-owned"
         and m["edition"]=="standard" and m["version"]=="0.9.1" and m["upstream"]==p["upstream"]
         and m["engine"]==expected_engine, "unexpected Standard release descriptor")
    leaves = m["files"]
    need(isinstance(leaves,dict) and len(leaves)==p["descriptorFiles"]
         and len({name.casefold() for name in leaves})==len(leaves), "incomplete or aliased Standard descriptor")
    need(leaves.get(INDEX)==p["readerIndex"] and ENGINE not in leaves,
         "Standard Reader manifest or engine proof changed")
    standard, graph, vue, wiki = set(),set(),set(),set()
    result = {ENGINE:(p["engine"],0o555,MAX_FILE,None), DATA:(p["descriptor"],0o444,BLOCK,None)}
    for name,sha in leaves.items():
        need(safe_path(name) and isinstance(sha,str) and HEX.fullmatch(sha), "invalid Standard file pin")
        mode, limit = 0o444, MAX_FILE
        if name.startswith(STD+"/"):
            standard.add(name[len(STD)+1:])
        elif name.startswith(GRAPH+"/"):
            rel = name[len(GRAPH)+1:]
            parts = rel.split("/")
            need(rel=="apoc.jar" or len(parts)>=2 and parts[0] in ("java","neo4j")
                 and not (parts[0]=="neo4j" and parts[1].lower() in MUTABLE_NEO), "unapproved Graph resource")
            graph.add(rel)
            mode = 0o400 if rel=="apoc.jar" else 0o555 if rel in GRAPH_EXEC else 0o444
        elif name.startswith(WEB+"/knowledge-native/"):
            vue.add(name);limit=64*BLOCK
        elif name.startswith(WEB+"/wiki-native/"):
            wiki.add(name);limit=64*BLOCK
        else:
            need(name == INDEX,"Standard descriptor contains unbound scope")
            limit=6*BLOCK
        result[name]=(sha,mode,limit,None)
    migrations={n for n in standard if re.fullmatch(r"migrations/sqlite/[A-Za-z0-9_.-]+\.sql",n)}
    need(len(migrations)==p["migrations"]
         and standard==migrations|{"LICENSE","config/config.yaml"}|{"jieba-dict/"+n for n in DICT},
         "unexpected Standard migrations, config or dictionaries")
    need(len(graph)==p["graphFiles"] and GRAPH_EXEC|{"apoc.jar","neo4j/conf/user-logs.xml","neo4j/conf/server-logs.xml"}<=graph
         and len(vue)==p["vueFiles"] and {WEB+"/knowledge-native/index.html",WEB+"/knowledge-native/LICENSE-WeKnora.txt"}<=vue
         and len(wiki)==p["wikiAssets"]+1 and WEB+"/wiki-native/workspace.json" in wiki,
         "missing or changed pinned Graph/Vue/Wiki scope")
    return result

MAX_FILE = 512*BLOCK

def reader_paths(plan, m):
    p=plan["standard"]
    need(set(m)=={"v","upstream","files"} and type(m["v"]) is int and m["v"]==1
         and m["upstream"]==p["upstream"],"wrong Reader inventory schema")
    leaves=m["files"]
    need(isinstance(leaves,dict) and len(leaves)==p["readerFiles"]
         and len({name.casefold() for name in leaves})==len(leaves)
         and {"runtime/bin/python","docreader-loopback.py","source/docreader/main.py","license/WeKnora-LICENSE","layout_reader.py"}<=leaves.keys(),
         "incomplete or aliased Reader inventory")
    need(leaves["runtime/bin/python"].get("mode")==0o555 and leaves["layout_reader.py"].get("mode")==0o444,
         "wrong Reader launcher file mode")
    total, result = 0, {}
    for name,row in leaves.items():
        need(safe_path(name,reader=True) and (name in ("docreader-loopback.py","layout_reader.py")
              or name.startswith(("runtime/","source/","license/"))) and isinstance(row,dict)
              and set(row)=={"mode","size","sha256"} and row["mode"] in (0o444,0o555)
              and type(row["size"]) is int and 0<=row["size"]<=128*BLOCK
              and isinstance(row["sha256"],str) and HEX.fullmatch(row["sha256"]), "unreviewed Reader inventory row")
        total+=row["size"]
        need(total<=1_200_000_000,"Reader size differs from the existing 600c inspection bound")
        result[READER+"/"+name]=(row["sha256"],row["mode"],128*BLOCK,row["size"])
    return result

def scan_preseal(root, expected):
    dirs = {""}
    for rel in expected:
        components=rel.split("/")
        dirs.update("/".join(components[:i]) for i in range(1,len(components)))
    pending = set(expected)
    identities = {}
    def visit(path, rel):
        info = path.lstat()
        need(rel in dirs and stat.S_ISDIR(info.st_mode) and stat.S_IMODE(info.st_mode)==0o500
             and path.resolve(strict=True)==path, "unreviewed preseal directory")
        with os.scandir(path) as children:
            for child in children:
                name=(rel+"/" if rel else "")+child.name
                if child.is_dir(follow_symlinks=False):
                    visit(path/child.name,name)
                else:
                    need(name in pending and child.is_file(follow_symlinks=False),"unexpected preseal path or nonregular file")
                    sha,mode,limit,size=expected[name]
                    _,file_identity=read_file(path/child.name,limit,sha,mode=mode,size=size)
                    identities[name]=file_identity
                    pending.remove(name)
        need(identity(info)==identity(path.lstat()),"preseal directory changed during inspection")
        identities[rel]=identity(info)
    visit(root,"")
    need(not pending,"missing reviewed preseal file")
    return identities

def recheck_preseal(root, observed):
    for path,identity_at_audit in observed.items():
        need(identity((root/path).lstat())==identity_at_audit,"observed preseal changed after inspection")

def check_standard(plan, root):
    p=plan["standard"]
    need(root.name=="PAIRNEW","use the isolated unsigned PAIRNEW preseal root")
    metadata=decode(read_file(root/DATA,BLOCK,p["descriptor"],mode=0o444,retain=True)[0])
    expected=scoped_standard_paths(plan,metadata)
    reader=decode(read_file(root/INDEX,6*BLOCK,p["readerIndex"],mode=0o444,retain=True)[0])
    expected.update(reader_paths(plan,reader))
    return scan_preseal(root,expected)

def verify_existing_inner_signature(root):
    # Verification only on a data path pinned by the descriptor; never exec the engine.
    subprocess.run(["/usr/bin/codesign","--verify","--strict",str(root/ENGINE)],
                   check=True,timeout=90,stdin=subprocess.DEVNULL,capture_output=True,
                   env={"PATH":"/usr/bin:/bin","LANG":"C"})

def status(lock, input_status="not checked"):
    return {"sourceBase":lock["sourceBase"],"product":lock["product"],"inputStatus":input_status,
            "assemblyReady":False,"releaseAdmission":False,"outerReviewAuthority":"unavailable",
            "outerAppSigned":False,"hostCompiled":False,"launched":False,"switched":False,"userDataTouched":False,
            "blockers":["NO_AUTHENTICATED_OUTSIDE_APP_REVIEW","NO_SIGNED_NATIVE_STANDARD_OUTER_APP","NO_ADMITTED_PRODUCTION_OWNER"]}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    modes=p.add_mutually_exclusive_group(required=True)
    modes.add_argument("--status",action="store_true")
    modes.add_argument("--require-release",action="store_true")
    modes.add_argument("--check-inputs",action="store_true")
    p.add_argument("--web-carrier",type=Path)
    p.add_argument("--standard-preseal",type=Path)
    args=p.parse_args()
    lock, lock_stat = pinned_metadata()
    if not args.check_inputs:
        need(args.web_carrier is None and args.standard_preseal is None,"release status accepts no app, paths or review input")
        print(json.dumps(status(lock),sort_keys=True))
        return 78 if args.require_release else 0
    need(sys.platform=="darwin" and platform.machine()=="arm64","reviewed preseal requires native arm64 Mac")
    need(args.web_carrier is not None and args.standard_preseal is not None,"two explicit isolated roots required")
    web,standard=args.web_carrier,args.standard_preseal
    approved_path(web);approved_path(standard)
    need(web!=standard and not web.is_relative_to(standard) and not standard.is_relative_to(web),
         "reviewed inputs must be disjoint")
    check_web(lock,web)
    observed=check_standard(lock,standard)
    verify_existing_inner_signature(standard)
    recheck_preseal(standard,observed)
    need(identity(LOCK.lstat())==lock_stat,"composition lock changed after inspection")
    result=status(lock,"reviewed Web carrier and Standard resource preseal bytes match")
    result.update({"webManifestSha256":lock["web"]["manifest"],"webTreeSha256":lock["web"]["tree"],
                   "standardDescriptorSha256":lock["standard"]["descriptor"],"standardResourceFiles":
                   lock["standard"]["descriptorFiles"]+lock["standard"]["readerFiles"]+2,
                   "innerEngineSignatureVerified":True,"innerEngineExecuted":False})
    print(json.dumps(result,sort_keys=True))
    return 0

if __name__=="__main__":
    try:
        sys.exit(main())
    except (OSError,ValueError,KeyError,RuntimeError,subprocess.SubprocessError) as exc:
        sys.exit(f"PAIR dormant Standard input preflight rejected: {exc}")
