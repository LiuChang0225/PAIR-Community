import hashlib
import importlib.util
import json
from pathlib import Path
import stat
import tempfile
import unittest
import warnings
import zipfile

spec = importlib.util.spec_from_file_location("win_archive", Path(__file__).resolve().parents[1]/"scripts/pair-runtime-win-archive.py")
win = importlib.util.module_from_spec(spec)
spec.loader.exec_module(win)

class WinPortableZip(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.stage = self.root/"stage"
        (self.stage/"p").mkdir(parents=True)
        (self.stage/"p/data").write_bytes(b"hello")
        self.manifest = {"kind":"PAIR-Web-Pi-runtime-prototype", "platform":"win32", "arch":"x64", "node":"24.22.3",
                        "files":{"p/data":{"size":5,"sha256":hashlib.sha256(b"hello").hexdigest(),"mode":420}},
                        "links":{"mods/p":"p","alias-data":"p/data"},"linkTypes":{"mods/p":"junction","alias-data":"copy"}}
        (self.stage/win.MANIFEST).write_text(json.dumps(self.manifest))
        self.archive = self.root/"candidate.zip"
    def tearDown(self):
        self.temp.cleanup()

    def test_only_regular_files_extract_to_new_dir(self):
        # The alias map is retained but no native link object is written to ZIP.
        r = win.pack(self.stage, self.archive)
        self.assertEqual(r["regular"],2)
        with zipfile.ZipFile(self.archive) as z:
            self.assertEqual(set(z.namelist()),{"p/data",win.MANIFEST})
        target = self.root/"new"
        e = win.extract(self.archive,target,r["archiveSha256"])
        self.assertFalse(e["aliasesRealized"])
        self.assertEqual((target/"p/data").read_bytes(),b"hello")
        self.assertFalse((target/"mods/p").exists())
        self.assertFalse((target/"alias-data").exists())
        with self.assertRaises(ValueError):
            win.extract(self.archive,target,r["archiveSha256"])

    def test_digest_extra_member_and_same_size_tamper(self):
        r=win.pack(self.stage,self.archive)
        with self.assertRaisesRegex(ValueError,"SHA-256 mismatch"):
            win.extract(self.archive,self.root/"new","0"*64)
        with zipfile.ZipFile(self.archive,"a") as z:
            z.writestr("mods/p","link object")
        with zipfile.ZipFile(self.archive) as z:
            with self.assertRaisesRegex(ValueError,"member set"):
                win.validate_zip(z)
        (self.stage/"p/data").write_bytes(b"HELLO")
        with self.assertRaisesRegex(ValueError,"digest"):
            win.pack(self.stage,self.root/"altered.zip")

    def test_zip_member_symlink_and_duplicate(self):
        with zipfile.ZipFile(self.archive,"w") as z:
            z.writestr(win.MANIFEST,json.dumps(self.manifest))
            i=zipfile.ZipInfo("p/data")
            i.create_system=3
            i.external_attr=(stat.S_IFLNK|0o777)<<16
            z.writestr(i,"hello")
        with zipfile.ZipFile(self.archive) as z:
            with self.assertRaisesRegex(ValueError,"metadata"):
                win.validate_zip(z)

    def test_genuine_duplicate_regular_member(self):
        r=win.pack(self.stage,self.archive)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore",UserWarning)
            with zipfile.ZipFile(self.archive,"a") as z:
                z.writestr("p/data","hello")
        with zipfile.ZipFile(self.archive) as z:
            with self.assertRaisesRegex(ValueError,"Duplicate archive member"):
                win.validate_zip(z)

    def test_windows_inventory_rejects_unsafe_paths(self):
        for name in ["../escape","C:/absolute","CON.txt","CONIN$","conout$.txt","P/other","p/DATA","mods/p/child","data."]:
            with self.subTest(name=name):
                m=json.loads(json.dumps(self.manifest))
                m["files"][name]=m["files"]["p/data"]
                with self.assertRaises(ValueError):
                    win.inventory(m)
        self.manifest["links"]["mods/p"]="outside"
        with self.assertRaises(ValueError):
            win.inventory(self.manifest)

if __name__ == "__main__":
    unittest.main()
