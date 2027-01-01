"""Independent, read-only candidate inventory, never redistribution approval.

No archive extraction or bundled-code execution. The normal native full stage
verification remains mandatory. Verify actual nested tar members against their
sealed byte rosters; verify complete OfficeKit package copies against pinned
official upstream byte inventories; report unresolved declarations/notices.
"""
import hashlib
import json
import re
import stat
import sys
import tarfile
from pathlib import Path
from community_seed_schema import canonical_seed_rows

SCHEMA = "pair-community-candidate-notice-audit/v1"
MAX_JSON = 16 * 1024 * 1024
MAX_MANIFEST = 64 * 1024 * 1024
MAX_ARCHIVE = 96 * 1024 * 1024
MAX_EXPANDED = 384 * 1024 * 1024
MAX_MEMBER = 64 * 1024 * 1024
MAX_COUNT = 60000
EXPECTED_OFFICE = {
    "@deepseek-ai/libreoffice-kit": (
        "0.2.5", "bab4b35aa5ba0c000d628cb0badce21c292e971e4ef9e9ad2d00ba133b633e4b", 103
    ),
    "@deepseek-ai/libreoffice-kit-win32-x64": (
        "0.2.4", "c22b27fa1da58ae3b7027e6cb527a48b5c194fd665640bc89b37188753351801", 810
    ),
}
KNOWN_SIMPLE = {
    "MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0",
    "MPL-2.0", "Python-2.0", "PSF-2.0", "OFL-1.1", "0BSD",
}
NOTICE = re.compile(r"^(?:licen[cs]e|notice|copying|third[-_ ]party|copyright)(?:[._-].*)?$", re.I)
MODULE_KEYS = {"type", "name", "version", "main", "module", "exports", "imports", "types", "typings", "browser", "typesVersions", "sideEffects", "react-native"}
FORBIDDEN_NAME = re.compile(r"^(?:@anthropic-ai/(?:claude-agent-sdk|claude-code)(?:-|$)|@openai/codex(?:-|$)|@deepseek-ai/dsh-subagent-(?:codex|claude-code)$)", re.I)
FORBIDDEN_PATH = re.compile(r"(?:^|/)(?:@anthropic-ai[+/](?:claude-agent-sdk|claude-code)(?:@|-|/|$)|@openai[+/]codex(?:@|-|/|$)|@deepseek-ai[+/]dsh-subagent-(?:codex|claude-code)(?:@|/|$)|(?:codex|claude)(?:\.(?:exe|cmd|bat|app))?$)", re.I)


def require(condition, code):
    if not condition:
        raise ValueError(code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def checked_name(name):
    require(isinstance(name, str) and name and len(name) <= 4096 and not name.startswith("/"), "PATH")
    for part in name.split("/"):
        require(part and part not in (".", "..") and not re.search(r'[\\<>:"|?*\x00-\x1f]', part)
                and not part.endswith((" ", ".")), "PATH")
    return name


def safe_file(root, name):
    p = root.joinpath(*checked_name(name).split("/"))
    s = p.lstat()
    require(stat.S_ISREG(s.st_mode) and not p.is_symlink()
            and not (getattr(s, "st_file_attributes", 0) & 0x400)
            and str(p.resolve(strict=True)) == str(p), "PHYSICAL")
    return p, s


def read_verified(root, name, size, digest, limit):
    p, before = safe_file(root, name)
    require(before.st_size == size and 0 <= size <= limit, "SIZE")
    with p.open("rb") as f:
        data = f.read(limit + 1)
    after = p.lstat()
    require(len(data) == size and sha(data) == digest and
            (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
            (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns), "DIGEST")
    return data


def json_value(raw, limit=MAX_JSON):
    require(len(raw) <= limit, "JSON_BOUND")
    v = json.loads(raw)
    require(isinstance(v, dict), "JSON_TYPE")
    return v


def read_row(root, files, name, limit=MAX_JSON):
    row = files[name]
    return read_verified(root, name, row["size"], row["sha256"], limit)


def own_members(files, prefix):
    """Package root excluding nested npm dependency directories."""
    return {k[len(prefix):]: v for k, v in files.items()
            if k.startswith(prefix) and "node_modules" not in k[len(prefix):].split("/")}


def notices_in(files, prefix):
    own = own_members(files, prefix)
    names = []
    for rel in own:
        pieces = rel.split("/")
        if (len(pieces) == 1 and (NOTICE.fullmatch(pieces[0]) or pieces[0] == "PAIR-UPSTREAM-LICENSE.txt")) or pieces[0].lower() in ("licenses", "notices", "third_party_notices"):
            names.append(prefix + rel)
    return sorted(names)


def license_component(manifest, manifest_path, files, package_sha256):
    name, version = manifest.get("name"), manifest.get("version")
    require(not (isinstance(name, str) and FORBIDDEN_NAME.search(name)), "DISALLOWED_PACKAGE")
    # Retain bounded, valid public package identifiers only; unfamiliar
    # metadata is reported as unresolved rather than echoing arbitrary text.
    if not isinstance(name, str) or not re.fullmatch(r"[@A-Za-z0-9_.+/-]{1,180}", name):
        name = None
    if not isinstance(version, str) or not re.fullmatch(r"[A-Za-z0-9.+_-]{1,100}", version):
        version = None
    declared = manifest.get("license")
    if not isinstance(declared, str) or len(declared) > 180 or not re.fullmatch(r"[A-Za-z0-9() .:+-]+", declared):
        declared = None
    prefix = manifest_path[:-len("package.json")]
    notices = notices_in(files, prefix)
    # Exact public dependency whose original README contains the complete MIT
    # copyright/license. Both its pinned registry archive and npm gitHead
    # README bytes were independently compared; this is not a generic
    # README-as-license heuristic.
    readme = prefix + "README.md"
    if (name, version, declared) == ("data-uri-to-buffer", "4.0.1", "MIT") and files.get(readme, {}).get("sha256") == "a7cc4332acfa1f9b6530e01aac77fefe74f2efa32579215fddaa473013f9a25c":
        notices = sorted(set(notices + [readme]))
    unresolved = []
    if name is None or version is None:
        unresolved.append("unclassified-package-identity")
    if declared is None:
        unresolved.append("missing-or-unclassified-license-declaration")
    elif declared not in KNOWN_SIMPLE:
        unresolved.append("license-expression-or-special-terms-review")
    if not notices:
        unresolved.append("no-package-local-notice-located")
    return {
        "name": name, "version": version, "manifest": manifest_path,
        "manifestSha256": package_sha256, "declaredLicense": declared,
        "noticeFiles": [{"path": p, "sha256": files[p]["sha256"]} for p in notices],
        "unresolved": unresolved,
    }


def check_office(m, office):
    require(office["schema"] == "pair-community-office-upstream-roster/v1", "OFFICE_SCHEMA")
    wanted = {p["name"]: p for p in office["packages"]}
    require(set(wanted) == set(EXPECTED_OFFICE), "OFFICE_ROSTER")
    seen = set()
    for p in m["packages"]:
        name = p["name"]
        if name not in EXPECTED_OFFICE:
            require(not name.startswith("@deepseek-ai/libreoffice-kit-"), "UNEXPECTED_OFFICE_PLATFORM")
            continue
        version, archive_sha, count = EXPECTED_OFFICE[name]
        record = wanted[name]
        require(p["version"] == version == record["version"] and p["license"] == "MPL-2.0", "OFFICE_VERSION")
        require(record["archive"]["sha256"] == archive_sha and len(record["files"]) == count, "OFFICE_UPSTREAM")
        prefix = "upstream/" + checked_name(p["path"]) + "/"
        physical = own_members(m["files"], prefix)
        expected = record["files"]
        require(set(physical) == set(expected), "OFFICE_COMPLETE_MEMBER_SET")
        require(all(physical[k]["size"] == v["bytes"] and physical[k]["sha256"] == v["sha256"]
                    for k, v in expected.items()), "OFFICE_UPSTREAM_MEMBER_BYTES")
        require(not any(k.startswith(prefix) and "node_modules" not in k[len(prefix):].split("/")
                        for k in m["links"]), "OFFICE_UNEXPECTED_ALIAS")
        seen.add(name)
    require(seen == set(wanted), "OFFICE_COMPONENT_MISSING")
    return {"packages": sorted(seen), "completeUpstreamFileIdentityMatched": True,
            "sourceRosterSha256": sha(json.dumps(office, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode() + b"\n")}


def package_root(p):
    return p == "package.json" or re.search(r"(^|/)node_modules/(?:@[^/]+/)?[^/]+/package\.json$", p) is not None


def classify_manifests(manifests, files):
    """Count npm package roots separately from subordinate JS module metadata.

    Never discard a manifest. Only a narrowly-shaped export/module descriptor
    with clear ownership inside an installed package can use the parent's
    notice evidence. Unknown nested manifests remain unresolved components.
    """
    rows = {p: license_component(m, p, files, files[p]["sha256"]) for p, m in manifests.items()}
    roots = {p for p in manifests if package_root(p)}
    components, descriptors = [], []
    for path in sorted(manifests):
        if path in roots:
            components.append(rows[path])
            continue
        owners = [p for p in roots if path.startswith(p[:-len("package.json")])]
        parent = max(owners, key=len) if owners else None
        owner = rows.get(parent)
        m = manifests[path]
        # Name/version-bearing descriptors must describe the same package
        # version; aliases without versions may describe a package subpath,
        # but only in otherwise purely module-resolution metadata.
        name, version = m.get("name"), m.get("version")
        safe_owner = owner and owner["name"] and owner["version"] and owner["declaredLicense"] and owner["noticeFiles"]
        matching_version = version is None or (safe_owner and name == owner["name"] and version == owner["version"])
        pure_module = bool(m) and set(m) <= MODULE_KEYS and bool(set(m) & (MODULE_KEYS - {"name", "version"}))
        if safe_owner and pure_module and matching_version:
            descriptors.append({"path": path, "manifestSha256": rows[path]["manifestSha256"],
                "classification": "auxiliary-js-module-descriptor",
                "owner": {"manifest": parent, "name": owner["name"], "version": owner["version"],
                          "manifestSha256": owner["manifestSha256"], "declaredLicense": owner["declaredLicense"],
                          "noticeFiles": owner["noticeFiles"]},
                "scope": "package identity/notice provenance only, not independent redistribution approval"})
        else:
            r = rows[path]
            r["unresolved"] = list(dict.fromkeys(r["unresolved"] + ["unclassified-nested-package-manifest"]))
            components.append(r)
    return components, descriptors


def audit_seed(root, files, row):
    archive, roster = row["archive"], row["memberRoster"]
    raw_roster = read_row(root, files, roster)
    require(sha(raw_roster) == row["memberRosterSha256"], "SEED_ROSTER_PIN")
    receipted = json_value(raw_roster)
    require(receipted["name"] == row["name"] and receipted["version"] == row["version"]
            and receipted["archiveSha256"] == row["sha256"], "SEED_IDENTITY")
    rfiles = receipted["files"]
    require(len(rfiles) == receipted["memberCount"] == row["memberCount"] <= MAX_COUNT
            and 0 < receipted["logicalBytes"] <= MAX_EXPANDED, "SEED_BOUND")
    # Verify physical archive hash independently, then parse its actual bytes.
    import io
    raw = read_row(root, files, archive, MAX_ARCHIVE)
    require(sha(raw) == row["sha256"], "SEED_ARCHIVE_PIN")
    found, manifests, casefold, count, total = {}, {}, set(), 0, 0
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as z:
        for member in z:
            count += 1
            require(count <= MAX_COUNT * 2, "SEED_MEMBER_LIMIT")
            path = member.name
            require(path == "package" or path.startswith("package/"), "SEED_PACKAGE_ROOT")
            if member.isdir():
                require(member.size == 0, "SEED_DIRECTORY_TYPE")
                if path != "package":
                    checked_name(path[len("package/"):].rstrip("/"))
                continue
            rel = checked_name(path[len("package/"):])
            require(member.isfile() and not member.sparse and set(member.pax_headers) <= {"path"}, "SEED_NONREGULAR_MEMBER")
            folded = rel.casefold()
            require(folded not in casefold, "SEED_COLLIDING_MEMBER")
            casefold.add(folded)
            require(rel in rfiles and not FORBIDDEN_PATH.search(rel), "SEED_UNAPPROVED_MEMBER")
            e = rfiles[rel]
            require(member.size == e["size"] and 0 <= member.size <= MAX_MEMBER, "SEED_MEMBER_SIZE")
            is_manifest = rel == "package.json" or rel.endswith("/package.json")
            stream = z.extractfile(member)
            require(stream is not None, "SEED_MEMBER_READ")
            h = hashlib.sha256()
            if is_manifest:
                require(member.size <= MAX_JSON, "SEED_PACKAGE_JSON_BOUND")
                data = stream.read(MAX_JSON + 1)
                h.update(data)
                try:
                    manifests[rel] = json_value(data)
                except (ValueError, TypeError):
                    # A malformed auxiliary package.json stays visible as
                    # unresolved, but never claims a valid package identity.
                    require(rel != "package.json", "SEED_ROOT_JSON")
                    manifests[rel] = {}
            else:
                while True:
                    b = stream.read(1024 * 1024)
                    if not b:
                        break
                    h.update(b)
            require(h.hexdigest() == e["sha256"], "SEED_MEMBER_DIGEST")
            found[rel] = e
            total += member.size
            require(total <= MAX_EXPANDED, "SEED_EXPANDED_BOUND")
    require(set(found) == set(rfiles) and total == receipted["logicalBytes"], "SEED_MEMBER_CLOSURE")
    require(manifests["package.json"]["name"] == row["name"] and manifests["package.json"]["version"] == row["version"], "SEED_ROOT_PACKAGE")
    components, descriptors = classify_manifests(manifests, found)
    return {"archive": archive, "archiveSha256": row["sha256"], "memberRosterSha256": row["memberRosterSha256"],
            "verifiedMembers": len(found), "verifiedExpandedBytes": total, "components": components,
            "auxiliaryModuleDescriptors": descriptors}


def audit(root, office_file):
    root = Path(root).resolve(strict=True)
    mp, st = safe_file(root, "pair-runtime-prototype.json")
    require(st.st_size <= MAX_MANIFEST, "MANIFEST_BOUND")
    m = json_value(mp.read_bytes(), MAX_MANIFEST)
    canonical = m["platformScope"] == "win32-x64-canonical-standard-profile-candidate"
    require(m["releaseQualified"] is False and (canonical or m["platformScope"] == "win32-x64-rc3-standard-profile-candidate"), "SCOPE")
    rows = canonical_seed_rows(m) if canonical else m["profileStandardBundles"]["packages"]
    require(len(rows) == (6 if canonical else 5), "SEED_COUNT")
    files = m["files"]
    for p in files:
        checked_name(p)
        require(not FORBIDDEN_PATH.search(p), "DISALLOWED_FILE_PATH")
    office = json_value(Path(office_file).read_bytes())
    office_evidence = check_office(m, office)
    components = []
    for package in m["packages"]:
        name = "upstream/" + checked_name(package["path"]) + "/package.json"
        raw = read_row(root, files, name)
        p = json_value(raw)
        require(p["name"] == package["name"] and p["version"] == package["version"], "PACKAGE_IDENTITY")
        components.append(license_component(p, name, files, sha(raw)))
    seeds = [audit_seed(root, files, row) for row in rows]
    if canonical:
        for row, seed in zip(rows, seeds):
            seed.update(name=row["name"], version=row["version"])
    all_rows = components + [c for seed in seeds for c in seed["components"]]
    return {
        "schema": "pair-community-candidate-notice-audit/v2" if canonical else SCHEMA, **({"profileSchema": 2} if canonical else {}), "sourceRevision": m["pair"], "scope": "verified runtime stage and physically read sealed seed members; outer downloadable ZIP and recursively embedded non-package assets remain unqualified",
        "office": office_evidence, "runtimePackages": components, "embeddedStandardArchives": seeds,
        "unresolvedPackageCount": sum(bool(x["unresolved"]) for x in all_rows), "declaredComponentCount": len(all_rows),
        "auxiliaryModuleDescriptorCount": sum(len(seed["auxiliaryModuleDescriptors"]) for seed in seeds),
        "releaseQualified": False, "redistributionAuthorized": False,
        "pending": ["Review every license declaration and notice, including static/inline libraries, fonts, nested non-package containers and public data.",
                    "Inspect actual downloadable envelope and privacy/secret/provenance, including renamed binaries; confirm enterprise and distribution scope separately."],
    }


if __name__ == "__main__":
    try:
        require(len(sys.argv) == 3, "ARGS")
        print(json.dumps(audit(sys.argv[1], sys.argv[2]), ensure_ascii=False, separators=(",", ":")))
    except (OSError, KeyError, ValueError, TypeError, AttributeError, tarfile.TarError, json.JSONDecodeError):
        # Public CI never emits raw member names, package private metadata,
        # arbitrary exceptions or absolute paths.
        print("Community candidate notice/physical member audit refused", file=sys.stderr)
        sys.exit(1)
