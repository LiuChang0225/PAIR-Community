"""File-only lean policy for a fresh, independently reviewed native source build."""
import hashlib
import json
import re

# Same audited node-pty loader bytes from the 2026-12-25 native QA.
# A dependency upgrade needs a new independent source review, not a relaxed check.
NATIVE_LOADER_PROOF = {
 "package.json":"f4a19bbc7cf4c2e35c081e6a18a3d11d21c54c2f3cc25bfe48142742a781b71d",
 "lib/utils.js":"807bc62c8b702377d591136862309718ba48fb2b9eca54f4b25fbe43838c8fc6",
 "scripts/prebuild.js":"7e604b10f7769d7dc95947d3481c00513b9e3bb6c561d5264506350a16a0381a",
 "scripts/post-install.js":"98b3f6379debdab20eea21f216e0d09fa38c7757ddc3411f1a743eae7f5be14a"
}
ARCH_FILES = {
 "darwin-arm64":{"pty.node","spawn-helper"}, "darwin-x64":{"pty.node","spawn-helper"},
 "linux-arm64":{"pty.node"}, "linux-x64":{"pty.node"},
 **{arch:{"conpty.node","conpty.pdb","conpty_console_list.node","conpty_console_list.pdb","conpty/conpty.dll","conpty/OpenConsole.exe"} for arch in ("win32-arm64","win32-x64")}
}
def require(ok,msg):
 if not ok: raise ValueError(msg)
def sha(b):
 return hashlib.sha256(b).hexdigest()
def encode(data):
 return (json.dumps(data,ensure_ascii=False,indent=2)+"\n").encode()
def plan(data,identity,read):
 m=json.loads(data)
 platform=m["platform"]+"-"+m["arch"]
 require(platform in ("darwin-arm64","win32-x64") and m["node"]=="24.22.3","Wrong target")
 require(m.get("schema")==1 and m.get("kind")=="PAIR-Web-Pi-runtime-prototype" and not m.get("derivative") and not m.get("leanOptimization"),"Unoptimized fresh source manifest required")
 require(re.fullmatch(r"[0-9a-f]{40}",identity["pairCommit"]) and m["pair"]==identity["pairCommit"],"Wrong exact source")
 require(m["dsh"]==identity["upstream"]["commit"] and m.get("provenance",{}).get("dshTree")==identity["upstream"]["tree"] and m["provider"]==identity["provider"]["revision"],"Wrong DSH/Provider pins")
 base={"pair":m["pair"],"manifest":sha(data),"dsh":m["dsh"],"dshTree":m["provenance"]["dshTree"],"provider":m["provider"]}
 files=m["files"]
 require(sum(v["size"] for v in files.values())==m["logicalBytes"],"Baseline logicalBytes mismatch")
 own={"upstream/"+p["path"]:p for p in m["packages"] if p["path"].startswith(("apps/","packages/","native/")) and not p["path"].startswith("apps/cli") and "node_modules" not in p["path"].split("/")}
 ptys=[p for p in m["packages"] if p["name"]=="node-pty"]
 require(len(ptys)==1 and ptys[0]["version"]=="1.2.0-beta.15","Unknown node-pty package")
 pty="upstream/"+ptys[0]["path"]
 proof={}
 for rel in ("package.json","lib/utils.js","scripts/prebuild.js","scripts/post-install.js"):
  path=pty+"/"+rel; proof[rel]=sha(read(path));require(proof[rel]==files[path]["sha256"]==NATIVE_LOADER_PROOF[rel],"Changed native loader evidence")
 removed={}; native={}; unclassified_cache={}
 def omit(path,pkg,reason):
  require(path not in removed and path not in m["links"],"Duplicate or alias omission")
  removed[path]={**files[path],"package":pkg["name"],"version":pkg["version"],"reason":reason}
 for path in files:
  if path.endswith(".tsbuildinfo"):
   root=next((p for p in own if path.startswith(p+"/lib/")),None)
   if root:
    name=path.rsplit("/",1)[1]
    b=read(path)
    # The exact bytes/inventory still must agree even when classification is
    # uncertain. Retaining a new compiler's metadata is not a verification
    # fallback, and a future reviewed compiler format may extend this policy.
    require(len(b)==files[path]["size"] and sha(b)==files[path]["sha256"],"Compiler cache bytes drifted")
    reason=None
    if not (name==".tsbuildinfo" or re.fullmatch(r"tsconfig(?:\.[A-Za-z0-9_-]+)*\.tsbuildinfo",name)):
     reason="unrecognized incremental-cache path"
    else:
     try: cache=json.loads(b)
     except (json.JSONDecodeError,UnicodeDecodeError): reason="unrecognized compiler-cache encoding"
     else:
      if not (isinstance(cache,dict) and cache.get("version")=="6.0.3" and isinstance(cache.get("fileNames"),list) and isinstance(cache.get("fileInfos"),list)):
       reason="unrecognized compiler-cache schema or version"
    if reason:
     # The candidate remains intact. Record only manifest metadata and a
     # fixed classification reason, never contents or compiler paths within.
     unclassified_cache[path]={**files[path],"package":own[root]["name"],"version":own[root]["version"],"reason":reason}
    else: omit(path,own[root],"workspace TypeScript incremental build metadata")
  if path.startswith(pty+"/prebuilds/"):
   rest=path[len(pty+"/prebuilds/"):]; arch,name=rest.split("/",1)
   require(arch in ARCH_FILES and name in ARCH_FILES[arch],"Unexpected node-pty prebuild")
   native.setdefault(arch,set()).add(name)
   if arch!=platform:omit(path,ptys[0],"node-pty prebuild for other OS/CPU")
 require(native.get(platform)==ARCH_FILES[platform],"Current-platform node-pty prebuild incomplete")
 retained=set(files)-set(removed)
 ancestors=set()
 for row in [*retained,*m["links"]]:
  parts=row.split("/");ancestors.update("/".join(parts[:i]) for i in range(1,len(parts)))
 require(all(target in retained or target in ancestors for target in m["links"].values()),"Omission invalidates alias target")
 require(all("upstream/"+p["path"]+"/package.json" in retained for p in m["packages"]),"Package identity lost")
 reasons={}
 for row in removed.values():
  r=reasons.setdefault(row["reason"],{"files":0,"logicalBytes":0});r["files"]+=1;r["logicalBytes"]+=row["size"]
 return {"platform":platform,"baseline":base,"packages":len(m["packages"]),"links":len(m["links"]),
 "before":{"files":len(files),"logicalBytes":m["logicalBytes"]},"after":{"files":len(retained),"logicalBytes":sum(files[f]["size"] for f in retained)},
 "removedByReason":reasons,"nodePtyLoaderProof":proof,
 "retainedUnclassifiedCompilerMetadata":dict(sorted(unclassified_cache.items())),"removed":dict(sorted(removed.items()))}
def derive(data,reviewed,lock_hash):
 m=json.loads(data)
 require(sha(data)==reviewed["baseline"]["manifest"] and m["pair"]==reviewed["baseline"]["pair"] and re.fullmatch(r"[0-9a-f]{64}",lock_hash),"Wrong exact baseline or reviewed lock")
 old_files=m["files"].copy()
 for path,row in reviewed["removed"].items():
  item=m["files"].pop(path)
  require(item=={k:row[k] for k in item},"Changed omission metadata")
 m["logicalBytes"]=sum(v["size"] for v in m["files"].values())
 m["leanOptimization"]={"kind":"reviewed-file-only-native-source-build","sourcePair":m["pair"],
 "baseManifestSha256":sha(data),"policyLockSha256":lock_hash,"removedFiles":len(reviewed["removed"]),
 "removedLogicalBytes":reviewed["before"]["logicalBytes"]-reviewed["after"]["logicalBytes"],
 "compiledGraphUnchanged":True,"retainedContentUnchanged":True}
 require(m["files"]=={k:v for k,v in old_files.items() if k not in reviewed["removed"]},"Retained content drift")
 return encode(m)
