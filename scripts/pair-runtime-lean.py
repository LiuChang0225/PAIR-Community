#!/usr/bin/env python3
"""Native, exact reviewed omission plan for a fresh PAIR source runtime.

Audit is read-only. Apply only to an isolated physical candidate, after an
independent reviewer approves the identical plan; ordinary builds never silently
prune. Original source revision and package/alias graph remain unchanged.
"""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import platform
import stat
import subprocess
import sys
sys.dont_write_bytecode=True

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("policy",ROOT/"scripts/pair-runtime-lean-policy.py")
policy=importlib.util.module_from_spec(spec);spec.loader.exec_module(policy)
require=policy.require
MANIFEST="pair-runtime-prototype.json"

def file_digest(p):
 with p.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()

def native_target(m):
 observed={"Darwin":("darwin","arm64"),"Windows":("win32","x64")}.get(platform.system())
 machine=platform.machine().lower()
 require(observed==(m["platform"],m["arch"]) and machine in ({"arm64","aarch64"} if m["platform"]=="darwin" else {"amd64","x86_64"}),"Use the actual native target")

def physical(stage,name):
 parts=name.split("/")
 require(all(p and p not in (".","..") and "\\" not in p and ":" not in p for p in parts),"Unsafe manifest path")
 path=stage.joinpath(*parts)
 require(path.is_file() and not path.is_symlink() and path.resolve()==path,"Expected physical staged file")
 return path

def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument("command",choices=["audit","apply"]);p.add_argument("--runtime",type=pathlib.Path,required=True)
 p.add_argument("--identity",type=pathlib.Path,required=True);p.add_argument("--node",type=pathlib.Path,required=True)
 p.add_argument("--output",type=pathlib.Path,required=True);p.add_argument("--reviewed",type=pathlib.Path)
 a=p.parse_args()
 stage=a.runtime.absolute();out=a.output.absolute();node=a.node.resolve(strict=True)
 require(stage==stage.resolve() and stage.is_dir() and not stage.is_symlink(),"Use a physical native candidate stage")
 require(not out.exists() and not out.is_symlink() and out.parent.resolve()==out.parent and stage not in out.parents,"Output must be fresh outside candidate")
 require(subprocess.check_output([str(node),"-p","process.versions.node"]).strip()==b"24.22.3","Approved Node24.22.3 required")
 subprocess.run([str(node),str(ROOT/"scripts/pair-release-manifest.mjs"),"verify",str(a.identity)],check=True)
 identity=json.loads(a.identity.read_bytes())
 manifest=physical(stage,MANIFEST)
 data=manifest.read_bytes();m=json.loads(data);native_target(m)
 def verify():
  subprocess.run([str(node),str(physical(stage,"pair-runtime-prototype.mjs")),"verify","--runtime",str(stage)],check=True)
 verify()
 plan=policy.plan(data,identity,lambda n:physical(stage,n).read_bytes())
 if a.command=="audit":
  require(a.reviewed is None,"Audit cannot take a review lock")
  with out.open("xb") as f:f.write(policy.encode(plan))
  print(json.dumps({"audit":str(out.name),"pair":m["pair"],"before":plan["before"],"after":plan["after"],"removedByReason":plan["removedByReason"],"retainedUnclassifiedCompilerMetadata":{"files":len(plan["retainedUnclassifiedCompilerMetadata"]),"logicalBytes":sum(x["size"] for x in plan["retainedUnclassifiedCompilerMetadata"].values())}}))
  return
 require(a.reviewed is not None,"Apply requires the independently approved exact plan")
 raw=a.reviewed.read_bytes();reviewed=json.loads(raw)
 require(reviewed==plan,"Fresh native omission inventory differs from reviewed lock")
 updated=policy.derive(data,reviewed,policy.sha(raw))
 # Verify every omitted file again before mutation, including native path identity.
 for name,row in plan["removed"].items():
  f=physical(stage,name);s=f.stat()
  require(s.st_size==row["size"] and file_digest(f)==row["sha256"],"Omission bytes drifted")
  if m["platform"]=="darwin":require(stat.S_IMODE(s.st_mode)==row["mode"],"Omission mode drifted")
 for name in plan["removed"]:physical(stage,name).unlink()
 manifest.write_bytes(updated)
 verify()
 with out.open("xb") as f:f.write(policy.encode({"kind":"PAIR-reviewed-native-lean-receipt","sourcePair":m["pair"],"baseManifestSha256":policy.sha(data),"manifestSha256":policy.sha(updated),"reviewedPlanSha256":policy.sha(raw),"before":plan["before"],"after":plan["after"],"removedByReason":plan["removedByReason"],"retainedUnclassifiedCompilerMetadata":{"files":len(plan["retainedUnclassifiedCompilerMetadata"]),"logicalBytes":sum(x["size"] for x in plan["retainedUnclassifiedCompilerMetadata"].values())},"packages":plan["packages"],"links":plan["links"],"postverify":True}))
if __name__=="__main__":main()
