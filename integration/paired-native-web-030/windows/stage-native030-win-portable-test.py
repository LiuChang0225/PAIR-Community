#!/usr/bin/env python3
"""Focused portable stage tests. Fixtures are inert, not installation artifacts."""
import base64
from hashlib import sha256, sha512
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
import unittest
import zipfile
import runpy

TOOL = Path(__file__).with_name("stage-native030-win-portable.py")
module = runpy.run_path(TOOL)
VENDOR = module["VENDOR"]


class Tests(unittest.TestCase):
    def test_missing_inputs_exit_two_never_create_archive(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "approved"
            root.mkdir()
            out = Path(tmp) / "must-not-exist.zip"
            p = subprocess.run([sys.executable, "-I", "-B", str(TOOL), "--assets", str(root),
                                "--output", str(out)], capture_output=True, text=True)
            self.assertEqual(p.returncode, 2, p.stderr)
            report = json.loads(p.stdout)
            self.assertFalse(out.exists())
            self.assertFalse(report["packageCreated"])
            self.assertFalse(report["releaseReady"])
            self.assertEqual({r["role"] for r in report["missingOrRejected"]}, set(VENDOR))

    def test_archive_cannot_write_private_traversal_or_colliding_ntfs_members(self):
        for names in (("ok/../escape",), ("PAIR/Id", "pair/id"), ("Dir/one","dir/two"),
                      ("AUX.txt",), ("product/.env",), ("product/readme.txt:extra",)):
            with self.subTest(names=names), BytesIO() as raw:
                with zipfile.ZipFile(raw, "w") as out:
                    for name in names:
                        out.writestr(name, b"fixture")
                with zipfile.ZipFile(raw) as checked:
                    with self.assertRaises(ValueError):
                        module["zip_names"](checked)

    def test_real_package_set_schema_enforces_identity_target_and_local_lock(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            pack = root / "desktop-packages"
            pack.mkdir()
            rows, links = [], []
            for i, (name, version) in enumerate(module["DEPENDENCIES"].items()):
                file = f"pkg{i}.tgz"
                payload = json.dumps({"name":name,"version":version,
                                      "dependencies":{"@pair/agent-factory":"0.1.0-alpha.1"},
                                      "os":["win32"],"cpu":["x64"]}).encode()
                with tarfile.open(pack/file, "w:gz") as tar:
                    t = tarfile.TarInfo("package/package.json")
                    t.size = len(payload)
                    tar.addfile(t, BytesIO(payload))
                body = (pack/file).read_bytes()
                rows.append({"name":name,"version":version,"file":file,"bytes":len(body),
                             "integrity":"sha512-"+base64.b64encode(sha512(body).digest()).decode()})
                links.append(f"    version: file:desktop-packages/{file}")
            index = root/"desktop-packages.json"
            index.write_text(json.dumps({"schemaVersion":1,"packages":rows}))
            lock = root/"pnpm-lock.yaml"
            lock.write_text("\n".join(links))
            problems = []
            module["verify_package_set"](index,lock,{},problems)
            self.assertEqual(problems,[])
            lock.write_text("\n".join(links)+f"\n  '{rows[0]['name']}@{rows[0]['version']}':\n")
            module["verify_package_set"](index,lock,{},problems)
            self.assertEqual(problems[0]["code"],"CORE_PACKAGE_REGISTRY_FALLBACK")
            lock.write_text("\n".join(links)+ "\n  '@deepseek-ai/dsh-agent-loop@0.3.0-alpha.1':\n")
            with self.assertRaisesRegex(ValueError,"STOCK_AGENT_LOOP_LOCKFILE"):
                module["verify_package_set"](index,lock,{},[])

    def test_approved_copy_writer_constructs_deterministic_portable_layout(self):
        # The real CLI does not accept inert fixture bytes as a pinned Node archive
        # or launcher. Exercise only the post-verification writer here.
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            assets = {}
            node = module["NODE"]
            mapping = {
                "NODE_24_WIN64_ARCHIVE":{node+"/node.exe":"not executable",node+"/LICENSE":"inert vendor notice"},
                "PAIR_030_WINDOWS_PRODUCT_TREE":{"lib/bin.js":"inert entry fixture"},
                "STANDARD_091_WINDOWS_KB_TREE":{"fixture.txt":"inert knowledge fixture"},
            }
            for key, relative in VENDOR.items():
                path = root / Path(relative).name
                assets[key] = path
                if key in mapping:
                    with zipfile.ZipFile(path,"w") as z:
                        for name, value in mapping[key].items():
                            z.writestr(name,value)
                else:
                    path.write_text("inert fixture")
            report = {"releaseReady":False,"runtimeExecuted":False}
            pins = {"sha256":{}}
            a = root/"a.fixture"
            b = root/"b.fixture"
            module["write_candidate"](a,assets,pins,report)
            module["write_candidate"](b,assets,pins,report)
            self.assertEqual(sha256(a.read_bytes()).digest(),sha256(b.read_bytes()).digest())
            with zipfile.ZipFile(a) as z:
                self.assertIsNone(z.testzip())
                self.assertEqual(set(z.namelist()),{
                    "runtime/node.exe","runtime/LICENSE","PAIR.exe","product/lib/bin.js","pair-kb/fixture.txt",
                    "release-inputs/desktop-packages.json","release-inputs/pnpm-lock.yaml",
                    "release-inputs/launcher-binding.json","release-inputs/assembly.json",
                })
                self.assertFalse(json.loads(z.read("release-inputs/assembly.json"))["releaseReady"])


if __name__ == "__main__":
    unittest.main()

