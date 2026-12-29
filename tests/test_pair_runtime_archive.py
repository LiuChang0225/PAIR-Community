import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("verify_archive", Path(__file__).resolve().parents[1]/"scripts/verify-pair-runtime-archive.py")
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)

class ArchivePolicy(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.stage = Path(self.temp.name)/"stage"
        self.stage.mkdir()
        (self.stage/"hello").write_bytes(b"hello")
        (self.stage/"link").symlink_to("hello")
        (self.stage/verify.MANIFEST).write_text(json.dumps({"files":{"hello":{"size":5,"mode":(self.stage/"hello").stat().st_mode & 0o777,"sha256":hashlib.sha256(b"hello").hexdigest()}},"links":{"link":"hello"}}))
        self.archive = self.stage.parent/"candidate.tar.gz"

    def tearDown(self):
        self.temp.cleanup()

    def pack(self, extra=None):
        with tarfile.open(self.archive,"w:gz") as tar:
            tar.add(self.stage,arcname=self.stage.name,recursive=True)
            if extra:
                entry=tarfile.TarInfo(extra)
                entry.size=1
                tar.addfile(entry,io.BytesIO(b"x"))

    def test_exact(self):
        self.pack()
        self.assertEqual(verify.verify_archive(self.stage,self.archive)["regular"],2)

    def test_extra_metadata_duplicate_escape(self):
        for name in ["stage/._hello","stage/hello","stage/extra","stage/../escape","/absolute"]:
            with self.subTest(name=name):
                self.pack(name)
                with self.assertRaises(ValueError):
                    verify.verify_archive(self.stage,self.archive)

    def test_wrong_mode_link_and_metadata(self):
        for name in ["mode","link","metadata"]:
            with self.subTest(name=name):
                def corrupt(member):
                    if name == "mode" and member.name == "stage/hello":
                        member.mode ^= 0o100
                    if name == "link" and member.name == "stage/link":
                        member.linkname = "../outside"
                    if name == "metadata" and member.name == "stage/hello":
                        member.pax_headers["LIBARCHIVE.xattr.private"] = "dummy"
                    return member
                with tarfile.open(self.archive,"w:gz") as tar:
                    tar.add(self.stage,arcname=self.stage.name,recursive=True,filter=corrupt)
                with self.assertRaises(ValueError):
                    verify.verify_archive(self.stage,self.archive)

    def test_same_size_tamper(self):
        (self.stage/"hello").write_bytes(b"xello")
        self.pack()
        with self.assertRaisesRegex(ValueError,"Wrong file digest"):
            verify.verify_archive(self.stage,self.archive)

if __name__ == "__main__":
    unittest.main()
