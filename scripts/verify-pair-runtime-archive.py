#!/usr/bin/env python3
"""Builder-side Mac tar.gz receipt; verify *before extraction*, no writes.

An archive is not equivalent to its verified stage until every archived entry
is matched against the physical stage and the stage's signed-by-hash inventory.
Mac AppleDouble or xattr sidecars are not product files.
"""
import argparse
import hashlib
import json
import os
import posixpath
import stat
import tarfile
from pathlib import Path

MANIFEST = "pair-runtime-prototype.json"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def digest(handle):
    result = hashlib.sha256()
    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
        result.update(chunk)
    return result.hexdigest()


def verify_archive(stage, archive, normalized_owner=False):
    stage = Path(stage).resolve(strict=True)
    manifest = json.loads((stage / MANIFEST).read_text())
    files = dict(manifest["files"])
    with (stage / MANIFEST).open("rb") as f:
        files[MANIFEST] = {
            "size": f.seek(0, 2),
            "mode": stat.S_IMODE((stage / MANIFEST).stat().st_mode),
        }
        f.seek(0)
        files[MANIFEST]["sha256"] = digest(f)
    links = manifest["links"]
    physical_dirs = {""}
    physical_files = set()
    physical_links = set()
    for parent, dirs, names in os.walk(stage, followlinks=False):
        for n in dirs + names:
            p = Path(parent) / n
            name = p.relative_to(stage).as_posix()
            check(not n.startswith("._"), f"AppleDouble stage entry: {name}")
            if p.is_symlink():
                physical_links.add(name)
            elif p.is_dir():
                physical_dirs.add(name)
            elif p.is_file():
                physical_files.add(name)
            else:
                raise ValueError(f"Unrecognized stage entry: {name}")
    check(physical_files == set(files), "Stage files differ from manifest")
    check(physical_links == set(links), "Stage links differ from manifest")
    expected = physical_dirs | physical_files | physical_links
    seen = set()
    count = {"regular": 0, "directory": 0, "symlink": 0}
    with tarfile.open(archive, "r|gz") as tar:
        for member in tar:
            raw = member.name.rstrip("/")
            parts = raw.split("/")
            check(parts[0] == stage.name and all(part not in ("", ".", "..") and not part.startswith("._") for part in parts), f"Unsafe or unexpected archive member: {raw}")
            name = "/".join(parts[1:])
            check(name in expected and name not in seen, f"Extra or duplicate archive member: {raw}")
            seen.add(name)
            check(not any(k.startswith(("SCHILY.xattr.", "LIBARCHIVE.xattr.", "SCHILY.acl.")) for k in member.pax_headers), f"Archive metadata leak: {raw}")
            if normalized_owner:
                check((member.uid, member.gid, member.uname, member.gname) == (0, 0, "root", "root"), f"Non-normalized archive owner: {raw}")
            if name in physical_dirs:
                check(member.isdir(), f"Wrong directory type: {raw}")
                check(stat.S_IMODE(member.mode) == stat.S_IMODE((stage / name).stat().st_mode), f"Wrong directory mode: {raw}")
                count["directory"] += 1
            elif name in physical_links:
                check(member.issym(), f"Wrong symlink type: {raw}")
                check(stat.S_IMODE(member.mode) == stat.S_IMODE((stage / name).lstat().st_mode), f"Wrong link mode: {raw}")
                target = member.linkname
                check(not target.startswith("/") and not posixpath.isabs(target), f"Absolute link: {raw}")
                check(target == os.readlink(stage / name), f"Changed literal link: {raw}")
                check(posixpath.normpath(posixpath.join(posixpath.dirname(name), target)) == links[name], f"Wrong link target: {raw}")
                count["symlink"] += 1
            else:
                check(member.isreg() and not member.islnk(), f"Wrong regular type: {raw}")
                item = files[name]
                check(member.size == item["size"] and stat.S_IMODE(member.mode) == item["mode"], f"Wrong file metadata: {raw}")
                with tar.extractfile(member) as f:
                    check(digest(f) == item["sha256"], f"Wrong file digest: {raw}")
                count["regular"] += 1
    check(seen == expected, f"Missing archive members: {len(expected-seen)}")
    with open(archive, "rb") as f:
        count["archiveSha256"] = digest(f)
    count["archiveBytes"] = os.stat(archive).st_size
    count["verified"] = True
    return count


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage")
    parser.add_argument("archive")
    parser.add_argument("--normalized-owner", action="store_true")
    args = parser.parse_args()
    print(json.dumps(verify_archive(args.stage, args.archive, normalized_owner=args.normalized_owner), indent=2))
