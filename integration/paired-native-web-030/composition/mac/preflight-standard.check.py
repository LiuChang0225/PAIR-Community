#!/usr/bin/env python3
"""Targeted preflight tests; no app is signed, started or admitted."""
import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

binary = Path(__file__).resolve().with_name("preflight-standard.py")
module = runpy.run_path(str(binary))
lock, _ = module["pinned_metadata"]()
metadata = None

def rejected(fn, marker):
    with unittest.TestCase().assertRaisesRegex(ValueError,marker):
        fn()

class Gate(unittest.TestCase):
    def test_no_possible_release_or_review_input(self):
        blocked=subprocess.run([sys.executable,str(binary),"--require-release"],capture_output=True)
        self.assertEqual(blocked.returncode,78)
        proof=json.loads(blocked.stdout)
        self.assertFalse(proof["releaseAdmission"])
        self.assertFalse(proof["assemblyReady"])
        self.assertFalse(proof["outerAppSigned"])
        self.assertEqual(proof["outerReviewAuthority"],"unavailable")
        fake=subprocess.run([sys.executable,str(binary),"--require-release","--web-carrier","/unsupported"],
                            capture_output=True)
        self.assertNotEqual(fake.returncode,0)
        self.assertIn(b"accepts no",fake.stderr)

    def test_linked_or_unsealed_physical_fixture_is_denied(self):
        body = b"isolated static bytes"
        with tempfile.TemporaryDirectory() as work:
            p=Path(work).resolve()/"PAIRNEW"
            p.mkdir(); (p/"sub").mkdir()
            target=p/"sub/known"; target.write_bytes(body); target.chmod(0o444)
            fixture={"sub/known":(hashlib.sha256(body).hexdigest(),0o444,32,len(body))}
            try:
                (p/"sub").chmod(0o500); p.chmod(0o500)
                observed=module["scan_preseal"](p,fixture)
                module["recheck_preseal"](p,observed)
                target.chmod(0o644)
                rejected(lambda:module["scan_preseal"](p,fixture),"unreviewed resource size or mode")
                target.chmod(0o444)
                (p/"sub").chmod(0o700); target.unlink()
                target.symlink_to("untrusted")
                (p/"sub").chmod(0o500)
                rejected(lambda:module["scan_preseal"](p,fixture),"nonregular file")
                (p/"sub").chmod(0o700); target.unlink()
                target.write_bytes(body); target.chmod(0o444)
                (p/"sub"/"unapproved").write_text("extra")
                (p/"sub").chmod(0o500)
                rejected(lambda:module["scan_preseal"](p,fixture),"unexpected preseal path")
            finally:
                p.chmod(0o700); (p/"sub").chmod(0o700)

    def test_reader_manifest_expands_closed_scope(self):
        plan=deepcopy(lock);plan["standard"]["readerFiles"]=5
        file_meta={"mode":0o444,"size":0,"sha256":hashlib.sha256(b"").hexdigest()}
        files={n:dict(file_meta) for n in ("runtime/bin/python","docreader-loopback.py",
          "source/docreader/main.py","license/WeKnora-LICENSE","layout_reader.py")}
        files["runtime/bin/python"]["mode"]=0o555
        reader={"v":1,"upstream":plan["standard"]["upstream"],"files":files}
        self.assertEqual(len(module["reader_paths"](plan,reader)),5)
        files["runtime/bin/python"]["mode"]=0o755
        rejected(lambda:module["reader_paths"](plan,reader),"launcher file mode")

    def test_exact_exported_metadata_not_a_random_receipt(self):
        if metadata is None:
            self.skipTest("provide independently checked metadata archive for exact source check")
        self.assertEqual(hashlib.sha256(metadata.read_bytes()).hexdigest(),
          "58dcaa68b510697b58d159a2739c596d21cd20aa2576a7d4196187e48c0e1b2d")
        with ZipFile(metadata) as z:
            standard=z.read("pairkb-standard-091-production.json")
            self.assertEqual(hashlib.sha256(standard).hexdigest(),lock["standard"]["descriptor"])
            checked=module["scoped_standard_paths"](lock,json.loads(standard))
            self.assertEqual(len(checked),772)
            for name in ("manifest","verified","closure"):
                raw=z.read(f"mac-carrier/{name}.json")
                self.assertEqual(hashlib.sha256(raw).hexdigest(),lock["web"][name])
            receipt=z.read("preseal-receipt-without-local-path.json")
            self.assertEqual(hashlib.sha256(receipt).hexdigest(),lock["standard"]["presealReceiptReference"])
            self.assertFalse(json.loads(receipt)["assemblyReady"])
            manifest=json.loads(z.read("mac-carrier/manifest.json"))
            verified=json.loads(z.read("mac-carrier/verified.json"))
            closure=json.loads(z.read("mac-carrier/closure.json"))
            module["validate_web_metadata"](lock,manifest,verified,closure)
            fake=dict(verified,signed=True,activePointerUnchanged=False)
            rejected(lambda:module["validate_web_metadata"](lock,manifest,fake,closure),"unapproved native Web")
            descriptor=json.loads(standard)
            files=descriptor["files"]
            resource=next(k for k in files if k.startswith(module["GRAPH"]+"/neo4j/conf/"))
            files[module["GRAPH"]+"/neo4j/data/fake.db"]=files.pop(resource)
            rejected(lambda:module["scoped_standard_paths"](lock,descriptor),"unapproved Graph resource")

if __name__=="__main__":
    args=argparse.ArgumentParser()
    args.add_argument("--reviewed-metadata",type=Path)
    metadata=args.parse_args().reviewed_metadata
    unittest.main(argv=[sys.argv[0]])
