"""Focused read-only inventory regressions using disposable synthetic inputs."""
import copy
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("notice_audit", HERE / "community-binary-notice-audit.py")
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)


class NoticeAudit(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()

    def seed(self, nested=None, mutate=False, extra=False, forbidden_path=False):
        files = {
            "package.json": b'{"name":"@pair/example","version":"1.0.0","license":"MIT"}',
            "LICENSE": b"synthetic notice",
            "node_modules/child/package.json": nested or b'{"name":"child","version":"1.0.0"}',
            "node_modules/child/data.txt": b"source data",
        }
        if forbidden_path:
            files["bin/claude.exe"] = b"synthetic forbidden path, not executable"
        rfiles = {p: {"size": len(b), "sha256": a.sha(b)} for p, b in files.items()}
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as z:
            for p, b in files.items():
                if mutate and p.endswith("data.txt"):
                    b = b"source DATA"
                t = tarfile.TarInfo("package/" + p)
                t.size = len(b)
                z.addfile(t, io.BytesIO(b))
            if extra:
                b = b"unexpected"
                t = tarfile.TarInfo("package/unknown")
                t.size = len(b)
                z.addfile(t, io.BytesIO(b))
        raw = buf.getvalue()
        roster = json.dumps({
            "name": "@pair/example", "version": "1.0.0", "archiveSha256": a.sha(raw),
            "memberCount": len(rfiles), "files": rfiles,
            "logicalBytes": sum(v["size"] for v in rfiles.values())
        }).encode()
        (self.root / "plugin.tgz").write_bytes(raw)
        (self.root / "roster.json").write_bytes(roster)
        stage = {"plugin.tgz": {"size": len(raw), "sha256": a.sha(raw)},
                 "roster.json": {"size": len(roster), "sha256": a.sha(roster)}}
        return stage, {"name": "@pair/example", "archive": "plugin.tgz", "version": "1.0.0",
                       "sha256": a.sha(raw), "memberCount": len(rfiles),
                       "memberRoster": "roster.json", "memberRosterSha256": a.sha(roster)}

    def test_canonical_six_seed_descriptor_is_exact_not_count_only(self):
        names = ["@pair/llm-provider-canonical", "@pair/document-processing", "@pair/kb-lite", "@pair/meeting-notes", "@pair/skill-center", "@pair/llm-provider-models-ui"]
        rows, files = [], {"pair-standard-seeds/catalog.json": {"sha256": "a" * 64, "size": 11}}
        for i, name in enumerate(names):
            stem = name[6:]
            archive, roster = f"pair-standard-seeds/pair-{stem}-1.0.0.tgz", f"pair-standard-seeds/{stem}.members.json"
            row = dict(name=name, version="1.0.0", archive=archive, sha256=str(i) * 64, bytes=10, platforms=["win32-x64"], memberRoster=roster, memberRosterSha256="f"*64, memberCount=1)
            rows.append(row); files[archive] = {"sha256":row["sha256"], "size":10}; files[roster] = {"sha256":row["memberRosterSha256"], "size":20}
        b,u = rows[0],rows[-1]
        descriptor = dict(schema=2, catalog="pair-standard-seeds/catalog.json", catalogSha256="a"*64, packages=rows, modelsPair=dict(version=b["version"],backend=b["name"],backendSha256=b["sha256"],ui=u["name"],uiSha256=u["sha256"],uiMemberRosterSha256=u["memberRosterSha256"],uiMemberCount=1,wireSha256=dict(providerAccount="b"*64,azureSetup="c"*64)))
        manifest = dict(platformScope="win32-x64-canonical-standard-profile-candidate",profileStandardBundles=descriptor, files=files, releaseQualified=False)
        self.assertEqual(a.canonical_seed_rows(manifest),rows)
        for change in ('name','schema','sha256','modelsPair'):
            wrong=copy.deepcopy(manifest); d=wrong['profileStandardBundles']
            if change=='name':d['packages'][-1]['name']=d['packages'][0]['name']
            elif change=='schema':d['schema']=1
            elif change=='sha256':d['packages'][0]['sha256']='e'*64
            else:d['modelsPair']['uiSha256']='a'*64
            with self.assertRaisesRegex(ValueError,"SEED_"):a.canonical_seed_rows(wrong)

    def test_actual_members_and_unresolved_nested_package(self):
        stage, row = self.seed()
        result = a.audit_seed(self.root, stage, row)
        self.assertEqual(result["verifiedMembers"], 4)
        root, child = sorted(result["components"], key=lambda p: p["name"])
        self.assertEqual(root["unresolved"], [])
        self.assertEqual(child["unresolved"], ["missing-or-unclassified-license-declaration", "no-package-local-notice-located"])

    def test_actual_mismatch_or_extra_refuses_even_if_outer_digest_is_updated(self):
        for kwargs in [{"mutate": True}, {"extra": True}]:
            stage, row = self.seed(**kwargs)
            with self.assertRaises(ValueError):
                a.audit_seed(self.root, stage, row)

    def test_claude_and_codex_payload_names_refused(self):
        for name in ["@anthropic-ai/claude-agent-sdk-win32-x64", "@openai/codex", "@deepseek-ai/dsh-subagent-codex"]:
            stage, row = self.seed(nested=json.dumps({"name": name, "version": "1.0.0", "license": "MIT"}).encode())
            with self.assertRaisesRegex(ValueError, "DISALLOWED_PACKAGE"):
                a.audit_seed(self.root, stage, row)
        stage, row = self.seed(forbidden_path=True)
        with self.assertRaisesRegex(ValueError, "SEED_UNAPPROVED_MEMBER"):
            a.audit_seed(self.root, stage, row)

    def test_malformed_auxiliary_manifest_is_unresolved_not_granted(self):
        stage, row = self.seed(nested=b"not a package manifest")
        result = a.audit_seed(self.root, stage, row)
        self.assertTrue(any(c["name"] is None and "unclassified-package-identity" in c["unresolved"] for c in result["components"]))

    def test_module_metadata_kept_with_exact_parent_notice_identity(self):
        manifests = {
            "node_modules/p/package.json": {"name": "p", "version": "1.2.3", "license": "MIT"},
            "node_modules/p/dist/package.json": {"type": "module"},
            "node_modules/p/dist/other/package.json": {"name": "unknown", "scripts": {"test": "synthetic"}},
        }
        files = {p: {"sha256": "a"*64} for p in manifests}
        files["node_modules/p/PAIR-UPSTREAM-LICENSE.txt"] = {"sha256": "b"*64}
        components, descriptors = a.classify_manifests(manifests, files)
        self.assertEqual(len(components), 2)
        self.assertEqual(len(descriptors), 1)
        self.assertEqual(descriptors[0]["owner"]["noticeFiles"][0]["sha256"], "b"*64)
        self.assertTrue(any("unclassified-nested-package-manifest" in q["unresolved"] for q in components))

    def test_readme_notice_exception_is_exact_public_version_and_bytes_only(self):
        manifest = {"name": "data-uri-to-buffer", "version": "4.0.1", "license": "MIT"}
        p = "node_modules/data-uri-to-buffer/package.json"
        readme = "node_modules/data-uri-to-buffer/README.md"
        files = {p: {"sha256": "a"*64}, readme: {"sha256": "a7cc4332acfa1f9b6530e01aac77fefe74f2efa32579215fddaa473013f9a25c"}}
        self.assertEqual(a.license_component(manifest, p, files, files[p]["sha256"])["unresolved"], [])
        files[readme]["sha256"] = "b"*64
        self.assertIn("no-package-local-notice-located", a.license_component(manifest, p, files, files[p]["sha256"])["unresolved"])

    def test_complete_pinned_office_roster_required(self):
        roster = json.loads((HERE / "community-office-upstream-roster.json").read_bytes())
        m = {"packages": [], "files": {}, "links": {}}
        for i, p in enumerate(roster["packages"]):
            path = "synthetic" + str(i)
            m["packages"].append({"name": p["name"], "version": p["version"], "license": "MPL-2.0", "path": path})
            for k, v in p["files"].items():
                m["files"]["upstream/" + path + "/" + k] = {"size": v["bytes"], "sha256": v["sha256"]}
        self.assertTrue(a.check_office(m, roster)["completeUpstreamFileIdentityMatched"])
        for mutation in [
            lambda x: x["files"].pop(next(iter(x["files"]))),
            lambda x: x["files"][next(iter(x["files"]))].update(sha256="0"*64),
            lambda x: x["files"].update({"upstream/synthetic0/unreviewed.txt": {"size": 1, "sha256": "0"*64}}),
            lambda x: x["links"].update({"upstream/synthetic0/unreviewed": "elsewhere"}),
        ]:
            altered = copy.deepcopy(m)
            mutation(altered)
            with self.assertRaises(ValueError):
                a.check_office(altered, roster)


if __name__ == "__main__":
    unittest.main()
