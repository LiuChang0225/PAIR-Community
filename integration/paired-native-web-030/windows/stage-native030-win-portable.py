#!/usr/bin/env python3
"""Assemble the released-source PAIR 0.3 Win64 tree from approved local inputs, never launch it."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import shutil
import stat
import struct
import sys
import tarfile
import tempfile
import zipfile

REF = "741a7ae1a55f760398cf93ae3fd9dbd97cb07e90"
VERSION = "0.3.0-alpha.1"
TARGET = "win32-x64"
NODE = "node-v24.22.3-win-x64"
NODE_SHA256 = "e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f"
FACTORY = "@pair/agent-factory"
FACTORY_SHA256 = "a1beb1d89f6eac81db6d6c37dd70ff61199f9d37dfa87fea2e0908cb88237b52"
VENDOR = {
    "NODE_24_WIN64_ARCHIVE": f"vendor/{NODE}.zip",
    "WIN64_DESKTOP_PACKAGE_SET": "native-set/desktop-packages.json",
    "WIN64_FROZEN_PNPM_LOCK": "native-set/pnpm-lock.yaml",
    "PAIR_030_WINDOWS_PRODUCT_TREE": "assembled-inputs/pair030-win64-product.zip",
    "STANDARD_091_WINDOWS_KB_TREE": "assembled-inputs/pairkb-standard091-win64.zip",
    "PAIR_WINDOWS_LAUNCHER_PE": "assembled-inputs/PAIR.exe",
    "PAIR_WINDOWS_LAUNCH_BINDING": "assembled-inputs/launcher-binding.json",
}
PRODUCT = {
    "pairManifest", "pairCli", "piFactory", "baseComposition", "sdkMinimalComposition",
    "providerNativeEntry", "providerAccountBridge", "modelsClient", "nativeWinAddon",
}
KNOWLEDGE = {"standardReceipt", "standardEngine", "docReaderPython", "graphJava",
             "graphRuntime", "originalVue", "ownedStartup"}
NATIVE = {"nativeWinAddon", "standardEngine", "docReaderPython", "graphJava"}
RESERVED = {"AUX", "CON", "NUL", "PRN", "CONIN$", "CONOUT$"} | {
    name + suffix for name in ("COM", "LPT") for suffix in "0123456789¹²³"
}
PRIVATE = {".env", ".git", ".pairnew", "auth.json", "credentials.json",
           "first-config-v1.json", "first-config-credentials-v1", "pairkb-knowledge-v1",
           "web-credentials", "web-sessions", "node-options", ".npmrc", "id_rsa",
           "id_ed25519"}
# Web portable roots: use the upstream package-set format without rooting
# this product at the Desktop-only @deepseek-ai/dsh-desktop-host.
DEPENDENCIES = {"@deepseek-ai/dsh-base":VERSION, "@deepseek-ai/dsh-sdk-minimal":VERSION,
                "@pair/agent-runtime":VERSION, FACTORY:"0.1.0-alpha.1", "@pair/llm-provider":"0.3.0-rc.6"}
STOCK_FACTORY = re.compile(r"@deepseek-ai/dsh-agent-loop(?:[\s@/:'\"]|$)")
SHA = re.compile(r"[a-f0-9]{64}\Z")


def need(ok, code):
    if not ok:
        raise ValueError(code)


def safe(value):
    need(isinstance(value, str) and value and len(value) <= 512 and
         not re.search(r'[<>:"\\|?*\x00-\x1f]', value), "WINDOWS_UNSAFE_PATH")
    parts = value.split("/")
    need(all(part not in {"", ".", ".."} and part[-1] not in " ."
             and part.split(".")[0].upper() not in RESERVED
             and part.casefold() not in PRIVATE and not part.casefold().startswith(".env.")
             for part in parts), "WINDOWS_UNSAFE_PATH")
    need(not PurePosixPath(value).is_absolute() and not PureWindowsPath(value).drive, "WINDOWS_UNSAFE_PATH")
    return value


def no_duplicate(pairs):
    out = {}
    for key, value in pairs:
        need(key not in out, "DUPLICATE_JSON_MEMBER")
        out[key] = value
    return out


def data(raw):
    need(len(raw) < 8 * 1024 * 1024, "RECEIPT_TOO_LARGE")
    found = json.loads(raw, object_pairs_hook=no_duplicate)
    need(isinstance(found, dict), "INVALID_RECEIPT")
    return found


def digest(stream, algorithm="sha256"):
    h = hashlib.new(algorithm)
    while chunk := stream.read(1024 * 1024):
        h.update(chunk)
    return h.digest()


def physical(root, part):
    expected = root / safe(part)
    actual = expected.resolve(strict=True)
    need(actual == expected and actual.is_file(), "NON_PHYSICAL_INPUT")
    return actual


def checked(root, part, pin):
    need(isinstance(pin, str) and SHA.fullmatch(pin), "APPROVED_SHA256_REQUIRED")
    path = physical(root, part)
    with path.open("rb") as f:
        need(digest(f).hex() == pin, "APPROVED_SHA256_MISMATCH")
    return path


def pe64(f):
    head = f.read(64)
    need(len(head) == 64 and head[:2] == b"MZ", "EXPECTED_WIN64_PE")
    offset = struct.unpack_from("<I", head, 60)[0]
    need(64 <= offset <= 1024 * 1024, "PE_HEADER_OUT_OF_RANGE")
    f.seek(offset)
    pe = f.read(26)
    need(len(pe) == 26 and pe[:6] == b"PE\0\0\x64\x86" and pe[24:26] == b"\x0b\x02",
         "EXPECTED_WIN64_PE")


def zip_names(archive):
    seen = {}
    kinds = {}
    for entry in archive.infolist():
        path = safe(entry.orig_filename.rstrip("/"))
        name = path.casefold()
        need(name not in seen, "WINDOWS_CASE_OR_DUPLICATE_PATH")
        file_type = stat.S_IFMT(entry.external_attr >> 16)
        need(file_type in {0, stat.S_IFREG, stat.S_IFDIR}
             and not (entry.is_dir() and file_type == stat.S_IFREG)
             and not (not entry.is_dir() and file_type == stat.S_IFDIR), "UNSUPPORTED_ZIP_MEMBER")
        need(not entry.flag_bits & 1, "ENCRYPTED_ZIP_MEMBER")
        seen[name] = path
        kinds[name] = entry.is_dir()
        need(not STOCK_FACTORY.search(path), "STOCK_AGENT_LOOP_NOT_PERMITTED")
    folded = {}
    for name, path in seen.items():
        parent = str(PurePosixPath(path).parent)
        while parent != ".":
            alias = parent.casefold()
            need(alias not in folded or folded[alias] == parent, "WINDOWS_PARENT_CASE_COLLISION")
            folded[alias] = parent
            need(alias not in kinds or (kinds[alias] and seen[alias] == parent), "WINDOWS_PARENT_NOT_DIRECTORY")
            parent = str(PurePosixPath(parent).parent)
    return {entry.filename: entry for entry in archive.infolist() if not entry.is_dir()}


def entry_bytes(archive, files, path):
    need(path in files and files[path].file_size <= 8 * 1024 * 1024, "PACKAGE_ENTRY_NOT_AVAILABLE")
    return archive.read(path)


def target_supported(values, expected):
    if values is None:
        return True
    need(isinstance(values, list) and all(isinstance(x, str) for x in values), "INVALID_NPM_PLATFORM")
    return "!" + expected not in values and (
        not values or "any" in values or expected in values or all(x.startswith("!") for x in values)
    )


def verify_package_set(index_path, lock_path, output, failures):
    # Upstream prepare-package-set.ts emits exactly this v1 hashed tarball format.
    rec = data(index_path.read_bytes())
    need(rec.get("schemaVersion") == 1 and isinstance(rec.get("packages"), list), "UPSTREAM_PACKAGE_SET_SCHEMA")
    names, checked_files = set(), set()
    lock_text = lock_path.read_text(encoding="utf-8")
    need(not STOCK_FACTORY.search(lock_text), "STOCK_AGENT_LOOP_LOCKFILE")
    for row in rec["packages"]:
        need(isinstance(row, dict), "UPSTREAM_PACKAGE_RECORD")
        name, ver, file, sri, size = (row.get(k) for k in ("name", "version", "file", "integrity", "bytes"))
        need(isinstance(name, str) and name and name not in names and isinstance(ver, str) and ver
             and isinstance(file, str) and "/" not in safe(file) and file.endswith(".tgz")
             and file.casefold() not in checked_files and type(size) is int and size > 0
             and isinstance(sri, str) and re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==", sri),
             "UPSTREAM_PACKAGE_RECORD")
        need(not STOCK_FACTORY.search(name), "STOCK_AGENT_LOOP_PACKAGE")
        need(name not in DEPENDENCIES or ver == DEPENDENCIES[name], "PAIR_PACKAGE_VERSION_MISMATCH")
        names.add(name)
        checked_files.add(file.casefold())
        try:
            escaped = re.escape(name + "@" + ver)
            need(not re.search(r"^  ['\"]?" + escaped + r"(?:\([^\r\n]*\))?['\"]?:", lock_text, re.M),
                 "CORE_PACKAGE_REGISTRY_FALLBACK")
            need(re.search(r"file:(?:\./)?desktop-packages/" + re.escape(file) + r"(?=$|[\s:'\"(])", lock_text),
                 "CORE_PACKAGE_LOCAL_LOCK_REFERENCE_REQUIRED")
            tgz = physical(index_path.parent, "desktop-packages/" + file)
            with tgz.open("rb") as f:
                need(tgz.stat().st_size == size and "sha512-" + base64.b64encode(digest(f, "sha512")).decode() == sri,
                     "UPSTREAM_PACKAGE_TARBALL_MISMATCH")
            with tarfile.open(tgz, "r:gz") as tar:
                known = [info for info in tar.getmembers() if info.name == "package/package.json"]
                need(len(known) == 1 and known[0].isfile() and known[0].size < 2 * 1024 * 1024,
                     "UPSTREAM_PACKAGE_MANIFEST_INVALID")
                pkg = data(tar.extractfile(known[0]).read())
                need(pkg.get("name") == name and pkg.get("version") == ver and target_supported(pkg.get("os"), "win32")
                     and target_supported(pkg.get("cpu"), "x64"), "UPSTREAM_PACKAGE_IDENTITY_OR_TARGET")
                if name in {"@deepseek-ai/dsh-base", "@deepseek-ai/dsh-sdk-minimal"}:
                    need(FACTORY in pkg.get("dependencies", {}) and "@deepseek-ai/dsh-agent-loop" not in pkg.get("dependencies", {}),
                         "PAIR_FACTORY_REPLACEMENT_MISSING")
        except (OSError, ValueError, tarfile.TarError) as exc:
            failures.append({"role":"PACKAGE:" + name + "@" + ver, "input":"native-set/desktop-packages/" + file,
                             "code": str(exc) if isinstance(exc, ValueError) else "PACKAGE_TARBALL_UNAVAILABLE"})
    for name in sorted(DEPENDENCIES.keys() - names):
        failures.append({"role":"PACKAGE:" + name, "input":VENDOR["WIN64_DESKTOP_PACKAGE_SET"], "code":"LOCAL_PACKAGE_SET_ROW_MISSING"})
    output["packageSetEntriesChecked"] = len(names)
    package_dir = index_path.parent / "desktop-packages"
    if package_dir.is_dir() and any(p.name.casefold() not in checked_files for p in package_dir.iterdir()):
        failed_row = {"role":"WIN64_DESKTOP_PACKAGE_SET", "input":VENDOR["WIN64_DESKTOP_PACKAGE_SET"],
                      "code":"UNREVIEWED_PACKAGE_TARBALLS_PRESENT"}
        failures.append(failed_row)


def approved_map(approval_path, approval_pin):
    if approval_path is None:
        return {}
    path = approval_path.resolve(strict=True)
    need(path == approval_path.absolute(), "NON_PHYSICAL_APPROVAL")
    raw = path.read_bytes()
    need(isinstance(approval_pin, str) and SHA.fullmatch(approval_pin)
         and hashlib.sha256(raw).hexdigest() == approval_pin, "BUILD_APPROVAL_SHA256_MISMATCH")
    approved = data(raw)
    need((approved.get("kind"), approved.get("target"), approved.get("upstreamCommit"), approved.get("pairVersion"))
         == ("pair-native030-portable-approved-inputs", TARGET, REF, VERSION), "BUILD_APPROVAL_TARGET_MISMATCH")
    need(isinstance(approved.get("sha256"), dict) and set(approved["sha256"]) == set(VENDOR) - {"NODE_24_WIN64_ARCHIVE"}
         and all(isinstance(x, str) and SHA.fullmatch(x) for x in approved["sha256"].values()), "BUILD_APPROVAL_INPUT_SET_MISMATCH")
    for key in ("productEntries", "standardEntries"):
        entries = approved.get(key)
        need(isinstance(entries, dict) and set(entries) == (PRODUCT if key == "productEntries" else KNOWLEDGE)
             and len({safe(path) for path in entries.values()}) == len(entries), "BUILD_APPROVAL_COMPONENT_SET_MISMATCH")
    return approved


def verify_product(archive, files, entries):
    need(entries["pairManifest"] == "package.json" and entries["pairCli"] == "lib/bin.js", "PAIR_RUNTIME_ENTRY_CHANGED")
    manifest = data(entry_bytes(archive, files, entries["pairManifest"]))
    need((manifest.get("name"), manifest.get("version"), (manifest.get("bin") or {}).get("pair"))
         == ("@pair/agent-runtime", VERSION, "./lib/bin.js"), "PAIR_RUNTIME_IDENTITY")
    need(hashlib.sha256(entry_bytes(archive, files, entries["piFactory"])).hexdigest() == FACTORY_SHA256,
         "PAIR_FACTORY_BYTES_MISMATCH")
    for out in ("baseComposition", "sdkMinimalComposition"):
        body = entry_bytes(archive, files, entries[out]).decode("utf-8")
        need(FACTORY in body and not STOCK_FACTORY.search(body), "PAIR_FACTORY_COMPOSITION")
    entry = entries["providerNativeEntry"]
    p = str(PurePosixPath(entry).parent / "package.json")
    provider = data(entry_bytes(archive, files, p))
    need((provider.get("name"), provider.get("version"), provider.get("exports", {}).get("./native-dsh"))
         == ("@pair/llm-provider", "0.3.0-rc.6", "./native-dsh.mjs")
         and PurePosixPath(entry).name == "native-dsh.mjs", "PAIR_PROVIDER_NATIVE_ENTRY_IDENTITY")


def checked_tree(role, root, approved):
    with zipfile.ZipFile(root) as archive:
        files = zip_names(archive)
        entries = approved["productEntries" if role == "PAIR_030_WINDOWS_PRODUCT_TREE" else "standardEntries"]
        missing = [{"role":role + ":" + name, "input":path, "code":"APPROVED_TREE_ROW_MISSING"}
                   for name, path in sorted(entries.items()) if path not in files]
        if missing:
            return missing
        for name in set(entries) & NATIVE:
            with archive.open(entries[name]) as f:
                pe64(f)
        if role == "PAIR_030_WINDOWS_PRODUCT_TREE":
            verify_product(archive, files, entries)
        else:
            receipt = data(entry_bytes(archive, files, entries["standardReceipt"]))
            need((receipt.get("edition"), receipt.get("version"), receipt.get("target"))
                 == ("standard", "0.9.1", TARGET), "PAIRKB_STANDARD_IDENTITY_REQUIRED")
    return []


def member(out, name):
    info = zipfile.ZipInfo(safe(name))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (stat.S_IFREG | 0o644) << 16
    return out.open(info, "w", force_zip64=True)


def copy_file_into(out, source, dest):
    with source.open("rb") as provider, member(out, dest) as target:
        shutil.copyfileobj(provider, target, 1024 * 1024)


def copy_entries(src, out, prefix):
    with zipfile.ZipFile(src) as rig:
        files = zip_names(rig)
        for path, info in sorted(files.items()):
            with rig.open(info) as f, member(out, prefix + path) as dest:
                shutil.copyfileobj(f, dest, 1024 * 1024)


def write_candidate(path, vetted, approval, report):
    # No commands from the package are run. The payload must already have
    # come from a reviewed Windows-target materialization, not a Mac tree.
    with zipfile.ZipFile(path, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        for name, prefix in (("PAIR_030_WINDOWS_PRODUCT_TREE","product/"),
                             ("STANDARD_091_WINDOWS_KB_TREE","pair-kb/")):
            copy_entries(vetted[name], z, prefix)
        with zipfile.ZipFile(vetted["NODE_24_WIN64_ARCHIVE"]) as source:
            for entry, dest in (("node.exe","runtime/node.exe"),("LICENSE","runtime/LICENSE")):
                with source.open(NODE + "/" + entry) as f, member(z, dest) as target:
                    shutil.copyfileobj(f, target, 1024 * 1024)
        copy_file_into(z, vetted["PAIR_WINDOWS_LAUNCHER_PE"],"PAIR.exe")
        for name in ("WIN64_DESKTOP_PACKAGE_SET", "WIN64_FROZEN_PNPM_LOCK", "PAIR_WINDOWS_LAUNCH_BINDING"):
            copy_file_into(z, vetted[name],"release-inputs/"+vetted[name].name)
        with member(z,"release-inputs/assembly.json") as f:
            f.write((json.dumps({**report,"inputPins":approval["sha256"],
                                 "nodeArchiveSha256":NODE_SHA256},sort_keys=True)+"\n").encode())


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--assets", required=True, type=Path)
    parser.add_argument("--approval", type=Path)
    parser.add_argument("--approval-sha256")
    parser.add_argument("--output", type=Path, help="New private offline candidate ZIP; omit for read-only preflight")
    args = parser.parse_args(argv)
    root = args.assets.resolve(strict=True)
    need(root.is_dir(), "ASSET_ROOT_REQUIRED")
    approval = approved_map(args.approval, args.approval_sha256)
    report = {"kind":"pair-native030-win64-portable-staging", "platform":TARGET, "upstreamCommit":REF,
              "inputApprovalVerified":bool(approval), "missingOrRejected":[], "packageCreated":False,
              "runtimeExecuted":False, "enterprisePolicyAccepted":False, "releaseReady":False,
              "requiredBeforeRelease":["WIN11_AUTHENTICODE_AND_PUBLISHER_VERIFIED",
                                       "SAME_ZIP_MANAGED_WIN11_STANDARD_USER_ACCEPTANCE"]}
    failed = report["missingOrRejected"]
    vetted = {}
    for role, path in VENDOR.items():
        try:
            verified = physical(root, path)
            pin = NODE_SHA256 if role == "NODE_24_WIN64_ARCHIVE" else approval.get("sha256", {}).get(role)
            if pin is None:
                failed.append({"role":role, "input":path, "code":"INDEPENDENT_INPUT_APPROVAL_REQUIRED"})
                continue
            vetted[role] = checked(root, path, pin)
        except (OSError, ValueError) as exc:
            failed.append({"role":role, "input":path,
                           "code":str(exc) if isinstance(exc, ValueError) else "TARGET_INPUT_MISSING"})
    for role, check in (
        ("PAIR_030_WINDOWS_PRODUCT_TREE", lambda path: checked_tree("PAIR_030_WINDOWS_PRODUCT_TREE", path, approval)),
        ("STANDARD_091_WINDOWS_KB_TREE", lambda path: checked_tree("STANDARD_091_WINDOWS_KB_TREE", path, approval)),
        ("WIN64_DESKTOP_PACKAGE_SET", lambda path: verify_package_set(path, vetted["WIN64_FROZEN_PNPM_LOCK"], report, failed)),
    ):
        if role not in vetted or (role == "WIN64_DESKTOP_PACKAGE_SET" and "WIN64_FROZEN_PNPM_LOCK" not in vetted):
            continue
        try:
            children = check(vetted[role])
            if children:
                failed.extend(children)
        except (ValueError, OSError, TypeError, zipfile.BadZipFile, tarfile.TarError) as exc:
            failed.append({"role":role, "input":VENDOR[role],
                           "code":str(exc) if isinstance(exc, ValueError) else "TARGET_INPUT_REJECTED"})
    if "NODE_24_WIN64_ARCHIVE" in vetted:
        try:
            with zipfile.ZipFile(vetted["NODE_24_WIN64_ARCHIVE"]) as archive:
                with archive.open(NODE + "/node.exe") as f:
                    pe64(f)
        except (OSError, ValueError, KeyError, zipfile.BadZipFile):
            failed.append({"role":"NODE_24_WIN64_ARCHIVE", "input":VENDOR["NODE_24_WIN64_ARCHIVE"], "code":"PINNED_WIN64_NODE_ENTRY_MISSING"})
    if "PAIR_WINDOWS_LAUNCHER_PE" in vetted and "PAIR_WINDOWS_LAUNCH_BINDING" in vetted:
        try:
            with vetted["PAIR_WINDOWS_LAUNCHER_PE"].open("rb") as f:
                pe64(f)
            b = data(vetted["PAIR_WINDOWS_LAUNCH_BINDING"].read_bytes())
            need(b == {"schemaVersion":1, "target":TARGET, "node":"runtime/node.exe",
                       "entry":"product/lib/bin.js", "edition":"standard", "product":"PAIR",
                       "launcherSha256": approval["sha256"]["PAIR_WINDOWS_LAUNCHER_PE"],
                       "productTreeSha256": approval["sha256"]["PAIR_030_WINDOWS_PRODUCT_TREE"],
                       "standardTreeSha256": approval["sha256"]["STANDARD_091_WINDOWS_KB_TREE"],
                       "nodeArchiveSha256": NODE_SHA256}, "PAIR_LAUNCH_BINDING_MISMATCH")
        except (OSError, ValueError) as exc:
            failed.append({"role":"PAIR_WINDOWS_LAUNCH_BINDING", "input":VENDOR["PAIR_WINDOWS_LAUNCH_BINDING"],
                           "code":str(exc) if isinstance(exc, ValueError) else "TARGET_INPUT_REJECTED"})
    for row in failed:
        if row["role"] == "PAIR_030_WINDOWS_PRODUCT_TREE":
            row["unresolvedMembers"] = sorted(PRODUCT)
        if row["role"] == "STANDARD_091_WINDOWS_KB_TREE":
            row["unresolvedMembers"] = sorted(KNOWLEDGE)
        if row["role"] == "WIN64_DESKTOP_PACKAGE_SET":
            row["unresolvedMembers"] = sorted(DEPENDENCIES)
    report["offlineInputsVerified"] = not failed
    if args.output and not failed:
        # Stage as a new file only; do not emit a runnable fallback on missing inputs.
        out = args.output.absolute()
        need(out.parent.resolve(strict=True) == out.parent and not out.exists() and not out.is_symlink()
             and out != root and root not in out.parents, "OUTPUT_MUST_BE_NEW_OUTSIDE_INPUTS")
        with tempfile.TemporaryDirectory(prefix="pair030-win-stage-", dir=out.parent) as tmp:
            scratch = Path(tmp)
            sealed = {}
            for role, path in VENDOR.items():
                src = vetted[role]
                dest = scratch / src.name
                need(dest.suffix and not dest.exists(), "PORTABLE_INPUT_BASENAME_COLLISION")
                shutil.copyfile(src, dest)
                sealed[role] = checked(scratch,dest.name,NODE_SHA256 if role == "NODE_24_WIN64_ARCHIVE" else approval["sha256"][role])
            candidate = scratch / "candidate.zip"
            write_candidate(candidate, sealed, approval, report)
            with candidate.open("rb") as f:
                report["candidateZipSha256"] = digest(f).hex()
            # Atomic, exclusive commit; no overwrite of an existing release.
            os.link(candidate, out)
            report["packageCreated"] = True
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0 if not failed else 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, TypeError, KeyError, zipfile.BadZipFile) as error:
        sys.stderr.write(f"PAIR_NATIVE030_STAGE_REJECTED: {error}\n")
        sys.exit(1)

