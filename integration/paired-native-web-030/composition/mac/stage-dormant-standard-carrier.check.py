"""Targeted source/staging tests; no real release, launcher, model or knowledge backend."""
import importlib.util
import os
from pathlib import Path
import stat
import tempfile
import unittest

path = Path(__file__).resolve().with_name("stage-dormant-standard-carrier.py")
spec = importlib.util.spec_from_file_location("_pair_test_dormant_carrier", path)
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)


class Staging(unittest.TestCase):
    def setUp(self):
        self.a = s.load_reference()
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.outer = Path(self.temp.name).resolve()
        self.base = self.outer / "web"
        self.product = self.base / "product"
        self.copy = self.outer / "stage"
        for dirname in ("packages/pair-llm-provider", "node_modules/@pair", "pair-overlays"):
            (self.product / dirname).mkdir(parents=True)
        for file in (*s.DEFAULT_PATCHES, "pnpm-lock.yaml"):
            (self.product / file).write_bytes(b"opaque original bytes\n")
        self.root_body = (b'{\n  "name": "@pair/agent-runtime",\n  "version": "0.3.0-alpha.1",\n  "dependencies": {\n'
                          b'    "@pair/llm-provider": "0.3.0-rc.6"\n  },\n  "exports": {}\n}\n')
        (self.product / "package.json").write_bytes(self.root_body)
        (self.product / "package.json").chmod(0o604)
        s.ROOT_PACKAGE = self.a.sha(self.root_body)  # small source-only install fixture
        (self.product / "node_modules/@pair/llm-provider").symlink_to("../../packages/pair-llm-provider")
        self.row = {"path": "packages/pair-llm-provider", "name": "@pair/llm-provider", "version": "0.3.0-rc.6"}
        (self.product / s.PACKAGE_INVENTORY).write_bytes(self.a.receipt_bytes([self.row]))
        (self.product / s.PACKAGE_INVENTORY).chmod(0o640)
        for file in self.a.PATCHES:
            (self.base / file).write_bytes(b"[]\n")
        self.a.CLOSURE["inventory"] = 1  # small fixture only
        self.before, self.modes = self.a.product_map(self.base)
        self.copy.mkdir()
        self.a.clone_product(self.product, self.copy)
        import shutil
        for f in self.a.PATCHES:
            shutil.copy2(self.base / f, self.copy / f)
        self.src = s.read_source(self.a)

    def test_exact_install_declaration_inventory_and_nine_paths(self):
        candidate = self.copy / "product"
        expected, modes, delta = s.add_package(self.a, candidate, self.src, self.before, self.modes)
        self.assertEqual(self.a.product_map(self.copy), (expected, modes))
        self.assertEqual(len(expected), len(self.before) + 9)
        self.assertEqual(len(delta), 11)
        updated = candidate / s.PACKAGE_INVENTORY
        self.assertEqual(self.a.json.loads(updated.read_bytes()), [self.row, s.PACKAGE_ROW])
        self.assertEqual(stat.S_IMODE(updated.lstat().st_mode), 0o640)
        self.assertEqual(os.readlink(candidate / s.LINK), s.LINK_TARGET)
        self.assertEqual((candidate / s.LINK).resolve(), candidate / s.PACKAGE)
        now = self.a.json.loads((candidate / "package.json").read_bytes())
        old = self.a.json.loads(self.root_body)
        self.assertEqual(now, {**old, "dependencies": {**old["dependencies"], "@pair/kb-standard": "0.1.0"}})
        self.assertEqual(stat.S_IMODE((candidate / "package.json").lstat().st_mode), 0o604)
        self.assertEqual((self.product / "package.json").read_bytes(), self.root_body)
        self.assertEqual((candidate / "pnpm-lock.yaml").read_bytes(), (self.product / "pnpm-lock.yaml").read_bytes())
        self.assertEqual(self.a.product_map(self.base), (self.before, self.modes))
        self.assertNotIn(s.PATCH, s.DEFAULT_PATCHES)

    def test_occupied_link_is_never_overwritten(self):
        candidate = self.copy / "product"
        occupied = candidate / s.LINK
        occupied.symlink_to("../../packages/pair-llm-provider")
        with self.assertRaisesRegex(RuntimeError, "was not absent"):
            s.add_package(self.a, candidate, self.src, self.before, self.modes)
        self.assertEqual(os.readlink(occupied), "../../packages/pair-llm-provider")
        self.assertFalse((candidate / s.PATCH).exists())
        self.assertFalse((candidate / s.PACKAGE).exists())

    def test_root_dependency_requires_exact_reviewed_bytes(self):
        with self.assertRaisesRegex(RuntimeError, "reviewed install root"):
            s.declare_install_dependency(self.a, self.root_body + b"\n")
        changed = s.declare_install_dependency(self.a, self.root_body)
        with self.assertRaisesRegex(RuntimeError, "reviewed install root"):
            s.declare_install_dependency(self.a, changed)

    def test_owner_payload_rejects_link_and_writable_file(self):
        root = self.outer / "owner"
        root.mkdir()
        one = root / "entry.js"
        one.write_bytes(b"new payload bytes")
        root.chmod(0o555)
        self.addCleanup(root.chmod, 0o700)
        with self.assertRaisesRegex(RuntimeError, "owner file mode"):
            s.owner_tree(self.a, root)
        one.chmod(0o444)
        self.assertEqual(s.owner_tree(self.a, root),
                         {"entry.js": ["file", 0o444, 17, self.a.sha(b"new payload bytes")]})
        root.chmod(0o700)
        (root / "alias").symlink_to("entry.js")
        root.chmod(0o555)
        with self.assertRaisesRegex(RuntimeError, "not a regular file"):
            s.owner_tree(self.a, root)


if __name__ == "__main__":
    unittest.main()
