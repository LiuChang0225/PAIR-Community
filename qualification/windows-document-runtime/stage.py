#!/usr/bin/env python3
"""Build-only W0 qualification fixture: exact official inputs, no PAIR enablement.

Never runs Windows binaries on the build host or installs packages into an
ambient interpreter. The separate native smoke is required on Windows.
"""
from __future__ import annotations

import argparse
import base64
import csv
from email.parser import BytesParser
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import stat
import tarfile
from urllib.parse import urlsplit
from urllib.request import urlopen
import zipfile

HERE = Path(__file__).resolve().parent
LOCK_FILE = HERE / "inputs.lock.json"
LOCK = json.loads(LOCK_FILE.read_bytes())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def inputs():
    base = LOCK["interpreter"]
    return [base, base["sigstore"], base["spdx"], *LOCK["wheels"], *LOCK["extraLicenseSources"]]


def validate_input(path, record):
    require(path.is_file() and not path.is_symlink(), f"Missing physical input: {record['filename']}")
    require(path.stat().st_size == record["size"] and file_sha(path) == record["sha256"],
            f"Input SHA256 or size mismatch: {record['filename']}")


def fetch_all(folder):
    require(folder.is_dir(), "Use a new dedicated input directory")
    for r in inputs():
        name, url = r["filename"], r["url"]
        u = urlsplit(url)
        require(u.scheme == "https" and u.hostname in ("www.python.org", "files.pythonhosted.org")
                and u.path.rsplit("/", 1)[-1] == name, "Unexpected input origin")
        target = folder / name
        require(not target.exists(), "Refusing to overwrite a dependency input")
        # Bounded, exact release files from official download domains only.
        # No alternate host, package resolver, runtime pip or TLS exceptions.
        with urlopen(url, timeout=60) as response, target.open("xb") as dst:
            final = urlsplit(response.geturl())
            require(final.scheme == "https" and final.hostname == u.hostname, "Unexpected redirect")
            remaining = r["size"]
            while chunk := response.read(min(1024 * 1024, remaining + 1)):
                require(len(chunk) <= remaining, f"Oversized download: {name}")
                dst.write(chunk)
                remaining -= len(chunk)
            require(remaining == 0, f"Incomplete input: {name}")
        validate_input(target, r)
        print(f"Input verified: {name} {r['size']} B", flush=True)


RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
def path_ok(name):
    # Treat all names as Windows relative physical file names, including
    # case-insensitive collisions and DOS device/ADS spellings.
    return (type(name) is str and bool(name) and not name.startswith("/") and
            not re.search(r'[\\:\x00-\x1f<>|?*"]', name) and
            all(part not in ("", ".", "..") and not part.endswith((" ", ".")) and
                part.split(".")[0].upper() not in RESERVED for part in name.split("/")))


def read_zip(z, record):
    files = {}
    seen = set()
    for inf in z.infolist():
        n = inf.filename.rstrip("/")
        require(path_ok(n) and n.casefold() not in seen, f"Invalid or duplicate ZIP name: {n}")
        seen.add(n.casefold())
        require(not stat.S_ISLNK(inf.external_attr >> 16) and not inf.flag_bits & 1,
                "Nonregular or encrypted ZIP input")
        if inf.is_dir():
            continue
        require(inf.file_size <= 64 * 1024 * 1024, "Oversize ZIP member")
        data = z.read(inf)
        require(len(data) == inf.file_size, "ZIP member size mismatch")
        files[n] = data
    roster = [[n, len(files[n]), sha(files[n])] for n in sorted(files)]
    proof = {"members": len(roster), "bytes": sum(x[1] for x in roster),
             "sha256": sha(json.dumps(roster, separators=(",", ":"), ensure_ascii=True).encode())}
    require(proof == record["roster"], f"Archive member roster mismatch: {record['filename']}")
    return files


def wheel_record(files, r):
    prefix = r["meta"][:-len("METADATA")]
    meta = BytesParser().parsebytes(files[r["meta"]])
    require(sha(files[r["meta"]]) == r["metadataSha256"] and
            sha(files[prefix + "WHEEL"]) == r["wheelMetadataSha256"] and
            sha(files[prefix + "RECORD"]) == r["recordSha256"], "Wheel metadata changed")
    require(meta.get("Requires-Python") == r["requiresPython"] and
            meta.get_all("Requires-Dist", []) == r["requiresDist"], "Dependency metadata changed")
    source_record = list(csv.reader(io.StringIO(files[prefix + "RECORD"].decode("utf8"))))
    require(all(len(row) == 3 for row in source_record), "Malformed wheel RECORD")
    require(len(source_record) == len(files) and {row[0] for row in source_record} == set(files),
            "Wheel RECORD roster mismatch")
    for n, h, length in source_record:
        if n == prefix + "RECORD":
            require(not h and not length, "Invalid self RECORD")
        else:
            want = "sha256=" + base64.urlsafe_b64encode(hashlib.sha256(files[n]).digest()).decode().rstrip("=")
            require(h == want and int(length) == len(files[n]), f"Wheel RECORD integrity failed: {n}")
    require(all(x in files for x in r["licenseMembers"]), "Wheel license file missing")
    actual_native = [x for x in files if x.lower().endswith((".pyd", ".dll", ".exe"))]
    require(set(actual_native) == set(r["nativeMembers"]), "Unexpected native wheel member")
    require(set(x for x in files if ".data/" in x) == set(r["wheelDataMembers"]), "Unexpected wheel placement")
    return prefix


def evaluate_dependencies():
    # Builder's existing pip vendors PyPA packaging. This is not installed
    # into the embedded interpreter, and the runtime fixture verifies that.
    try:
        from packaging.requirements import Requirement
        from packaging.specifiers import SpecifierSet
        from packaging.tags import cpython_tags, compatible_tags
        from packaging.utils import parse_wheel_filename, canonicalize_name
        from packaging.version import Version
    except ModuleNotFoundError:
        from pip._vendor.packaging.requirements import Requirement
        from pip._vendor.packaging.specifiers import SpecifierSet
        from pip._vendor.packaging.tags import cpython_tags, compatible_tags
        from pip._vendor.packaging.utils import parse_wheel_filename, canonicalize_name
        from pip._vendor.packaging.version import Version
    env = LOCK["markerEnvironment"]
    tags = set(cpython_tags((3, 14), abis=["cp314"], platforms=["win_amd64"]))
    tags |= set(compatible_tags((3, 14), interpreter="cp314", platforms=["win_amd64"]))
    versions = {x["name"]: Version(x["version"]) for x in LOCK["wheels"]}
    require(len(versions) == len(LOCK["wheels"]) == 10 and str(versions["pypdf"]) == "7.2.0",
            "Only ten reviewed dependencies with patched pypdf are admitted")
    for r in LOCK["wheels"]:
        name, version, _, actual = parse_wheel_filename(r["filename"])
        require(name == r["name"] and version == versions[name] and actual & tags and
                sorted(map(str, actual)) == r["tags"], "Incompatible wheel platform or ABI")
        require(Version(LOCK["pythonVersion"]) in SpecifierSet(r["requiresPython"]), "Incompatible Python metadata")
        active = []
        for dependency in r["requiresDist"]:
            req = Requirement(dependency)
            if req.marker and not req.marker.evaluate(env):
                continue
            require(not req.url and not req.extras, f"Unreviewed dependency shape: {name}")
            dep = canonicalize_name(req.name)
            require(dep in versions and versions[dep] in req.specifier, f"Unsatisfied dependency closure: {name}")
            active.append(dependency)
        require(active == r["activeDependencies"], "Dependency marker evaluation differs from lock")


def stage(folder, out, receipt):
    require(not out.exists() and not receipt.exists(), "Refusing to replace existing candidate")
    for r in inputs():
        validate_input(folder / r["filename"], r)
    evaluate_dependencies()
    base = LOCK["interpreter"]
    spdx = json.loads((folder / base["spdx"]["filename"]).read_bytes())
    candidates = [p for p in spdx["packages"] if p.get("name") == "CPython"]
    require(len(candidates) == 1 and candidates[0]["versionInfo"] == LOCK["pythonVersion"] and
            candidates[0]["checksums"] == [{"algorithm": "SHA256", "checksumValue": base["sha256"]}],
            "Official SPDX identity mismatch")
    bundle = json.loads((folder / base["sigstore"]["filename"]).read_bytes())
    message_digest = bundle["messageSignature"]["messageDigest"]
    require(message_digest["algorithm"] == "SHA2_256" and
            base64.b64decode(message_digest["digest"], validate=True).hex() == base["sha256"],
            "Signature bundle identity mismatch (trust verification is separate)")
    with zipfile.ZipFile(folder / base["filename"]) as z:
        py = read_zip(z, base)
    require({n: sha(b) for n, b in py.items()} == base["originalMembers"], "CPython physical roster mismatch")
    wheel_inputs = []
    for r in LOCK["wheels"]:
        with zipfile.ZipFile(folder / r["filename"]) as z:
            f = read_zip(z, r)
        prefix = wheel_record(f, r)
        wheel_inputs.append((r, f, prefix))
    # Static audit binds every native executable/extension to exact original
    # input bytes, not to unverified inferred DLLs or a replacement wheel.
    pe = {base["filename"] + "/" + n: sha(b) for n, b in py.items()
          if n.lower().endswith((".pyd", ".dll", ".exe"))}
    for r, fs, _ in wheel_inputs:
        for n in r["nativeMembers"]:
            pe[r["filename"] + "/" + n] = sha(fs[n])
    require(pe == {k: v["sha256"] for k, v in LOCK["staticPEImports"].items()}, "PE roster differs from reviewed input")

    staged = {}
    folded = set()
    def add(n, b):
        require(path_ok(n) and n.casefold() not in folded, f"Collision in runtime layout: {n}")
        folded.add(n.casefold())
        staged[n] = b

    for n, b in py.items():
        # One console launcher; pythonw is retained in the exact official
        # source archive, not staged as another executable entry.
        if n not in LOCK["runtimeLayout"]["omitFromCandidate"]:
            add(n, LOCK["runtimeLayout"]["pth"].encode("ascii") if n == "python314._pth" else b)
    # Preserve original wheel records/headers in the input wheels. Spread the
    # single documented .data/scripts file, retaining its exact bytes, without
    # a PATH entry, auto-launch or script shebang rewrite. Updated installed
    # RECORD only changes the one moved row.
    for r, fs, prefix in wheel_inputs:
        data_prefix = prefix[:-len(".dist-info/")] + ".data/scripts/"
        data_files = r["wheelDataMembers"]
        require(not data_files or (r["name"] == "xlsxwriter" and data_files == [data_prefix+"vba_extract.py"]),
                "Unreviewed wheel .data layout")
        for n, b in fs.items():
            if n in data_files:
                add("scripts/" + PurePosixPath(n).name, b)
            elif n == prefix+"RECORD" and data_files:
                old = list(csv.reader(io.StringIO(b.decode("utf8"))))
                corrected = io.StringIO(newline="")
                writer = csv.writer(corrected, lineterminator="\n")
                for row in old:
                    if row[0] in data_files:
                        row[0] = "../scripts/" + PurePosixPath(row[0]).name
                    writer.writerow(row)
                add("site-packages/" + n, corrected.getvalue().encode("utf8"))
            else:
                add("site-packages/" + n, b)

    for r in LOCK["extraLicenseSources"]:
        # Read only the explicitly pinned source license/author members.
        # Never install or execute source archives.
        with tarfile.open(folder / r["filename"], "r:gz") as t:
            for n, d in r["members"].items():
                info = t.getmember(n)
                require(info.isfile() and info.size <= 1024 * 1024, "Invalid license member")
                with t.extractfile(info) as f:
                    b = f.read(info.size + 1)
                require(sha(b) == d, "License source hash mismatch")
                add("licenses/" + r["name"] + "/" + PurePosixPath(n).name, b)
    add("licenses/CPython-SBOM.json", (folder / base["spdx"]["filename"]).read_bytes())
    require([n for n in staged if n.lower().endswith(".exe")] == ["python.exe"], "Unexpected executable")
    require(not any(PurePosixPath(n).suffix.lower() == ".pth" for n in staged), "Unexpected site .pth")
    require(not any(n.startswith("site-packages/pip/") or n.startswith("site-packages/setuptools/") for n in staged), "Unreviewed installer runtime")
    out.mkdir()
    for n, b in sorted(staged.items()):
        p = out.joinpath(*n.split("/"))
        p.parent.mkdir(parents=True, exist_ok=True)
        with p.open("xb") as f:
            f.write(b)
    proof = {"schema": "pair-win-document-runtime-w0-stage/v1", "scope": LOCK["scope"],
             "lockSha256": file_sha(LOCK_FILE), "pythonVersion": LOCK["pythonVersion"],
             "pythonExeSha256": sha(staged["python.exe"]), "interpreterPath": "python.exe",
             "sitePackagesPath": "site-packages", "packages": {r["name"]: r["version"] for r in LOCK["wheels"]},
             "signatureBundleBytesPinned": True, "nativeExecutionQualified": False,
             "releaseQualified": False, "releaseSecurityHold": LOCK["publishedMetadataReview"]["releaseSecurityHold"],
             "files": {n: {"size": len(b), "sha256": sha(b)} for n, b in sorted(staged.items())}}
    with receipt.open("x", encoding="utf8") as f:
        json.dump(proof, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"Verified and staged {len(staged)} physical files; synthetic W0 only", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=("fetch", "stage"))
    ap.add_argument("--inputs", type=Path, required=True)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--receipt", type=Path)
    args = ap.parse_args()
    if args.action == "fetch":
        fetch_all(args.inputs)
    else:
        require(args.out is not None and args.receipt is not None, "Explicit stage/receipt paths required")
        stage(args.inputs, args.out, args.receipt)


if __name__ == "__main__":
    main()
