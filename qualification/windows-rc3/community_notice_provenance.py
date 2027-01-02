"""R4 offline notice provenance pilot. No sealing, admission or terms approval.

The source catalog and actual portable Provider archive are separate evidence
from a real Windows host inventory. No archive extraction or dependency code
execution. Do not use these rows to clear any original audit flag.
"""
import argparse
import ast
import copy
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
import tarfile
from bisect import bisect_left
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("notice_audit", HERE / "community-binary-notice-audit.py")
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

BASE = "1aaaaaf3cbf364ddff7c54125b11b087a14e2b21"
DSH_REV = "a27af8b2726eccfcbdbffc1c79b5100248bb81bc"
DSH_TREE = "432f09ce4b1e2da2c51a6e1c567bf2046d992018"
DSH_LICENSE = "vendor/dsh/LICENSE"
DSH_LICENSE_SHA = "ebb4f09972aee8608be255debaf78451a68e95c290f55c240dec2ecfa16ea6be"
BSD_LICENSE = "vendor/dsh/native/system/LICENSE"
BSD_SHA = "fed2134d7f6af959ff9fbf2c0a35ea747db10e21d1b5d2d1ac58be88ce43ad90"
FS_LICENSE = "vendor/dsh/packages/fs/fs-patch/LICENSE"
FS_SHA = "02a4a4d8618e067a703c59495da27a60e7579f70639230a35f0a0cec6ae125f4"
REPOSITORY = "git+https://github.com/deepseek-ai/deepseek-harness.git"
OWNED = re.compile(r"^@deepseek-ai/dsh(?:-|$)")
NATIVE = {"native/system": "@deepseek-ai/node-addon-system-workspace",
          "native/system/packages/entry": "@deepseek-ai/node-addon-system",
          **{f"native/system/packages/{k}": f"@deepseek-ai/node-addon-system-{k}"
             for k in ("darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64")}}
CANONICAL_LOCK = "packages/host-integration/canonical-native-sources/source-lock.json"
PROVIDER = "packages/host-integration/provider/"
PACKER = "qualification/harness-v03/canonical-integrated-product/pack-models.py"
COHORT = "apps/pair-web/canonical-product-cohort.mjs"
PROVIDER_SHA = "526d5cec1b741972d8518bf6862d5b31d81705edf80ad36e5747be75d2fcc6f6"
PROVIDER_NAME = "@pair/llm-provider-canonical"
PROVIDER_VERSION = "0.4.0-alpha.20"
HISTORICAL = "qualification/windows-rc3/community-provider-notice-evidence.json"
CENSUS = "qualification/windows-rc3/community-notice-census.mjs"
PI_SOURCE = "plugins/llm-provider/cordis-bundle/licenses/PI-v1.12.0-MIT.txt"
PI_SHA = "4780a6e9d4b2213784027092b8f305d49059728495fab1ddb93f3c6fb8b283c7"
PI_RUNTIME_NOTICE_SOURCE = "packages/agent-factory/licenses/PI-AGENT-CORE-MIT.txt"
TERMS = "pending-independent-review"
HEX = re.compile(r"[0-9a-f]{64}\Z")
require, sha = audit.require, audit.sha


def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")) + "\n").encode()


def digest(value):
    return sha(encoded(value))


class ExactSource:
    """Read fixed Git blobs, not a mutable checkout or a fetched latest branch."""

    def __init__(self, repo, revision=BASE):
        self.repo = Path(repo).resolve(strict=True)
        require(re.fullmatch(r"[0-9a-f]{40}", revision)
                and self.git("rev-parse", revision + "^{commit}").decode().strip() == revision, "SOURCE_REVISION")
        self.revision = revision
        require(self.git("rev-parse", revision + ":vendor/dsh").decode().strip() == DSH_TREE, "DSH_TREE")
        self.tree = {}
        for entry in self.git("ls-tree", "-r", "-z", revision).split(b"\0"):
            if not entry:
                continue
            meta, path = entry.split(b"\t", 1)
            mode, typ, oid = meta.decode().split()
            if typ == "blob" and mode in ("100644", "100755"):
                self.tree[path.decode()] = oid
        self.cache = {}
        self.tree_sha = self.git("rev-parse", revision + "^{tree}").decode().strip()

    def git(self, *args, data=None):
        try:
            return subprocess.check_output(["git", "-C", str(self.repo), *args], input=data,
                                           stderr=subprocess.DEVNULL, timeout=60)
        except subprocess.SubprocessError as exc:
            raise ValueError("SOURCE_GIT_OBJECT_REFUSED") from exc

    def read_many(self, paths):
        paths = sorted(set(paths) - self.cache.keys())
        if not paths:
            return
        require(all(p in self.tree for p in paths) and len(paths) <= 10000, "SOURCE_BLOB_PATH")
        blobids = [self.tree[p] for p in paths]
        raw = self.git("cat-file", "--batch", data=("\n".join(blobids) + "\n").encode())
        require(len(raw) <= 64 * 1024 * 1024, "SOURCE_BLOB_BOUND")
        pos = 0
        for path, oid in zip(paths, blobids):
            end = raw.index(b"\n", pos)
            head = raw[pos:end].decode().split()
            require(len(head) == 3 and head[:2] == [oid, "blob"], "SOURCE_BLOB_ID")
            length = int(head[2])
            data = raw[end + 1:end + 1 + length]
            pos = end + length + 2
            require(len(data) == length and raw[pos - 1:pos] == b"\n", "SOURCE_BLOB_LENGTH")
            self.cache[path] = data
        require(pos == len(raw), "SOURCE_BLOB_CLOSURE")

    def read(self, path):
        self.read_many([path])
        return self.cache[path]

    def json(self, path):
        return audit.json_value(self.read(path))

    def ref(self, path):
        return {"sourcePath": path, "gitBlob": self.tree[path], "sha256": sha(self.read(path))}


def workspace_manifests(source):
    prefix = "vendor/dsh/"
    root = source.json(prefix + "package.json")
    patterns = root["workspaces"]
    require(isinstance(patterns, list) and all(isinstance(p, str) and re.fullmatch(r"[A-Za-z0-9_*/.-]+", p)
                                                and "**" not in p for p in patterns), "WORKSPACE_PATTERN")
    # '*' matches one path component; never match a package merely by name.
    rules = [re.compile(re.escape(p + "/package.json").replace(r"\*", "[^/]+") + r"\Z") for p in patterns]
    return sorted(p for p in source.tree if p == prefix + "package.json" or p.startswith(prefix)
                  and any(rule.fullmatch(p[len(prefix):]) for rule in rules))


def notice_refs(source, paths, workspace):
    root = "vendor/dsh/" + (workspace + "/" if workspace else "")
    # Reuse exact audit filename rules and exclude separately owned nested roots.
    nested = [p[:-len("package.json")] for p in paths if p != root + "package.json" and p.startswith(root)]
    candidates = {p: None for p in source.tree if p.startswith(root)
                  and not any(p.startswith(child) for child in nested)}
    return audit.notices_in(candidates, root)


def source_catalog(source):
    require(sha(source.read(DSH_LICENSE)) == DSH_LICENSE_SHA and sha(source.read(BSD_LICENSE)) == BSD_SHA
            and sha(source.read(FS_LICENSE)) == FS_SHA, "ORIGINAL_NOTICE_PIN")
    paths = workspace_manifests(source)
    source.read_many(paths)
    roots = {p: p[len("vendor/dsh/"):-len("/package.json")] if p != "vendor/dsh/package.json" else "" for p in paths}
    local = {p: notice_refs(source, paths, w) for p, w in roots.items()}
    source.read_many(n for notices in local.values() for n in notices)

    lock = source.json(CANONICAL_LOCK)
    require(lock["upstreamRevision"] == DSH_REV, "SOURCE_LOCK_REV")
    adapted = {}
    canonical_targets = {}
    for row in lock["files"]:
        target = audit.checked_name(row["target"])
        require(target not in canonical_targets, "SOURCE_LOCK_DUPLICATE")
        canonical_targets[target] = row
        if not target.endswith("/package.json"):
            continue
        original = "vendor/dsh/" + target
        require(original in roots and sha(source.read(original)) == row["before"]
                and sha(source.read(row["source"])) == row["after"], "ADAPTED_MANIFEST_PIN")
        a, b = source.json(original), source.json(row["source"])
        require(all(a.get(k) == b.get(k) for k in ("name", "version", "license", "repository")), "ADAPTED_OWNER_CHANGED")
        adapted[original] = source.ref(row["source"])
    # Fixed source/patch bytes identify the declared build inputs; not a claim
    # that generated lib members or a later stage applied every patch.
    patch_paths = sorted(p for p in source.tree if
                         (p.startswith("patches/dsh/") and p.endswith((".patch", ".lock.json"))) or
                         (p.startswith("packages/host-integration/") and p.endswith("/source-lock.json")
                          and not p.startswith(PROVIDER)))
    source.read_many(patch_paths)
    patch_refs = [source.ref(p) for p in patch_paths]
    require(CANONICAL_LOCK in patch_paths, "SOURCE_PATCH_BOUNDARY")
    rows = []
    for path, workspace in roots.items():
        m = source.json(path)
        name, version, declared = m.get("name"), m.get("version"), m.get("license")
        repo = m.get("repository")
        exact_repo = (isinstance(repo, dict) and repo.get("url") == REPOSITORY
                      and repo.get("directory") == workspace)
        original = source.ref(path)
        owner = "source-owner-unresolved"
        refs = [{"role": "package-local-original", **source.ref(p),
                 "deliveryCandidates": ["upstream/" + p.removeprefix("vendor/dsh/")]}
                for p in local[path]]
        if isinstance(name, str) and OWNED.match(name) and declared == "MIT" and exact_repo:
            owner = "exact-dsh-workspace-owner"
            refs.append({"role": "repository-root-original", **source.ref(DSH_LICENSE),
                         "deliveryCandidates": ["release-info/DSH-LICENSE.txt"]})
            if workspace == "packages/fs/fs-patch":
                require(name == "@deepseek-ai/dsh-fs-patch" and FS_LICENSE in local[path], "FS_MIXED_NOTICE")
                owner = "exact-dsh-workspace-mixed-notice"
        elif NATIVE.get(workspace) == name and declared == "BSD-3-Clause" and (exact_repo or workspace == "native/system"):
            owner = "exact-native-system-bsd-owner"
            # Exact separate source root, never DSH MIT. A package-local copy
            # may match those bytes; absent/mismatched copies stay unresolved.
            refs.append({"role": "native-system-root-original", **source.ref(BSD_LICENSE),
                         "deliveryCandidates": ["upstream/native/system/LICENSE",
                                                "upstream/" + workspace + "/LICENSE",
                                                "release-info/host-notices/dsh-native-system-BSD3.txt"]})
        rows.append({"workspacePath": workspace, "name": name, "version": version, "declaredLicense": declared,
                     "sourceManifest": original, "adaptedManifest": adapted.get(path), "ownerEvidence": owner,
                     "explicitRepositoryDirectory": exact_repo, "notices": refs,
                     "canonicalSourceLockTargets": sorted(p for p in canonical_targets
                                                          if workspace and p.startswith(workspace + "/")),
                     "termsReview": TERMS})
    return {"schema": "pair-community-exact-dsh-source-catalog/v1", "sourceRevision": source.revision,
            "sourceTree": source.tree_sha, "dshRevision": DSH_REV, "dshTree": DSH_TREE,
            "declaredPatchSources": patch_refs, "declaredPatchSetSha256": digest(patch_refs),
            "scope": "fixed source objects only; no delivered host member or terms qualification",
            "rows": rows, "termsReview": TERMS, "releaseQualified": False, "redistributionAuthorized": False}


def prefix_rows(files, ordered_paths, prefix):
    # Avoid scanning 70k unrelated inventory paths once per installed package.
    # The old exact notice classifier receives the same complete prefix slice.
    result = {}
    for i in range(bisect_left(ordered_paths, prefix), len(ordered_paths)):
        path = ordered_paths[i]
        if not path.startswith(prefix):
            break
        result[path] = files[path]
    return result


def member_roster(files, prefix, roots):
    own = audit.own_members(files, prefix)
    nested = [p[len(prefix):] for p in roots if p != prefix and p.startswith(prefix)]
    result = {}
    for p, row in own.items():
        if any(p.startswith(child) for child in nested):
            continue
        audit.checked_name(p)
        require(type(row["size"]) is int and row["size"] >= 0 and HEX.fullmatch(row["sha256"]), "MEMBER_ROW")
        result[p] = {"size": row["size"], "sha256": row["sha256"]}
    return {"memberCount": len(result), "memberSetSha256": digest(result)}


def host_scope(source, m, raw):
    require(m["pair"] == raw["sourceRevision"] == source.revision and m["dsh"] == DSH_REV
            and m["releaseQualified"] is raw["releaseQualified"] is raw["redistributionAuthorized"] is False
            and raw["schema"] == "pair-community-candidate-notice-audit/v2"
            and m["platformScope"] == "win32-x64-canonical-standard-profile-candidate", "HOST_SCOPE")


def host_rows(source, catalog, m, raw, reader):
    host_scope(source, m, raw)
    files = m["files"]
    source_rows = {"upstream/" + r["workspacePath"] + "/package.json": r for r in catalog["rows"] if r["workspacePath"]}
    package_rows = m["packages"]
    require(len(package_rows) <= 50000 and len(package_rows) == len(raw["runtimePackages"]), "HOST_ROW_COUNT")
    by_manifest = {"upstream/" + audit.checked_name(p["path"]) + "/package.json": p for p in package_rows}
    roots = [p[:-len("package.json")] for p in by_manifest]
    require(len(by_manifest) == len(package_rows) == len({p.casefold() for p in by_manifest}), "HOST_DUPLICATE_PACKAGE")
    rows, seen = [], set()
    ordered_paths = sorted(files)
    for r in raw["runtimePackages"]:
        path = audit.checked_name(r["manifest"])
        require(path in by_manifest and path not in seen, "HOST_AUDIT_PATH")
        seen.add(path)
        # Recompute the original raw row from the actual manifest and inventory.
        body = reader(path)
        require(len(body) == files[path]["size"] and sha(body) == files[path]["sha256"], "HOST_MANIFEST_MEMBER")
        metadata = audit.json_value(body)
        prefix = path[:-len("package.json")]
        scoped = prefix_rows(files, ordered_paths, prefix)
        pkg = by_manifest[path]
        require((metadata["name"], metadata["version"]) == (pkg["name"], pkg["version"])
                and audit.license_component(metadata, path, scoped, sha(body)) == r, "HOST_RAW_AUDIT_CHANGED")
        candidate = source_rows.get(path)
        identity = "no-exact-workspace-source"
        bound = []
        if candidate and candidate["ownerEvidence"] != "source-owner-unresolved":
            observed = (metadata.get("name"), metadata.get("version"), metadata.get("license"))
            expected = tuple(candidate[k] for k in ("name", "version", "declaredLicense"))
            reference = candidate["sourceManifest"] if sha(body) == candidate["sourceManifest"]["sha256"] else candidate["adaptedManifest"]
            if observed == expected and reference and sha(body) == reference["sha256"]:
                identity = "exact-original-workspace-manifest" if reference == candidate["sourceManifest"] else "exact-adapted-workspace-manifest"
                for notice in candidate["notices"]:
                    matched = []
                    for destination in set(notice["deliveryCandidates"]):
                        if destination in files:
                            actual = reader(destination)
                            require(len(actual) == files[destination]["size"] and
                                    sha(actual) == files[destination]["sha256"], "HOST_NOTICE_MEMBER")
                            if sha(actual) == notice["sha256"]:
                                matched.append(destination)
                    bound.append({**notice, "matchedDeliveredLocations": sorted(matched),
                                  "noticeEvidence": "exact-delivered-source-notice" if matched else "source-notice-delivery-unproven"})
            else:
                identity = "source-manifest-mismatch"
        elif candidate:
            identity = "source-owner-unresolved"
        rows.append({"rawAudit": r, "sourceEvidence": identity, "sourceWorkspace": candidate if identity.startswith("exact-") else None,
                     "notices": bound, **member_roster(scoped, prefix, roots),
                     "memberSourceEvidence": "assembly-roster-bound-generated-origin-unverified", "termsReview": TERMS})
    require(seen == set(by_manifest), "HOST_AUDIT_CLOSURE")
    return rows


def bind_host(source, stage, inventory_bytes, raw_audit_bytes, verified_inventory_sha, verified_audit_sha):
    """Offline pilot: exact current verified inventory/audit pins, no full generated-file reread."""
    require(HEX.fullmatch(verified_inventory_sha) and HEX.fullmatch(verified_audit_sha)
            and sha(inventory_bytes) == verified_inventory_sha and sha(raw_audit_bytes) == verified_audit_sha,
            "HOST_VERIFIED_INPUT_DIGEST")
    catalog = source_catalog(source)
    m, raw = audit.json_value(inventory_bytes, audit.MAX_MANIFEST), audit.json_value(raw_audit_bytes, audit.MAX_MANIFEST)
    stage = Path(stage).resolve(strict=True)
    rows = host_rows(source, catalog, m, raw, lambda path: audit.read_row(stage, m["files"], path))
    return {"schema": "pair-community-host-source-provenance-pilot/v1", "sourceRevision": source.revision, "dshTree": DSH_TREE,
            "assemblyInventorySha256": sha(inventory_bytes), "rawAuditSha256": sha(raw_audit_bytes),
            "declaredPatchSetSha256": catalog["declaredPatchSetSha256"], "rows": rows, "termsReview": TERMS,
            "releaseQualified": False, "redistributionAuthorized": False,
            "scope": "host manifest/notice bytes and physical assembly member roster binding; not full member source or final ZIP verification"}


def provider_source_inputs(source):
    assignments = [n for n in ast.parse(source.read(PACKER)).body if isinstance(n, ast.Assign)]
    def literal(name):
        matches = [n for n in assignments if any(isinstance(t, ast.Name) and t.id == name for t in n.targets)]
        require(len(matches) == 1, "PROVIDER_PACKER_CONSTANT")
        return ast.literal_eval(matches[0].value)
    version, previous, pins = literal("VERSION"), literal("PREVIOUS"), literal("PINS")
    matches = re.findall(r"'@pair/llm-provider-canonical'\s*:\s*'([0-9a-f]{64})'", source.read(COHORT).decode())
    require(len(matches) == 1 and re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+-[A-Za-z0-9.-]+", version),
            "PROVIDER_COHORT_PIN")
    return version, matches[0], previous, pins


def provider_members(raw, source, version, archive_sha):
    current_version, current_sha, previous, pins = provider_source_inputs(source)
    require((version, archive_sha) == (current_version, current_sha) and len(raw) <= audit.MAX_ARCHIVE
            and sha(raw) == archive_sha, "PROVIDER_CURRENT_ARCHIVE_PIN")
    payload = source.json(PROVIDER + "canonical-payload.lock.json")
    require(payload["version"] == previous == "0.4.0-community.2", "PAYLOAD_VERSION")
    lock = {p: {"mode": mode, "size": size, "sha256": h} for p, mode, size, h in payload["members"]}
    require(len(lock) == payload["memberCount"] == 18424, "PAYLOAD_ROSTER")
    # Exact reviewed packer constants above; no execution of package code.
    expected_derivations = {"sdk-text-preview-route.mjs", "sdk-local-product-route.mjs", "sdk-host-inference.mjs"} if version in {"0.4.0-alpha.22", "0.4.0-alpha.23"} else {"sdk-text-preview-route.mjs"}
    require(len(pins) == 5 + len(expected_derivations) and set(pins) - set(lock) == expected_derivations, "PROVIDER_DERIVATION")
    import io
    files, manifests, changed, found_casefold = {}, {}, [], set()
    total = 0
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as t:
        for member in t:
            require(member.isfile() and not member.sparse and set(member.pax_headers) <= {"path"}
                    and member.name.startswith("package/") and 0 <= member.size <= audit.MAX_MEMBER
                    and len(files) < audit.MAX_COUNT, "PROVIDER_MEMBER_TYPE")
            path = audit.checked_name(member.name[len("package/"):])
            require(path.casefold() not in found_casefold and not audit.FORBIDDEN_PATH.search(path), "PROVIDER_MEMBER_PATH")
            found_casefold.add(path.casefold())
            total += member.size
            require(total <= audit.MAX_EXPANDED, "PROVIDER_EXPANDED")
            data = t.extractfile(member).read()
            require(len(data) == member.size, "PROVIDER_MEMBER_READ")
            digest_ = sha(data)
            row = {"size": len(data), "sha256": digest_}
            files[path] = row
            if path in lock:
                require(member.mode == lock[path]["mode"], "PROVIDER_PAYLOAD_MODE")
            if path in pins:
                require(digest_ == pins[path], "PROVIDER_PATCH_OUTPUT")
            elif path != "package.json":
                require(path in lock and row == {k: lock[path][k] for k in ("size", "sha256")}, "PROVIDER_PAYLOAD_MEMBER")
            if path not in lock or row != {k: lock[path][k] for k in ("size", "sha256")}:
                changed.append(path)
            if path == "package.json" or path.endswith("/package.json"):
                require(len(data) <= audit.MAX_JSON, "PROVIDER_JSON_BOUND")
                try:
                    manifests[path] = audit.json_value(data)
                except (ValueError, TypeError):
                    require(path != "package.json", "PROVIDER_ROOT_JSON")
                    manifests[path] = {}
    require(set(files) == set(lock) | set(pins) and set(changed) == set(pins) | {"package.json"}, "PROVIDER_PAYLOAD_CLOSURE")
    require(manifests["package.json"]["name"] == PROVIDER_NAME and manifests["package.json"]["version"] == version
            and manifests["package.json"]["license"] == "MIT", "PROVIDER_ROOT_IDENTITY")
    return files, manifests, sorted(changed), total


def provider_pilot(source, archive_path):
    # Standalone reproducibility on the exact source-selected local portable archive.
    version, archive_sha, _, _ = provider_source_inputs(source)
    archive_path = Path(archive_path).absolute()
    raw = audit.read_verified(archive_path.parent, archive_path.name, archive_path.stat().st_size,
                              archive_sha, audit.MAX_ARCHIVE)
    return provider_pilot_bytes(source, raw, version, archive_sha)


def provider_pilot_bytes(source, raw, version, archive_sha):
    files, manifests, changed, total = provider_members(raw, source, version, archive_sha)
    components, descriptors = audit.classify_manifests(manifests, files)
    roots = [r["manifest"][:-len("package.json")] for r in components if audit.package_root(r["manifest"])]
    locks = {}
    for family, framework in (("pi", "@earendil-works/pi-ai"), ("azure", "@azure/identity")):
        lock_path = PROVIDER + family + "/package-lock.json"
        locked = source.json(lock_path)["packages"]
        for pkg, record in locked.items():
            if not pkg:
                continue
            anchor = "node_modules/" + framework
            path = (pkg if pkg == anchor else anchor + "/" + pkg) + "/package.json"
            require(path not in locks and path in manifests, "PROVIDER_LOCK_PATH")
            observed = manifests[path]
            require((observed.get("name"), observed.get("version"), observed.get("license")) ==
                    (pkg.rsplit("/node_modules/", 1)[-1].removeprefix("node_modules/"), record["version"], record["license"])
                    and re.fullmatch(r"sha512-[A-Za-z0-9+/=]+", record["integrity"]), "PROVIDER_LOCK_IDENTITY")
            locks[path] = {"lock": source.ref(lock_path), "lockPath": pkg, "registryIntegrity": record["integrity"],
                           "family": family}
    require(len(locks) == 137 and set(locks) | {"package.json"} == {r["manifest"] for r in components}, "PROVIDER_LOCK_CLOSURE")
    historical = source.json(HISTORICAL)
    require(historical["redistributionAuthorized"] is False and historical["canonicalProviderArchiveSha256"] != archive_sha,
            "HISTORICAL_ARCHIVE_SCOPE")
    # Existing fixed six current manifest associations; no same-name shortcut.
    pins = {(n, v): h for n, v, h in re.findall(r"\['([^']+)','([^']+)','([0-9a-f]{64})'\]", source.read(CENSUS).decode())}
    require(len(pins) == 6, "HISTORICAL_MANIFEST_PINS")
    old = {(p["name"], p["version"]): p for p in historical["packages"]}
    omitted_stage = source.json(PROVIDER + "canonical-payload.lock.json")["omittedStageMembers"]
    pi_notice = source.read(PI_SOURCE)
    require(sha(pi_notice) == PI_SHA and source.read(PI_RUNTIME_NOTICE_SOURCE) == pi_notice, "PI_NOTICE_PIN")
    import io
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as t:
        report = t.extractfile("package/THIRD-PARTY-NOTICES.txt").read()
    require(pi_notice in report and sha(report) == sha(source.read(PROVIDER + "canonical-notices.txt")), "PROVIDER_PI_NOTICE_BYTES")
    rows = []
    ordered_paths = sorted(files)
    for r in components:
        path = r["manifest"]
        lock = locks.get(path)
        key = (r["name"], r["version"])
        refs = []
        if key in pins:
            h = old[key]
            require(lock and r["manifestSha256"] == pins[key] and lock["registryIntegrity"] == h["integrity"]
                    and h["canonicalProviderMemberByteIdentityMatched"] is True and r["declaredLicense"] == h["declaredLicense"],
                    "HISTORICAL_ASSOCIATION_MISMATCH")
            notice_name = h["supplementalLicenseFile"].removeprefix("release-info/provider-notices/")
            source_path = "qualification/windows-rc3/community-" + notice_name
            require(sha(source.read(source_path)) == h["supplementalLicenseSha256"], "HISTORICAL_NOTICE_BYTES")
            if h.get("sourceReadmeSha256"):
                require(files[path[:-len("package.json")] + "README.md"]["sha256"] == h["sourceReadmeSha256"], "HISTORICAL_README_BYTES")
            refs.append({"role": "historical-publisher-source-text", **source.ref(source_path),
                         "priorProviderArchiveSha256": historical["canonicalProviderArchiveSha256"],
                         "priorArchiveRequalification": False, "currentManifestAndRegistryLockMatched": True,
                         "runtimeDeliveryLocationProposed": h["supplementalLicenseFile"],
                         "currentRuntimeDeliveryVerified": False})
        if key == ("data-uri-to-buffer", "4.0.1"):
            h = old[key]
            readme = path[:-len("package.json")] + "README.md"
            require(lock and lock["registryIntegrity"] == h["integrity"] and
                    files[readme]["sha256"] == h["originalReadmeLicenseSha256"]
                    and any(n["path"] == readme for n in r["noticeFiles"]), "HISTORICAL_README_ASSOCIATION")
            refs.append({"role": "exact-current-readme-by-historical-pin", "providerMember": readme,
                         "sha256": files[readme]["sha256"], "historicalSource": h["originalReadmeLicenseSource"],
                         "priorArchiveRequalification": False})
        if lock and key[0] in historical["pi"]["packages"] and key[1] == historical["pi"]["version"]:
            omitted_notice = path[:-len("package.json")] + "PAIR-UPSTREAM-LICENSE.txt"
            require(historical["pi"]["actualPreservedNoticeSha256"] == PI_SHA
                    and omitted_notice in omitted_stage and omitted_notice not in files, "PI_OMISSION_AND_REFERENCE")
            refs.append({"role": "exact-pi-original-text-contained-in-provider-notice", **source.ref(PI_SOURCE),
                         "providerNoticeMember": "THIRD-PARTY-NOTICES.txt", "providerNoticeMemberSha256": files["THIRD-PARTY-NOTICES.txt"]["sha256"],
                         "lockedOmittedPackageLocalNotice": omitted_notice, "packageLocalOmissionPreserved": True,
                         "runtimeNoticeSource": source.ref(PI_RUNTIME_NOTICE_SOURCE),
                         "runtimeDeliveryLocationProposed": "release-info/PI-LICENSE.txt",
                         "currentRuntimeDeliveryVerified": False})
        rows.append({"rawAudit": r, "sourceEvidence": "exact-delivered-member-set-to-locked-registry-identity" if lock else "exact-provider-root-and-derived-payload",
                     "registryLock": lock, **member_roster(prefix_rows(files, ordered_paths, path[:-len("package.json")]), path[:-len("package.json")], roots),
                     "noticeAssociations": refs, "termsReview": TERMS})
    return {"schema": "pair-community-provider-provenance-pilot/v1", "sourceRevision": source.revision, "archiveName": PROVIDER_NAME,
            "archiveVersion": version, "archiveSha256": archive_sha, "archiveBytes": len(raw),
            "memberCount": len(files), "logicalBytes": total, "memberInventorySha256": digest(files),
            "payloadLock": source.ref(PROVIDER + "canonical-payload.lock.json"), "changedVsPayloadLock": changed,
            "derivationSource": source.ref(PACKER), "cohortSource": source.ref(COHORT),
            "historicalEvidence": source.ref(HISTORICAL), "historicalManifestPinsSource": source.ref(CENSUS),
            "originalRegistryTarballsReverified": False, "historicalWholeProviderArchiveMatched": False,
            "rawAudit": {"components": components, "auxiliaryModuleDescriptors": descriptors},
            "rows": rows, "termsReview": TERMS, "releaseQualified": False, "redistributionAuthorized": False,
            "scope": "actual exact portable seed bytes against member selection, derived source pins, registry lock metadata and original notice evidence; no Windows delivery or terms approval"}


# The existing G seal has precisely one reviewed product-member omission;
# every other addition is supplementary file evidence outside this package/seed
# projection. This contract never changes the original assembler or raw audit.
PROOF_MEMBER = "release-info/community-notice-provenance.json"
AUDIT_MEMBER = "release-info/community-binary-notice-audit.json"
REVIEW_MEMBER = "release-info/canonical-notice-review.json"
FIXTURE = "upstream/packages/skill/skill-office/tests/fixtures/encrypted.xlsx"
FIXTURE_OMISSION = {"path": FIXTURE.removeprefix("upstream/"),
                    "reason": "Pinned upstream Office test-only fixture outside published package files",
                    "size": 224, "sha256": "c77b1106480e52879f95d446df8f2e901a70ce46cd925e098632383d29b83027",
                    "packageManifestSha256": "cca16f3eb8797a5923b182ebdc6e701f9dae83316582444b0e176eee20e0fb57"}
DELIVERY_NOTICE_SOURCES = {
    "release-info/DSH-LICENSE.txt": DSH_LICENSE,
    "release-info/PI-LICENSE.txt": PI_RUNTIME_NOTICE_SOURCE,
    "release-info/host-notices/dsh-native-system-BSD3.txt": BSD_LICENSE,
    **{"release-info/provider-notices/" + name: "qualification/windows-rc3/community-" + name
       for name in ("aws-sdk-Apache-2.0.txt", "proxy-agent-negotiate-MIT.txt", "fast-sha256-Unlicense.txt",
                    "standardwebhooks-MIT.txt")},
}


def unique_json(raw, limit=audit.MAX_MANIFEST):
    require(len(raw) <= limit, "PROVENANCE_JSON_BOUND")
    def pairs(entries):
        obj = {}
        for key, value in entries:
            require(key not in obj, "PROVENANCE_DUPLICATE_JSON_KEY")
            obj[key] = value
        return obj
    result = json.loads(raw, object_pairs_hook=pairs)
    require(isinstance(result, dict), "PROVENANCE_JSON_TYPE")
    return result


def package_projection(m):
    """Non-circular subset: package/seed files and links only; no proof or
    later release-info/W0/Node evidence additions. Existing whole-inventory
    verification still owns the rest of the actual bytes."""
    files = {p: row for p, row in m["files"].items()
             if p.startswith(("upstream/", "pair-standard-seeds/"))}
    return {"pair": m["pair"], "dsh": m["dsh"], "packages": m["packages"], "files": files,
            "links": m["links"], "omissions": m["omissions"], "profileStandardBundles": m["profileStandardBundles"]}


def fixture_state(m, omitted):
    """Do not permit a second/alias/same-byte omission or a changed Office owner."""
    require(m["logicalBytes"] == sum(r["size"] for r in m["files"].values()), "PROJECTION_LOGICAL_BYTES")
    owner = [r for r in m["packages"] if r["name"] == "@deepseek-ai/dsh-skill-office"]
    require(len(owner) == 1 and owner[0]["path"] == "packages/skill/skill-office" and owner[0]["version"] == "0.4.0-rc.1",
            "PROJECTION_OFFICE_OWNER")
    mp = "upstream/" + owner[0]["path"] + "/package.json"
    require(m["files"][mp]["sha256"] == FIXTURE_OMISSION["packageManifestSha256"], "PROJECTION_OFFICE_MANIFEST")
    require(not any(p.casefold() in (FIXTURE.casefold(), mp.casefold()) or target.casefold() == FIXTURE.casefold()
                    for p, target in m["links"].items()), "PROJECTION_OFFICE_ALIAS")
    matching = [x for x in m["omissions"] if isinstance(x.get("path"), str)
                and x["path"].casefold() == FIXTURE_OMISSION["path"].casefold()]
    paths = [p for p in m["files"] if p.casefold() == FIXTURE.casefold()]
    hashes = [p for p, r in m["files"].items() if r["sha256"] == FIXTURE_OMISSION["sha256"]]
    if omitted:
        require(not paths and not hashes and matching == [FIXTURE_OMISSION]
                and m["omissions"][-1] == FIXTURE_OMISSION, "PROJECTION_OMISSION")
    else:
        require(paths == hashes == [FIXTURE] and not matching, "PROJECTION_ORIGINAL_FIXTURE")
        row = m["files"][FIXTURE]
        require(row["size"] == FIXTURE_OMISSION["size"] and row["sha256"] == FIXTURE_OMISSION["sha256"]
                and type(row.get("mode")) is int, "PROJECTION_ORIGINAL_ROW")
        return row


def expected_projection(m):
    """Given the verified original native manifest, derive just the existing
    deterministic omission. No current archive/terms authority is created."""
    fixture_row = fixture_state(m, False)
    final = {**m, "files": dict(m["files"]), "omissions": m["omissions"] + [FIXTURE_OMISSION],
             "logicalBytes": m["logicalBytes"] - fixture_row["size"]}
    del final["files"][FIXTURE]
    fixture_state(final, True)
    return final, fixture_row


def checked_member(m, reader, path, limit=audit.MAX_JSON):
    row = m["files"][audit.checked_name(path)]
    require(type(row["size"]) is int and 0 <= row["size"] <= limit and HEX.fullmatch(row["sha256"]),
            "PROVENANCE_MEMBER_BOUND")
    data = reader(path)
    require(len(data) == row["size"] and sha(data) == row["sha256"], "PROVENANCE_ACTUAL_MEMBER")
    return data


def verify_notice_ledger(source, manifest, reader):
    ledger = {}
    for member, path in DELIVERY_NOTICE_SOURCES.items():
        raw = checked_member(manifest, reader, member)
        require(raw == source.read(path), "PROVENANCE_DELIVERED_NOTICE")
        ledger[member] = {"source": source.ref(path), "size": len(raw), "sha256": sha(raw)}
    return ledger


def current_provider(source, m, raw, reader, ledger):
    seed_rows = audit.canonical_seed_rows(m)
    raw_seeds = raw["embeddedStandardArchives"]
    require(raw.get("profileSchema") == 2 and len(raw_seeds) == len(seed_rows)
            and all(all(a.get(k) == b[v] for k, v in (("name", "name"), ("version", "version"),
                ("archive", "archive"), ("archiveSha256", "sha256"), ("memberRosterSha256", "memberRosterSha256"),
                ("verifiedMembers", "memberCount"))) for a, b in zip(raw_seeds, seed_rows)), "PROVENANCE_SEED_RAW_SCOPE")
    all_rows = raw["runtimePackages"] + [c for seed in raw_seeds for c in seed["components"]]
    require(raw["declaredComponentCount"] == len(all_rows)
            and raw["auxiliaryModuleDescriptorCount"] == sum(len(seed["auxiliaryModuleDescriptors"]) for seed in raw_seeds)
            and raw["unresolvedPackageCount"] == sum(bool(r["unresolved"]) for r in all_rows), "PROVENANCE_RAW_COUNTS")
    seed = seed_rows[0]
    pinned = checked_member(m, reader, seed["archive"], audit.MAX_ARCHIVE)
    proof = provider_pilot_bytes(source, pinned, seed["version"], seed["sha256"])
    roster = unique_json(checked_member(m, reader, seed["memberRoster"], audit.MAX_MANIFEST))
    require(roster["schema"] == 1 and roster["archiveSha256"] == seed["sha256"]
            and roster["name"] == seed["name"] and roster["version"] == seed["version"]
            and roster["memberCount"] == seed["memberCount"] == proof["memberCount"]
            and roster["logicalBytes"] == proof["logicalBytes"]
            and digest(roster["files"]) == proof["memberInventorySha256"], "PROVENANCE_PROVIDER_ROSTER")
    old_raw = raw["embeddedStandardArchives"][0]
    require(old_raw["archiveSha256"] == seed["sha256"] and old_raw["memberRosterSha256"] == seed["memberRosterSha256"]
            and old_raw["components"] == proof["rawAudit"]["components"]
            and old_raw["auxiliaryModuleDescriptors"] == proof["rawAudit"]["auxiliaryModuleDescriptors"], "PROVENANCE_PROVIDER_RAW_AUDIT")
    for row in proof["rows"]:
        for notice in row["noticeAssociations"]:
            location = notice.get("runtimeDeliveryLocationProposed")
            if location:
                require(ledger[location]["sha256"] == notice["sha256"], "PROVENANCE_PROVIDER_NOTICE_LINK")
                notice["currentRuntimeDeliveryVerified"] = True
    proof["currentSeedMemberRosterSha256"] = seed["memberRosterSha256"]
    return proof


def provenance_rows(source, m, raw, reader):
    catalog = source_catalog(source)
    ledger = verify_notice_ledger(source, m, reader)
    host = host_rows(source, catalog, m, raw, reader)
    provider = current_provider(source, m, raw, reader, ledger)
    return {"sourceTree": source.tree_sha, "dshTree": DSH_TREE,
            "declaredPatchSetSha256": catalog["declaredPatchSetSha256"],
            "noticeLedger": ledger, "hostRows": host, "provider": provider,
            "remainingLayers": "raw-audit-only-source-and-terms-unresolved",
            "termsReview": TERMS, "sourceAndTermsReviewOutstanding": True,
            "releaseQualified": False, "redistributionAuthorized": False, "publicTransportAuthorized": False}


def seal_provenance(source, stage, verified_assembly_sha, verified_raw_audit_sha, appended_notices):
    """Called after actual native verify + exact omission + notice writes,
    while the original verified assembly manifest remains physically on disk."""
    stage = Path(stage).resolve(strict=True)
    name = "pair-runtime-prototype.json"
    original = audit.read_verified(stage, name, (stage / name).stat().st_size,
                                   verified_assembly_sha, audit.MAX_MANIFEST)
    raw_bytes = audit.read_verified(stage, AUDIT_MEMBER, (stage / AUDIT_MEMBER).stat().st_size,
                                    verified_raw_audit_sha, audit.MAX_MANIFEST)
    m, raw = unique_json(original), unique_json(raw_bytes)
    host_scope(source, m, raw)
    final, fixture_row = expected_projection(m)
    require(m["provenance"]["dshTree"] == DSH_TREE, "PROVENANCE_DSH_TREE")
    require(not os.path.lexists(stage / FIXTURE), "PROVENANCE_FIXTURE_PRESENT")
    require(set(appended_notices) == set(DELIVERY_NOTICE_SOURCES)
            and not any(p in m["files"] or p in m["links"] for p in appended_notices), "PROVENANCE_NOTICE_APPEND_CLOSURE")
    for path, row in appended_notices.items():
        require(set(row) == {"size", "sha256", "mode"} and type(row["mode"]) is int, "PROVENANCE_NOTICE_APPEND_ROW")
        final["files"][path] = row
    # No full manifest rehash or second native build. Check just actual manifest,
    # source notice and bounded Provider/roster members against their rows.
    def reader(path):
        limit = audit.MAX_ARCHIVE if path == final["profileStandardBundles"]["packages"][0]["archive"] else audit.MAX_MANIFEST
        return audit.read_row(stage, final["files"], path, limit)
    facts = provenance_rows(source, final, raw, reader)
    return {"schema": "pair-community-sealed-notice-provenance/v1", "sourceRevision": source.revision,
            "verifiedAssemblyManifestSha256": verified_assembly_sha, "verifiedRawAuditSha256": verified_raw_audit_sha,
            "originalPackageProjectionSha256": digest(package_projection(m)),
            "finalPackageProjectionSha256": digest(package_projection(final)),
            "officeOmission": FIXTURE_OMISSION, "originalFixtureFileRow": fixture_row,
            **facts}


def verify_sealed_provenance(source, m, reader, verified_assembly_sha):
    """Shared cold-stage/final-inner-zip check. Recompute exact projection,
    original pre-omission projection, raw rows, current source and actual
    notice/portable Provider associations. No broad physical scan beyond
    the existing verifier/ZIP audit; bounded package metadata + Provider."""
    fixture_state(m, True)
    require(m["provenance"]["dshTree"] == DSH_TREE, "PROVENANCE_DSH_TREE")
    proof_bytes = checked_member(m, reader, PROOF_MEMBER, audit.MAX_MANIFEST)
    proof_sha = sha(proof_bytes)
    require(HEX.fullmatch(verified_assembly_sha)
            and [name for name, row in m["files"].items() if row["sha256"] == proof_sha] == [PROOF_MEMBER]
            and [name for name in m["files"] if name.casefold() == PROOF_MEMBER.casefold()] == [PROOF_MEMBER]
            and not any(name.casefold() == PROOF_MEMBER.casefold() or target.casefold() == PROOF_MEMBER.casefold()
                        for name, target in m["links"].items()), "PROVENANCE_MEMBER_UNIQUENESS")
    raw_bytes = checked_member(m, reader, AUDIT_MEMBER, audit.MAX_MANIFEST)
    review_bytes = checked_member(m, reader, REVIEW_MEMBER)
    proof = unique_json(proof_bytes)
    raw = unique_json(raw_bytes)
    review = unique_json(review_bytes)
    require(review["schema"] == "pair-community-canonical-notice-review/v2" and review["sourceRevision"] == source.revision
            and review["review"] == "HOLD" and review["sourceAndTermsReviewOutstanding"] is True
            and review["provenanceSha256"] == proof_sha
            and review["assemblyManifestSha256"] == proof["verifiedAssemblyManifestSha256"] == verified_assembly_sha
            and sha(raw_bytes) == proof["verifiedRawAuditSha256"]
            and review["unresolvedPackageCount"] == raw["unresolvedPackageCount"]
            and all(review[k] is False for k in ("releaseQualified", "publicTransportAuthorized", "redistributionAuthorized")),
            "PROVENANCE_SEALED_REVIEW")
    final_projection = package_projection(m)
    original_projection = copy.deepcopy(final_projection)
    row = proof["originalFixtureFileRow"]
    require(proof["officeOmission"] == FIXTURE_OMISSION and set(row) == {"size", "sha256", "mode"}
            and row["sha256"] == FIXTURE_OMISSION["sha256"] and row["size"] == FIXTURE_OMISSION["size"]
            and type(row["mode"]) is int, "PROVENANCE_ORIGINAL_FIXTURE_ROW")
    original_projection["files"][FIXTURE] = row
    original_projection["omissions"] = original_projection["omissions"][:-1]
    facts = provenance_rows(source, m, raw, reader)
    expected = {"schema": "pair-community-sealed-notice-provenance/v1", "sourceRevision": source.revision,
                "verifiedAssemblyManifestSha256": review["assemblyManifestSha256"],
                "verifiedRawAuditSha256": sha(raw_bytes), "originalPackageProjectionSha256": digest(original_projection),
                "finalPackageProjectionSha256": digest(final_projection), "officeOmission": FIXTURE_OMISSION,
                "originalFixtureFileRow": row, **facts}
    # This verifies independent package/seed projection closure. The full
    # pre-seal assembly manifest SHA was observed by the original verifier;
    # we do not claim the later final ZIP reconstructs its exact JSON bytes.
    require(proof == expected and proof_bytes == encoded(expected), "PROVENANCE_PROJECTION_OR_ASSOCIATION")
    return {"schema": "pair-community-sealed-notice-provenance-check/v1", "sourceRevision": source.revision,
            "provenanceSha256": proof_sha, "rawAuditSha256": sha(raw_bytes),
            "verifiedAssemblyManifestSha256": verified_assembly_sha,
            "packageProjectionSha256": expected["finalPackageProjectionSha256"],
            "sourceAndTermsReviewOutstanding": True, "releaseQualified": False, "redistributionAuthorized": False,
            "publicTransportAuthorized": False}


def check_stage(source, stage, verified_final_sha, verified_assembly_sha):
    stage = Path(stage).resolve(strict=True)
    name = "pair-runtime-prototype.json"
    b = audit.read_verified(stage, name, (stage / name).stat().st_size, verified_final_sha, audit.MAX_MANIFEST)
    m = unique_json(b)
    def reader(path):
        limit = audit.MAX_ARCHIVE if path == m["profileStandardBundles"]["packages"][0]["archive"] else audit.MAX_MANIFEST
        return audit.read_row(stage, m["files"], path, limit)
    return verify_sealed_provenance(source, m, reader, verified_assembly_sha)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("--source-revision", default=BASE)
    parser.add_argument("--provider-archive", type=Path)
    parser.add_argument("--seal-stage", type=Path)
    parser.add_argument("--check-stage", type=Path)
    parser.add_argument("--host-stage", type=Path)
    parser.add_argument("--inventory", type=Path)
    parser.add_argument("--raw-audit", type=Path)
    parser.add_argument("--verified-inventory-sha256")
    parser.add_argument("--verified-raw-audit-sha256")
    parser.add_argument("--verified-assembly-sha256")
    args = parser.parse_args()
    source = ExactSource(args.repo, args.source_revision)
    require(sum(bool(x) for x in (args.provider_archive, args.host_stage, args.seal_stage, args.check_stage)) <= 1, "MODE")
    if args.seal_stage:
        require(args.verified_inventory_sha256 and args.verified_raw_audit_sha256, "SEAL_INPUT")
        ledger = unique_json(sys.stdin.buffer.read(65537), 65536)
        output = seal_provenance(source, args.seal_stage, args.verified_inventory_sha256,
                                 args.verified_raw_audit_sha256, ledger)
    elif args.check_stage:
        require(args.verified_inventory_sha256 and args.verified_assembly_sha256, "CHECK_INPUT")
        output = check_stage(source, args.check_stage, args.verified_inventory_sha256, args.verified_assembly_sha256)
    elif args.host_stage:
        require(args.inventory and args.raw_audit and args.verified_inventory_sha256 and args.verified_raw_audit_sha256,
                "HOST_INPUT")
        require(args.inventory.stat().st_size <= audit.MAX_MANIFEST
                and args.raw_audit.stat().st_size <= audit.MAX_MANIFEST, "HOST_INPUT_BOUND")
        output = bind_host(source, args.host_stage, args.inventory.read_bytes(), args.raw_audit.read_bytes(),
                           args.verified_inventory_sha256, args.verified_raw_audit_sha256)
    elif args.provider_archive:
        output = provider_pilot(source, args.provider_archive)
    else:
        output = source_catalog(source)
    # Seal pins the exact emitted UTF-8 bytes. Text stdout on a Windows
    # pipe can translate newlines or use a locale codec; never use it here.
    sys.stdout.buffer.write(encoded(output))


if __name__ == "__main__":
    main()
