"""Source-only negative tests; actual files are verified by stage on CI."""
import base64
import copy
import csv
import hashlib
from io import BytesIO, StringIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import stage


class InputContract(unittest.TestCase):
    def test_current_closure_and_exact_patch(self):
        stage.evaluate_dependencies()
        self.assertEqual(len(stage.LOCK["wheels"]),10)
        self.assertEqual(next(r["version"] for r in stage.LOCK["wheels"] if r["name"]=="pypdf"),"7.2.0")
        self.assertEqual(stage.LOCK["pythonVersion"],"3.14.11")

    def test_missing_dependency_or_wrong_version_fails(self):
        for version in ("6.21.4","8.0.0"):
            bad=copy.deepcopy(stage.LOCK)
            row=next(r for r in bad["wheels"] if r["name"]=="pypdf")
            row["version"]=version
            with patch.object(stage,"LOCK",bad), self.assertRaises(ValueError):
                stage.evaluate_dependencies()
        bad=copy.deepcopy(stage.LOCK)
        row=next(r for r in bad["wheels"] if r["name"]=="python-docx")
        row["requiresDist"].append("unreviewed-runtime>=1")
        with patch.object(stage,"LOCK",bad), self.assertRaises(ValueError):
            stage.evaluate_dependencies()

    def test_only_windows_relative_names(self):
        self.assertTrue(stage.path_ok("site-packages/package/_data.cp314-win_amd64.pyd"))
        for n in ("", "../file","a/../file","a//file","/file","C:/file","a\\file",
                  "x:Zone.Identifier","CON.txt","a/NUL","a/abc.","a/abc ","a/*","a/\x00"):
            self.assertFalse(stage.path_ok(n),repr(n))

    def test_zip_duplicate_and_traversal_fail_closed(self):
        for names in [("a.py","A.PY"),("../bad",),("a:stream",)]:
            b=BytesIO()
            with zipfile.ZipFile(b,"w") as z:
                for n in names: z.writestr(n,b"test")
            with zipfile.ZipFile(b) as z, self.assertRaises(ValueError):
                stage.read_zip(z,{"filename":"synthetic"})

    def test_exact_input_hash_and_size(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"test.whl";p.write_bytes(b"first")
            r={"filename":p.name,"size":5,"sha256":stage.sha(b"first")}
            stage.validate_input(p,r)
            p.write_bytes(b"wrong")
            with self.assertRaises(ValueError): stage.validate_input(p,r)

    def test_wheel_record_requires_actual_bytes_and_full_roster(self):
        prefix="fixture-1.dist-info/"
        f={"fixture.py":b"test",prefix+"METADATA":b"Name: fixture\nVersion: 1\nRequires-Python: >=3.8\n",prefix+"WHEEL":b"Wheel-Version: 1.0\n"}
        stream=StringIO(newline="")
        writer=csv.writer(stream,lineterminator="\n")
        for n,b in f.items():
            writer.writerow((n,"sha256="+base64.urlsafe_b64encode(hashlib.sha256(b).digest()).decode().rstrip("="),str(len(b))))
        writer.writerow((prefix+"RECORD","",""))
        f[prefix+"RECORD"]=stream.getvalue().encode("utf8")
        r={"meta":prefix+"METADATA","metadataSha256":stage.sha(f[prefix+"METADATA"]),
           "wheelMetadataSha256":stage.sha(f[prefix+"WHEEL"]),"recordSha256":stage.sha(f[prefix+"RECORD"]),
           "requiresPython":">=3.8","requiresDist":[],"licenseMembers":[],"nativeMembers":[],"wheelDataMembers":[]}
        self.assertEqual(stage.wheel_record(f,r),prefix)
        changed=dict(f);changed["fixture.py"]=b"evil"
        with self.assertRaises(ValueError): stage.wheel_record(changed,r)
        extra=dict(f);extra["extra.py"]=b"new"
        with self.assertRaises(ValueError): stage.wheel_record(extra,r)


if __name__ == "__main__":
    unittest.main()
