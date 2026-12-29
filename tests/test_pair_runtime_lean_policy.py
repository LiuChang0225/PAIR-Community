"""Synthetic policy contracts; actual archives have independent native gates."""
import importlib.util
import json
from pathlib import Path
import unittest
import sys

sys.dont_write_bytecode=True
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("policy",ROOT/"scripts/pair-runtime-lean-policy.py")
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class TestPolicy(unittest.TestCase):
 def setUp(self):
  self.platform="darwin-arm64"
  self.root="packages/boot/qa"
  self.pty="node_modules/.pnpm/node-pty-lock/node_modules/node-pty"
  self.cache="upstream/"+self.root+"/lib/tsconfig.tsbuildinfo"
  self.cli="upstream/apps/cli/lib/tsconfig.tsbuildinfo"
  cache=p.encode({"version":"6.0.3","fileNames":["driver.ts"],"fileInfos":[{"version":"hash"}]})
  self.data={self.cache:cache,self.cli:cache,"upstream/"+self.root+"/lib/index.js":b"export const yes=true",
             "upstream/"+self.root+"/package.json":b"{}","upstream/apps/cli/package.json":b"{}"}
  for name in ("package.json","lib/utils.js","scripts/prebuild.js","scripts/post-install.js"):
   self.data["upstream/"+self.pty+"/"+name]=name.encode()
  for arch,files in p.ARCH_FILES.items():
   for name in files:self.data["upstream/"+self.pty+"/prebuilds/"+arch+"/"+name]=name.encode()
  self.foreign="upstream/"+self.pty+"/prebuilds/win32-x64/conpty.node"
  self.local="upstream/"+self.pty+"/prebuilds/darwin-arm64/pty.node"
  self.manifest={"schema":1,"kind":"PAIR-Web-Pi-runtime-prototype","platform":"darwin","arch":"arm64","pair":"a"*40,"node":"24.22.3","provenance":{"dshTree":"c3a6ea175ea2e34870ed22edac4b77df06467397"},
        "dsh":"22a53e17f6b4c38096bfa655da76c46f2f9887b3","provider":"d95c53e5e4ddb96bb41b34d604d2b0ef781055bb",
        "packages":[{"name":"@pair/qa","path":self.root,"version":"1"},{"name":"@pair/agent-runtime","path":"apps/cli","version":"1"},{"name":"node-pty","path":self.pty,"version":"1.2.0-beta.15"}],
        "links":{"upstream/alias":"upstream/"+self.pty}}
  self.original=p.NATIVE_LOADER_PROOF.copy()
  p.NATIVE_LOADER_PROOF={name:p.sha(name.encode()) for name in self.original}
 def tearDown(self):
  p.NATIVE_LOADER_PROOF=self.original
 def data_bytes(self):
  self.manifest["files"]={k:{"size":len(v),"sha256":p.sha(v),"mode":420} for k,v in self.data.items()}
  self.manifest["logicalBytes"]=sum(v["size"] for v in self.manifest["files"].values())
  data=p.encode(self.manifest)
  self.identity={"pairCommit":"a"*40,"upstream":{"commit":self.manifest["dsh"],"tree":self.manifest["provenance"]["dshTree"]},"provider":{"revision":self.manifest["provider"]}}
  return data
 def test_preserve_graph_and_native(self):
  data=self.data_bytes();plan=p.plan(data,self.identity,self.data.__getitem__)
  self.assertIn(self.cache,plan["removed"]);self.assertIn(self.foreign,plan["removed"])
  self.assertNotIn(self.cli,plan["removed"]);self.assertNotIn(self.local,plan["removed"])
  new=json.loads(p.derive(data,plan,"d"*64))
  self.assertEqual(new["pair"],self.manifest["pair"]);self.assertNotIn("derivative",new);self.assertEqual(new["packages"],self.manifest["packages"]);self.assertEqual(new["links"],self.manifest["links"])
  self.assertEqual(new["files"],{k:v for k,v in self.manifest["files"].items() if k not in plan["removed"]})
 def test_wrong_baseline_rejected(self):
  data=self.data_bytes()
  with self.assertRaisesRegex(ValueError,"Wrong exact baseline"):p.derive(data+b" ",p.plan(data,self.identity,self.data.__getitem__),"d"*64)
  with self.assertRaisesRegex(ValueError,"Wrong exact source"):p.plan(data,{**self.identity,"pairCommit":"f"*40},self.data.__getitem__)
 def test_qa_derivative_is_never_admitted(self):
  self.manifest["derivative"]={"kind":"qa-file-only"};data=self.data_bytes()
  with self.assertRaisesRegex(ValueError,"Unoptimized fresh source"):p.plan(data,self.identity,self.data.__getitem__)
 def test_alias_to_omission_rejected(self):
  self.manifest["links"]["upstream/foreign"]=self.foreign
  with self.assertRaisesRegex(ValueError,"invalidates alias"):p.plan(self.data_bytes(),self.identity,self.data.__getitem__)
 def test_unrecognized_cache_retained_exactly(self):
  for payload,why in ((p.encode({"version":"7.1.2","fileNames":[],"fileInfos":[]}),"unrecognized compiler-cache schema or version"),
                      (p.encode({"version":"6.0.3","fileNames":[]}),"unrecognized compiler-cache schema or version"),
                      (b"not recognized as JSON", "unrecognized compiler-cache encoding"),
                      (b"\xff\x00", "unrecognized compiler-cache encoding"),
                      (p.encode([]), "unrecognized compiler-cache schema or version")):
   with self.subTest(payload=payload):
    self.data[self.cache]=payload
    baseline=self.data_bytes();plan=p.plan(baseline,self.identity,self.data.__getitem__)
    self.assertNotIn(self.cache,plan["removed"]);self.assertEqual(plan["retainedUnclassifiedCompilerMetadata"][self.cache],{**self.manifest["files"][self.cache],"package":"@pair/qa","version":"1","reason":why})
    self.assertEqual(json.loads(p.derive(baseline,plan,"d"*64))["files"][self.cache],self.manifest["files"][self.cache]);self.assertIn(self.foreign,plan["removed"])
 def test_unrecognized_cache_name_retained(self):
  outside=self.cache.replace("tsconfig.tsbuildinfo","unknown.tsbuildinfo");self.data[outside]=self.data[self.cache]
  plan=p.plan(self.data_bytes(),self.identity,self.data.__getitem__)
  self.assertIn(self.cache,plan["removed"]);self.assertNotIn(outside,plan["removed"]);self.assertEqual(plan["retainedUnclassifiedCompilerMetadata"][outside]["reason"],"unrecognized incremental-cache path")
 def test_cache_hash_or_size_drift_rejected_even_if_unclassified(self):
  self.data[self.cache]=p.encode({"version":"7.1.2","fileNames":[],"fileInfos":[]});baseline=self.data_bytes()
  for altered in (b"x"*len(self.data[self.cache]), self.data[self.cache]+b" "):
   with self.subTest(altered=altered):
    with self.assertRaisesRegex(ValueError,"Compiler cache bytes drifted"):p.plan(baseline,self.identity,lambda k:altered if k==self.cache else self.data[k])
 def test_unknown_prebuild_rejected(self):
  self.data["upstream/"+self.pty+"/prebuilds/win32-x64/NOTICE"]=b"Do not remove this"
  with self.assertRaisesRegex(ValueError,"Unexpected node-pty prebuild"):p.plan(self.data_bytes(),self.identity,self.data.__getitem__)
 def test_omission_tamper_rejected(self):
  data=self.data_bytes();plan=p.plan(data,self.identity,self.data.__getitem__)
  plan["removed"][self.cache]["size"]+=1
  with self.assertRaisesRegex(ValueError,"Changed omission metadata"):p.derive(data,plan,"d"*64)

if __name__=="__main__":unittest.main()
