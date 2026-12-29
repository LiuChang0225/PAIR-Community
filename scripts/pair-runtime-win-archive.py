#!/usr/bin/env python3
"""Builder-only Windows ZIP with physical files and relative alias map.
Use ordinary Windows extraction after verifying the published SHA-256. Native
Node realize-win constructs the junctions in the new install, never in ZIP.
"""
import argparse
import hashlib
import json
import ntpath
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import zipfile

MANIFEST = "pair-runtime-prototype.json"
MAX_MANIFEST = 64 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(handle):
    h = hashlib.sha256()
    for data in iter(lambda: handle.read(1024 * 1024), b""):
        h.update(data)
    return h.hexdigest()


def path_key(name):
    require(isinstance(name, str) and name and not ntpath.isabs(name) and "\\" not in name, "Unsafe relative path")
    for part in name.split("/"):
        require(part and part not in (".", "..") and not re.search(r'[<>:"|?*\x00-\x1f]', part)
                and not part.endswith((" ", ".")), f"Unsafe component: {name}")
        require(not re.match(r"^(CON|CONIN\$|CONOUT\$|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)", part, re.I), f"Reserved Windows path: {name}")
    return name.upper()


def inventory(manifest):
    require(manifest["platform"] == "win32" and manifest["arch"] == "x64"
            and manifest["kind"] == "PAIR-Web-Pi-runtime-prototype" and manifest["node"] == "24.22.3",
            "Wrong native Windows manifest")
    keys = {}
    dirs = {}
    files, aliases, types = manifest["files"], manifest["links"], manifest["linkTypes"]
    for name in [*files, *aliases, MANIFEST]:
        key = path_key(name)
        require(key not in keys, "Windows case collision")
        keys[key] = name
    for name in keys.values():
        parts = name.split("/")
        for i in range(1, len(parts)):
            d = "/".join(parts[:i])
            k = path_key(d)
            require(k not in keys and (k not in dirs or dirs[k] == d), "Directory/file or case collision")
            dirs[k] = d
    require(set(aliases) == set(types), "Alias type map doesn't match")
    for name, target in aliases.items():
        k = path_key(target)
        require(not target.startswith(name+"/"), "Alias target beneath itself")
        require((types[name] == "junction" and dirs.get(k) == target)
                or (types[name] == "copy" and target in files), "Alias target not physical retained package")
    for name, item in files.items():
        require(isinstance(item["size"], int) and item["size"] >= 0 and re.fullmatch(r"[0-9a-f]{64}", item["sha256"]), f"Invalid file inventory {name}")
    return files


def validate_zip(zip_handle):
    infos = zip_handle.infolist()
    names = [i.filename for i in infos]
    require(len(set(names)) == len(names), "Duplicate archive member")
    require(MANIFEST in names and zip_handle.getinfo(MANIFEST).file_size <= MAX_MANIFEST, "Missing or oversized inventory")
    manifest_bytes = zip_handle.read(MANIFEST)
    manifest = json.loads(manifest_bytes)
    files = inventory(manifest)
    require(set(names) == {*files, MANIFEST}, "ZIP member set differs from inventory (including aliases)")
    for info in infos:
        path_key(info.filename)
        require(not info.is_dir() and stat.S_IFMT(info.external_attr >> 16) in (0, stat.S_IFREG)
                and not info.flag_bits & 1 and not info.extra and not info.comment
                and info.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED), f"Unexpected ZIP member metadata {info.filename}")
        if info.filename == MANIFEST:
            continue
        item = files[info.filename]
        require(info.file_size == item["size"], f"Wrong ZIP member size {info.filename}")
        with zip_handle.open(info) as f:
            require(digest(f) == item["sha256"], f"Wrong ZIP member digest {info.filename}")
    require(not zip_handle.comment, "Unexpected ZIP comment")
    return manifest, manifest_bytes, files


def pack(stage, output):
    stage = Path(stage).resolve(strict=True)
    output = Path(output).absolute()
    require(not output.exists() and not output.is_symlink() and output.parent.resolve() == output.parent
            and stage not in output.parents, "Pack target must be a new physical sibling")
    manifest_bytes = (stage / MANIFEST).read_bytes()
    files = inventory(json.loads(manifest_bytes))
    partial = Path(str(output)+".partial")
    with partial.open("xb") as raw:
        with zipfile.ZipFile(raw, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as zip_handle:
            # Explicit regular file metadata, no NTFS junctions or producer
            # username/paths. Inventory path names are rooted in the archive.
            for name in sorted([*files, MANIFEST]):
                p = stage / Path(name)
                require(p.is_file() and p.resolve() == p, f"Source path not physical {name}")
                zi = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                zi.compress_type = zipfile.ZIP_DEFLATED
                zi.create_system = 3
                zi.external_attr = (stat.S_IFREG | 0o644) << 16
                with p.open("rb") as f, zip_handle.open(zi, "w") as z:
                    shutil.copyfileobj(f, z)
    with zipfile.ZipFile(partial, "r") as z:
        validate_zip(z)
    require(not output.exists() and not output.is_symlink(), "Final output already exists")
    # Same filesystem and fresh destination; do not overwrite existing archive.
    os.rename(partial, output)
    with output.open("rb") as f:
        return {"verified": True, "regular": len(files)+1, "archiveBytes": output.stat().st_size, "archiveSha256": digest(f)}


def extract(archive, target, expected_sha):
    target = Path(target).absolute()
    require(target.parent.resolve() == target.parent and not target.exists() and not target.is_symlink(), "Use a fresh physical extraction path")
    require(re.fullmatch(r"[0-9a-f]{64}", expected_sha), "Expected trusted archive SHA-256 required")
    with open(archive, "rb") as raw:
        require(digest(raw) == expected_sha, "Archive SHA-256 mismatch")
        raw.seek(0)
        with zipfile.ZipFile(raw, "r") as z:
            _, manifest_bytes, files = validate_zip(z)
            for name in [*files, MANIFEST]:
                require(len(str(target / name)) <= 240, f"Use a shorter normal runtime path: {name}")
            target.mkdir()
            for name in sorted([*files, MANIFEST]):
                p = target / Path(name)
                p.parent.mkdir(parents=True, exist_ok=True)
                require(p.parent.resolve() == p.parent, "Nonphysical extraction parent")
                with z.open(name) as f, p.open("xb") as out:
                    shutil.copyfileobj(f, out)
                with p.open("rb") as f:
                    expected = hashlib.sha256(manifest_bytes).hexdigest() if name == MANIFEST else files[name]["sha256"]
                    require(digest(f) == expected, f"Extracted digest mismatch {name}")
    return {"verified": True, "regular": len(files)+1, "archiveSha256": expected_sha, "aliasesRealized": False}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["pack", "extract", "inspect"])
    parser.add_argument("source")
    parser.add_argument("target", nargs="?")
    parser.add_argument("--sha256")
    args = parser.parse_args()
    require(sys.platform == "win32", "Run native Windows packaging or extraction on Windows only")
    if args.command == "inspect":
        require(not args.target and re.fullmatch(r"[0-9a-f]{64}", args.sha256 or ""), "Exact approved archive SHA-256 required")
        with open(args.source,"rb") as raw:
            require(digest(raw)==args.sha256,"Archive SHA-256 mismatch")
            raw.seek(0)
            with zipfile.ZipFile(raw,"r") as z:
                _, manifest_bytes, _ = validate_zip(z)
        sys.stdout.buffer.write(manifest_bytes)
        sys.exit(0)
    require(args.target, "Target required for native pack/extract")
    if args.command == "pack":
        stage = Path(args.source).resolve(strict=True)
        subprocess.run(["node",str(stage/"pair-runtime-prototype.mjs"),"verify","--runtime",str(stage)],check=True,stdout=sys.stderr)
        result = pack(args.source, args.target)
    else:
        result = extract(args.source, args.target, args.sha256 or "")
    print(json.dumps(result, indent=2))
