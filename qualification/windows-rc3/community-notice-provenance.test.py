"""Actual fixed source plus disposable host inventories; no host installation."""
import copy
import importlib.util
import io
import tarfile
import zipfile
import subprocess
import sys
import os
import tempfile
import unittest
from collections import Counter
from pathlib import Path
import community_notice_provenance as p


class Provenance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = p.ExactSource(Path(__file__).resolve().parents[2])
        cls.catalog = p.source_catalog(cls.source)
        cls.by_workspace = {r["workspacePath"]: r for r in cls.catalog["rows"]}

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.stage = Path(self.temp.name).resolve()

    def inventory(self, packages, extras=()):
        files, rows, raw = {}, [], []
        def add(path, data):
            file = self.stage / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)
            files[path] = {"size": len(data), "sha256": p.sha(data)}

        for workspace, body in packages:
            path = "upstream/" + workspace
            add(path + "/package.json", body)
            add(path + "/lib/synthetic.js", b"synthetic generated member; no source proof")
            meta = p.audit.json_value(body)
            rows.append({"path": workspace, "name": meta["name"], "version": meta["version"], "license": meta.get("license")})
        for path, data in extras:
            add(path, data)
        for row in rows:
            path = "upstream/" + row["path"] + "/package.json"
            raw.append(p.audit.license_component(p.audit.json_value((self.stage / path).read_bytes()), path, files, files[path]["sha256"]))
        m = {"pair": p.BASE, "dsh": p.DSH_REV, "releaseQualified": False,
             "platformScope": "win32-x64-canonical-standard-profile-candidate", "packages": rows, "files": files}
        a = {"schema": "pair-community-candidate-notice-audit/v2", "sourceRevision": p.BASE,
             "releaseQualified": False, "redistributionAuthorized": False, "runtimePackages": raw}
        return m, a

    def bind(self, m, a):
        mb, ab = p.encoded(m), p.encoded(a)
        # This disposable fixture's exact verified inventory/audit input pins.
        result = p.bind_host(self.source, self.stage, mb, ab, p.sha(mb), p.sha(ab))
        self.assertEqual([r["rawAudit"] for r in result["rows"]], a["runtimePackages"])
        self.assertFalse(result["releaseQualified"])
        self.assertFalse(result["redistributionAuthorized"])
        self.assertTrue(all(r["termsReview"] == p.TERMS for r in result["rows"]))
        return result

    def original(self, workspace):
        return self.source.read(self.by_workspace[workspace]["sourceManifest"]["sourcePath"])

    def test_reviewed_current_revision_and_exact_binary_cli(self):
        revision = subprocess.check_output(["git", "-C", str(self.source.repo), "rev-parse", "HEAD"], text=True).strip()
        current = p.ExactSource(self.source.repo, revision)
        self.assertEqual(current.revision, revision)
        version, expected_sha, _, _ = p.provider_source_inputs(current)
        current_archive = os.environ.get("PAIR_NOTICE_CURRENT_PROVIDER_ARCHIVE")
        if current_archive:
            # The current revision has its own portable seed and source lock; the
            # historical fixture remains pinned independently to alpha.20 below.
            actual = p.provider_pilot(current, Path(current_archive))
            self.assertEqual((actual["sourceRevision"], actual["archiveVersion"], actual["archiveSha256"]),
                             (revision, version, expected_sha))
            self.assertEqual(actual["memberCount"], 18427)
            self.assertEqual(len(actual["changedVsPayloadLock"]), 9)
            self.assertFalse(actual["releaseQualified"])
            self.assertFalse(actual["redistributionAuthorized"])
            historical = os.environ.get("PAIR_NOTICE_PROVIDER_ARCHIVE")
            if historical and (version, expected_sha) != (p.PROVIDER_VERSION, p.PROVIDER_SHA):
                with self.assertRaises(ValueError):
                    p.provider_pilot(current, Path(historical))
        else:
            self.assertEqual((version, expected_sha), (p.PROVIDER_VERSION, p.PROVIDER_SHA),
                             "Current source requires its actual reviewed portable seed: PAIR_NOTICE_CURRENT_PROVIDER_ARCHIVE")
        raw = subprocess.check_output([sys.executable, "-B", str(Path(p.__file__)), str(self.source.repo),
                                       "--source-revision", revision])
        parsed = p.unique_json(raw)
        self.assertEqual(parsed["sourceRevision"], revision)
        self.assertEqual(parsed["dshTree"], p.DSH_TREE)
        self.assertEqual(raw, p.encoded(parsed))

    def test_exact_source_catalog(self):
        c = self.catalog
        self.assertEqual((c["dshTree"], c["dshRevision"]), (p.DSH_TREE, p.DSH_REV))
        self.assertEqual(len(c["rows"]), 481)
        count = Counter(r["ownerEvidence"] for r in c["rows"])
        self.assertEqual(count["exact-dsh-workspace-owner"] + count["exact-dsh-workspace-mixed-notice"], 449)
        self.assertEqual(count["exact-native-system-bsd-owner"], 6)
        self.assertEqual(sum(r["adaptedManifest"] is not None for r in c["rows"]), 4)
        self.assertEqual(self.by_workspace["apps/desktop"]["ownerEvidence"], "source-owner-unresolved")
        self.assertFalse(any(n["role"] == "repository-root-original" for n in self.by_workspace["apps/desktop"]["notices"]))
        native = self.by_workspace["native/system/packages/entry"]
        self.assertIn(p.BSD_SHA, {n["sha256"] for n in native["notices"]})
        self.assertNotIn(p.DSH_LICENSE_SHA, {n["sha256"] for n in native["notices"]})
        mixed = self.by_workspace["packages/fs/fs-patch"]
        self.assertEqual(mixed["ownerEvidence"], "exact-dsh-workspace-mixed-notice")
        self.assertIn(p.FS_SHA, {n["sha256"] for n in mixed["notices"]})
        self.assertFalse(c["releaseQualified"])

    def test_exact_source_root_links_without_clearing_raw_flag(self):
        path = "packages/api/gateway"
        original = self.original(path)
        m, raw = self.inventory([(path, original)], [("release-info/DSH-LICENSE.txt", self.source.read(p.DSH_LICENSE))])
        bound = self.bind(m, raw)["rows"][0]
        self.assertEqual(bound["sourceEvidence"], "exact-original-workspace-manifest")
        self.assertIn("no-package-local-notice-located", bound["rawAudit"]["unresolved"])
        self.assertEqual(bound["memberCount"], 2)
        self.assertEqual(bound["memberSourceEvidence"], "assembly-roster-bound-generated-origin-unverified")
        self.assertEqual(bound["notices"][-1]["matchedDeliveredLocations"], ["release-info/DSH-LICENSE.txt"])
        changed = copy.deepcopy(m)
        generated = "upstream/" + path + "/lib/synthetic.js"
        changed["files"][generated]["sha256"] = p.sha(b"changed generated bytes in a later inventory")
        # A changed inventory binds a different member-set and inventory
        # digest, never old member proof. Physical verification is separate.
        with self.assertRaisesRegex(ValueError, "HOST_VERIFIED_INPUT_DIGEST"):
            p.bind_host(self.source, self.stage, p.encoded(changed), p.encoded(raw),
                        p.digest(m), p.digest(raw))
        # A distinct inventory ("verified" only by this fixture) gets a
        # distinct member identity; final generated-source qualification is
        # still expressly absent.
        changed = self.bind(changed, raw)["rows"][0]
        self.assertNotEqual(bound["memberSetSha256"], changed["memberSetSha256"])

    def test_missing_or_wrong_notice_remains_unproven(self):
        path = "packages/api/gateway"
        m, raw = self.inventory([(path, self.original(path))], [("release-info/DSH-LICENSE.txt", b"not original")])
        row = self.bind(m, raw)["rows"][0]
        self.assertEqual(row["sourceEvidence"], "exact-original-workspace-manifest")
        self.assertEqual(row["notices"][-1]["noticeEvidence"], "source-notice-delivery-unproven")
        self.assertEqual(row["notices"][-1]["matchedDeliveredLocations"], [])
        # Physical bytes no longer match a previously verified inventory.
        (self.stage / "release-info/DSH-LICENSE.txt").write_bytes(b"late substitution")
        with self.assertRaises(ValueError):
            self.bind(m, raw)

    def test_exact_adapted_manifest_and_mixed_and_bsd(self):
        w = "packages/api/session-controller"
        adapted = self.source.read(self.by_workspace[w]["adaptedManifest"]["sourcePath"])
        fs = "packages/fs/fs-patch"
        native = "native/system/packages/entry"
        m, raw = self.inventory([(w, adapted), (fs, self.original(fs)), (native, self.original(native))],
                                [("release-info/DSH-LICENSE.txt", self.source.read(p.DSH_LICENSE)),
                                 ("upstream/" + fs + "/LICENSE", self.source.read(p.FS_LICENSE)),
                                 ("upstream/native/system/packages/entry/LICENSE", self.source.read(p.BSD_LICENSE))])
        a, mixed, bsd = self.bind(m, raw)["rows"]
        self.assertEqual(a["sourceEvidence"], "exact-adapted-workspace-manifest")
        self.assertEqual(mixed["sourceWorkspace"]["ownerEvidence"], "exact-dsh-workspace-mixed-notice")
        self.assertIn(p.FS_SHA, {n["sha256"] for n in mixed["notices"] if n["matchedDeliveredLocations"]})
        self.assertIn(p.BSD_SHA, {n["sha256"] for n in bsd["notices"] if n["matchedDeliveredLocations"]})
        self.assertNotIn(p.DSH_LICENSE_SHA, {n["sha256"] for n in bsd["notices"]})

    def test_refuse_name_only_wrong_path_and_manifest_changed(self):
        path = "packages/api/gateway"
        original = self.original(path)
        changed = p.audit.json_value(original)
        changed["description"] = "modified synthetic source manifest"
        m, raw = self.inventory([(path, p.encoded(changed)), ("node_modules/@deepseek-ai/dsh-api-gateway", original),
                                 ("apps/desktop", self.original("apps/desktop"))],
                                [("release-info/DSH-LICENSE.txt", self.source.read(p.DSH_LICENSE))])
        bound = self.bind(m, raw)["rows"]
        self.assertEqual([r["sourceEvidence"] for r in bound], ["source-manifest-mismatch", "no-exact-workspace-source", "source-owner-unresolved"])
        self.assertTrue(all(not r["notices"] for r in bound))

    def test_refuse_raw_flag_edits_wrong_source_duplicate_and_physical_manifest(self):
        path = "packages/api/gateway"
        m, raw = self.inventory([(path, self.original(path))])
        wrong = copy.deepcopy(raw)
        wrong["runtimePackages"][0]["unresolved"] = []
        with self.assertRaises(ValueError):
            self.bind(m, wrong)
        wrong = copy.deepcopy(m); wrong["dsh"] = "0" * 40
        with self.assertRaises(ValueError):
            self.bind(wrong, raw)
        wrong = copy.deepcopy(m); wrong["packages"].append(wrong["packages"][0])
        wrong_a = copy.deepcopy(raw); wrong_a["runtimePackages"].append(wrong_a["runtimePackages"][0])
        with self.assertRaises(ValueError):
            self.bind(wrong, wrong_a)
        (self.stage / "upstream" / path / "package.json").write_bytes(b"bad")
        with self.assertRaises(ValueError):
            self.bind(m, raw)

    def test_wrong_provider_never_parsed(self):
        fake = self.stage / "fake.tgz"
        fake.write_bytes(b"not the exact fixed archive")
        with self.assertRaises(ValueError):
            p.provider_pilot(self.source, fake)

    @unittest.skipUnless(os.environ.get("PAIR_NOTICE_PROVIDER_ARCHIVE"), "exact local portable archive not supplied")
    def test_actual_pinned_provider(self):
        result = p.provider_pilot(self.source, Path(os.environ["PAIR_NOTICE_PROVIDER_ARCHIVE"]))
        self.assertEqual(result["archiveSha256"], p.PROVIDER_SHA)
        self.assertEqual(result["memberCount"], 18425)
        self.assertEqual(len(result["changedVsPayloadLock"]), 7)
        self.assertEqual(len(result["rows"]), 138)
        self.assertEqual(len(result["rawAudit"]["auxiliaryModuleDescriptors"]), 57)
        self.assertEqual([r["rawAudit"] for r in result["rows"]], result["rawAudit"]["components"])
        flags = Counter(reason for r in result["rows"] for reason in r["rawAudit"]["unresolved"])
        self.assertEqual(flags, {"no-package-local-notice-located": 7, "license-expression-or-special-terms-review": 1})
        self.assertEqual(sum(r["registryLock"] is not None for r in result["rows"]), 137)
        roles = Counter(n["role"] for r in result["rows"] for n in r["noticeAssociations"])
        self.assertEqual(roles, {"historical-publisher-source-text": 6, "exact-current-readme-by-historical-pin": 1,
                                 "exact-pi-original-text-contained-in-provider-notice": 3})
        schema = next(r for r in result["rows"] if r["rawAudit"]["name"] == "@earendil-works/pi-schema")
        self.assertEqual(len(schema["rawAudit"]["noticeFiles"]), 1)
        self.assertIn("typebox-LICENSE", schema["rawAudit"]["noticeFiles"][0]["path"])
        self.assertTrue(schema["noticeAssociations"][0]["packageLocalOmissionPreserved"])
        self.assertFalse(result["historicalWholeProviderArchiveMatched"])
        self.assertFalse(result["originalRegistryTarballsReverified"])
        self.assertFalse(result["redistributionAuthorized"])
        self.assertTrue(all(r["termsReview"] == p.TERMS for r in result["rows"]))

    def sealed_fixture(self):
        """Real old portable Provider + synthetic host/other seed inventories.
        No actual Windows stage, runtime or full source build."""
        source = self.source
        archive = Path(os.environ["PAIR_NOTICE_PROVIDER_ARCHIVE"]).read_bytes()
        version, expected_sha, _, _ = p.provider_source_inputs(source)
        provider = p.provider_pilot_bytes(source, archive, version, expected_sha)
        old_files, _, _, total = p.provider_members(archive, source, version, expected_sha)
        stage = self.stage
        files = {}
        def add(path, body, files=files):
            disk = stage / path; disk.parent.mkdir(parents=True, exist_ok=True); disk.write_bytes(body)
            files[path] = {"size": len(body), "sha256": p.sha(body), "mode": 0o644}
        packages, hosts = [], []
        for workspace in ("packages/skill/skill-office", "packages/api/gateway"):
            body = self.original(workspace)
            metadata = p.audit.json_value(body)
            parent = "upstream/" + workspace
            add(parent + "/package.json", body)
            add(parent + "/lib/synthetic.js", b"synthetic generated member")
            packages.append({"name": metadata["name"], "version": metadata["version"], "license": metadata["license"], "path": workspace})
        add(p.FIXTURE, source.read("vendor/dsh/" + p.FIXTURE_OMISSION["path"]))
        for pkg in packages:
            path = "upstream/" + pkg["path"] + "/package.json"
            hosts.append(p.audit.license_component(p.audit.json_value((stage / path).read_bytes()), path, files, files[path]["sha256"]))
        names = ("@pair/llm-provider-canonical", "@pair/document-processing", "@pair/kb-lite", "@pair/meeting-notes",
                 "@pair/skill-center", "@pair/llm-provider-models-ui")
        seeds, audits = [], []
        for i, name in enumerate(names):
            stem = name[6:]; v = version if i in (0, 5) else "1.0.0"
            archive_path = f"pair-standard-seeds/pair-{stem}-{v}.tgz"
            roster_path = f"pair-standard-seeds/{stem}.members.json"
            if i == 0:
                body, members, logical = archive, old_files, total
                classified = provider["rawAudit"]
            else:
                member = p.encoded({"name": name, "version": v, "license": "MIT"})
                b = io.BytesIO()
                with tarfile.open(fileobj=b, mode="w:gz") as tf:
                    info = tarfile.TarInfo("package/package.json"); info.size = len(member)
                    tf.addfile(info, io.BytesIO(member))
                body = b.getvalue()
                members = {"package.json": {"size": len(member), "sha256": p.sha(member)}}
                logical = len(member)
                components, descriptors = p.audit.classify_manifests({"package.json": p.audit.json_value(member)}, members)
                classified = {"components": components, "auxiliaryModuleDescriptors": descriptors}
            add(archive_path, body)
            add(roster_path, p.encoded({"schema": 1, "name": name, "version": v, "archiveSha256": p.sha(body),
                                       "memberCount": len(members), "logicalBytes": logical, "files": members}))
            row = {"name": name, "version": v, "archive": archive_path, "sha256": p.sha(body), "bytes": len(body),
                   "platforms": ["win32-x64"], "memberRoster": roster_path, "memberRosterSha256": files[roster_path]["sha256"],
                   "memberCount": len(members)}
            seeds.append(row)
            audits.append({"name": name, "version": v, "archive": archive_path, "archiveSha256": p.sha(body),
                           "memberRosterSha256": row["memberRosterSha256"], "verifiedMembers": len(members),
                           "verifiedExpandedBytes": logical, **classified})
        b, u = seeds[0], seeds[-1]
        pair = {"version": version, "backend": b["name"], "backendSha256": b["sha256"], "ui": u["name"], "uiSha256": u["sha256"],
                "uiMemberRosterSha256": u["memberRosterSha256"], "uiMemberCount": u["memberCount"],
                "wireSha256": {"providerAccount": "2"*64, "azureSetup": "3"*64}}
        catalog = "pair-standard-seeds/catalog.json"
        add(catalog, p.encoded({"schema": 2, "packages": seeds, "modelsPair": pair}))
        cohort = {"schema": 2, "catalog": catalog, "catalogSha256": files[catalog]["sha256"], "packages": seeds, "modelsPair": pair}
        m = {"pair": source.revision, "dsh": p.DSH_REV, "provenance": {"dshTree": p.DSH_TREE}, "releaseQualified": False,
             "platformScope": "win32-x64-canonical-standard-profile-candidate", "packages": packages,
             "files": files, "links": {}, "omissions": [], "profileStandardBundles": cohort,
             "logicalBytes": sum(r["size"] for r in files.values())}
        original = p.encoded(m)
        (stage / "pair-runtime-prototype.json").write_bytes(original)
        # The synthetic test witnesses that the original exact fixture is
        # physically dropped before the proof binds final package projection.
        (stage / p.FIXTURE).unlink()
        all_rows = hosts + [c for a in audits for c in a["components"]]
        raw = {"schema": "pair-community-candidate-notice-audit/v2", "profileSchema": 2,
               "sourceRevision": source.revision, "releaseQualified": False, "redistributionAuthorized": False,
               "runtimePackages": hosts, "embeddedStandardArchives": audits,
               "unresolvedPackageCount": sum(bool(x["unresolved"]) for x in all_rows),
               "declaredComponentCount": len(all_rows), "auxiliaryModuleDescriptorCount": sum(len(a["auxiliaryModuleDescriptors"]) for a in audits)}
        raw_bytes = p.encoded(raw)
        final, _ = p.expected_projection(m)
        add(p.AUDIT_MEMBER, raw_bytes, final["files"])
        ledger = {}
        for path, src in p.DELIVERY_NOTICE_SOURCES.items():
            add(path, source.read(src), final["files"])
            ledger[path] = final["files"][path]
        with self.assertRaises(ValueError):
            p.seal_provenance(source, stage, "0"*64, p.sha(raw_bytes), ledger)
        proof = p.seal_provenance(source, stage, p.sha(original), p.sha(raw_bytes), ledger)
        proof_bytes = p.encoded(proof)
        add(p.PROOF_MEMBER, proof_bytes, final["files"])
        review = {"schema": "pair-community-canonical-notice-review/v2", "sourceRevision": source.revision,
                  "review": "HOLD", "sourceAndTermsReviewOutstanding": True, "releaseQualified": False,
                  "publicTransportAuthorized": False, "redistributionAuthorized": False,
                  "assemblyManifestSha256": p.sha(original), "provenanceSha256": p.sha(proof_bytes),
                  "unresolvedPackageCount": raw["unresolvedPackageCount"]}
        add(p.REVIEW_MEMBER, p.encoded(review), final["files"])
        final["logicalBytes"] = sum(r["size"] for r in final["files"].values())
        (stage / "pair-runtime-prototype.json").write_bytes(p.encoded(final))
        return final, proof, raw, review

    @unittest.skipUnless(os.environ.get("PAIR_NOTICE_PROVIDER_ARCHIVE"), "actual old portable archive needed")
    def test_same_sealed_projection_and_tamper_refusal(self):
        m, proof, raw, review = self.sealed_fixture()
        source = self.source
        check = p.check_stage(source, self.stage, p.digest(m), proof['verifiedAssemblyManifestSha256'])
        self.assertEqual(check["provenanceSha256"], p.digest(proof))
        self.assertEqual(check["packageProjectionSha256"], proof["finalPackageProjectionSha256"])
        self.assertFalse(check["releaseQualified"])
        self.assertTrue(check["sourceAndTermsReviewOutstanding"])
        self.assertEqual(len(proof["hostRows"]), 2)
        self.assertEqual(proof["remainingLayers"], "raw-audit-only-source-and-terms-unresolved")
        # The only source refs are from the exact known archive; version/hash
        # mismatch may never be accepted as an alternate current seed.
        archive = Path(os.environ["PAIR_NOTICE_PROVIDER_ARCHIVE"]).read_bytes()
        with self.assertRaisesRegex(ValueError, "PROVIDER_CURRENT_ARCHIVE_PIN"):
            p.provider_pilot_bytes(source, archive, "0.4.0-alpha.21", proof["provider"]["archiveSha256"])

        def verify_bad(mutation):
            changed, candidate, old_raw, review_ = copy.deepcopy((m, proof, raw, review))
            overrides = {}
            mutation(changed, candidate, old_raw, review_, overrides)
            # Re-pin synthetic proof/audit/review as if somebody regenerated
            # detached evidence. Structural verifier must rederive from the
            # current actual roster/source/bytes, not accept the new hashes.
            candidate["verifiedRawAuditSha256"] = p.digest(old_raw)
            review_["provenanceSha256"] = p.digest(candidate)
            for path, body in ((p.PROOF_MEMBER, p.encoded(candidate)), (p.AUDIT_MEMBER, p.encoded(old_raw)),
                               (p.REVIEW_MEMBER, p.encoded(review_))):
                changed["files"][path] = {"size": len(body), "sha256": p.sha(body), "mode": 0o644}
                overrides[path] = body
            changed["logicalBytes"] = sum(r["size"] for r in changed["files"].values())
            with self.assertRaises((ValueError, KeyError)):
                p.verify_sealed_provenance(source, changed, lambda name: overrides[name] if name in overrides else (self.stage / name).read_bytes(), proof['verifiedAssemblyManifestSha256'])

        def wrong_omission(m, q, a, r, o): m["omissions"][-1]["size"] = 225
        def wrong_omission_path(m, q, a, r, o): m["omissions"][-1]["path"] = "packages/fake"
        def wrong_omission_hash(m, q, a, r, o): m["omissions"][-1]["sha256"] = "0"*64
        def extra_omission(m, q, a, r, o): m["omissions"].append(p.FIXTURE_OMISSION)
        def stale_pre_omission_projection(m, q, a, r, o):
            q["finalPackageProjectionSha256"] = q["originalPackageProjectionSha256"]
        def removed_member(m, q, a, r, o): del m["files"]["upstream/packages/api/gateway/lib/synthetic.js"]
        def copied_fixture(m, q, a, r, o): m["files"]["upstream/unrelated.xlsx"] = {"size": 224, "sha256": p.FIXTURE_OMISSION["sha256"], "mode": 0o644}
        def changed_flags(m, q, a, r, o):
            a["runtimePackages"][0]["unresolved"] = ["license-expression-or-special-terms-review"]
            q["hostRows"][0]["rawAudit"] = a["runtimePackages"][0]
        def duplicate_row(m, q, a, r, o): q["hostRows"][0] = copy.deepcopy(q["hostRows"][1])
        def swapped_provider(m, q, a, r, o): q["provider"]["archiveVersion"] = "0.4.0-alpha.21"
        def copied_proof(m, q, a, r, o): q["sourceRevision"] = "0"*40
        def falsified_terms(m, q, a, r, o): q["sourceAndTermsReviewOutstanding"] = False
        def forged_original(m, q, a, r, o):
            q["verifiedAssemblyManifestSha256"] = r["assemblyManifestSha256"] = "0"*64
        def wrong_notice(m, q, a, r, o):
            path="release-info/DSH-LICENSE.txt";o[path]=b"wrong notice"
            m["files"][path]={"size":len(o[path]),"sha256":p.sha(o[path]),"mode":0o644}
        def duplicate_proof(m, q, a, r, o):
            m["files"]["release-info/proof-copy.json"] = copy.deepcopy(m["files"][p.PROOF_MEMBER])
        for mutate in (wrong_omission, wrong_omission_path, wrong_omission_hash, extra_omission, stale_pre_omission_projection,
                       removed_member, copied_fixture, changed_flags, duplicate_row, swapped_provider, copied_proof,
                       falsified_terms, forged_original, wrong_notice, duplicate_proof):
            with self.subTest(mutate=mutate.__name__):
                verify_bad(mutate)

    @unittest.skipUnless(os.environ.get("PAIR_NOTICE_PROVIDER_ARCHIVE"), "actual old portable archive needed")
    def test_actual_inner_zip_proof_synthetic_host_only(self):
        m, proof, raw, review = self.sealed_fixture()
        spec = importlib.util.spec_from_file_location("final_audit", Path(__file__).with_name("community-final-byte-audit.py"))
        final = importlib.util.module_from_spec(spec); spec.loader.exec_module(final)
        def zip_bytes(rows):
            b = io.BytesIO()
            with zipfile.ZipFile(b, "w", compression=zipfile.ZIP_DEFLATED) as z:
                for path, data in rows.items():
                    z.writestr(path, data)
            return b.getvalue()
        def pack(manifest, overrides=None):
            mb = p.encoded(manifest)
            data = {f: (overrides or {}).get(f, (self.stage / f).read_bytes()) for f in manifest["files"]}
            inner = zip_bytes({"pair-runtime-prototype.json": mb, **data})
            outer_members = {"payload.zip": inner, "node.exe": b"MZ synthetic"}
            desc = {"carrierSourceRevision": self.source.revision,
                    "release": {"manifestSha256": p.sha(mb), "archiveSha256": p.sha(inner)},
                    "files": {f: {"bytes": len(b), "sha256": p.sha(b)} for f, b in outer_members.items()}}
            outer = zip_bytes({**outer_members, "carrier.json": p.encoded(desc)})
            rc = {"sourceRevision": self.source.revision, "verifiedAssemblyManifestSha256": proof["verifiedAssemblyManifestSha256"],
                  "release": desc["release"], "files": desc["files"], "delivery": {"bytes": len(outer), "sha256": p.sha(outer)}}
            paths = [self.stage / n for n in ("outer.zip", "manifest.json", "receipt.json")]
            for path, bytes_ in zip(paths, (outer, mb, p.encoded(rc))):
                path.write_bytes(bytes_)
            return paths
        result = final.audits(*pack(m), self.source.revision)
        self.assertEqual(result["noticeProvenance"]["provenanceSha256"], p.digest(proof))
        self.assertTrue(result["sourceAndTermsReviewOutstanding"])
        self.assertFalse(result["releaseQualified"])
        # A new synthetic envelope hash is not a provenance approval. Change
        # the actual inner proof row, review digest, and exact enclosing
        # manifest/receipt hashes; the final-byte verifier must still refuse.
        stale_m, stale, stale_review = copy.deepcopy((m, proof, review))
        stale["hostRows"][0] = copy.deepcopy(stale["hostRows"][1])
        stale_review["provenanceSha256"] = p.digest(stale)
        overrides = {p.PROOF_MEMBER: p.encoded(stale), p.REVIEW_MEMBER: p.encoded(stale_review)}
        for name, data in overrides.items():
            stale_m["files"][name] = {"size": len(data), "sha256": p.sha(data), "mode": 0o644}
        stale_m["logicalBytes"] = sum(r["size"] for r in stale_m["files"].values())
        with self.assertRaisesRegex(final.Refused, "PROVENANCE_CURRENT_SOURCE_OR_MEMBER"):
            final.audits(*pack(stale_m, overrides), self.source.revision)


if __name__ == "__main__":
    unittest.main(verbosity=2)
