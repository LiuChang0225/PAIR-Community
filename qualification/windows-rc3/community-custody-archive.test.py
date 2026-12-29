import hashlib
import importlib.util
import json
import os
import pathlib
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("custody_archive", pathlib.Path(__file__).with_name("community-custody-archive.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class CustodyArchiveTest(unittest.TestCase):
    def test_exact_members_and_changed_content_refused(self):
        with tempfile.TemporaryDirectory() as d:
            base = pathlib.Path(d).resolve()
            root = base / "root"
            root.mkdir()
            original = b"synthetic audit only"
            (root / "audit").write_bytes(original)
            expected = {"bytes":len(original),"sha256":hashlib.sha256(original).hexdigest()}
            plan = base / "plan.json"
            plan.write_text(json.dumps({"members":{"audit":expected}}))
            archive = base / "output.zip"
            m.pack(root, plan, archive)
            self.assertEqual(m.inspect(archive)["members"],{"audit":expected})
            (root / "audit").write_bytes(b"changed audit")
            with self.assertRaises(ValueError):
                m.pack(root, plan, base / "bad.zip")
            (root / "audit").unlink()
            (root / "other").write_bytes(original)
            os.link(root / "other", root / "audit")
            with self.assertRaises(ValueError):
                m.pack(root, plan, base / "aliased.zip")
    def test_extra_and_tampered_member_refused(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d)
            plan={"members":{"audit":{"bytes":1,"sha256":hashlib.sha256(b"A").hexdigest()}}}
            for bad in ("extra", "changed"):
                p=root/(bad+".zip")
                with zipfile.ZipFile(p,"w") as z:
                    z.writestr("audit",b"B" if bad=="changed" else b"A")
                    z.writestr("custody-manifest.json",json.dumps(plan))
                    if bad=="extra":
                        z.writestr("unknown",b"B")
                with self.assertRaises(ValueError):
                    m.inspect(p)

if __name__ == "__main__":
    unittest.main()
