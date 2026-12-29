#!/usr/bin/env python3
"""Recompose the locked Mac 0.3 office delta from the reviewed preceding carrier."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
LOCK = HERE / "composition.lock.json"
ASSET_DEST = "packages/0635-dsh-web-app/pair-skill-baseline"
PATCHES = ("patches/office-prompt.patch", "patches/office-skills.patch")


def sha(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def identity(rows: dict[str, list]) -> dict:
    body = json.dumps(rows, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    return {"pathCount": len(rows), "treeSha256": hashlib.sha256(body).hexdigest()}


def inventory(root: Path) -> dict[str, list]:
    """Canonical path, kind, permission bits, relative link target or regular-file digest.

    macOS copy tools vary in symlink permission bits; they are not used for
    mounting and are excluded, while every link target is pinned.
    """
    result = {}

    def visit(parent: Path) -> None:
        for file in parent.iterdir():
            key = file.relative_to(root).as_posix()
            mode = file.lstat().st_mode
            perms = stat.S_IMODE(mode)
            if stat.S_ISLNK(mode):
                raw = os.readlink(file)
                if Path(raw).is_absolute() or not file.resolve().is_relative_to(root):
                    raise ValueError(f"nonportable link: {key}")
                result[key] = ["link", 0, raw]
            elif stat.S_ISDIR(mode):
                result[key] = ["dir", perms]
                visit(file)
            elif stat.S_ISREG(mode):
                result[key] = ["file", perms, sha(file)]
            else:
                raise ValueError(f"unexpected filesystem node: {key}")
    if not root.is_dir() or root != root.resolve():
        raise ValueError("carrier must be a physical directory")
    visit(root)
    return result


def check_baseline(root: Path, lock: dict) -> dict[str, list]:
    rows = inventory(root)
    if identity(rows) != lock["baseline"]:
        raise ValueError("wrong baseline: use the reviewed preceding Mac settings carrier")
    for path, digest in lock["immutableComponentSha256"].items():
        if rows[path][2] != digest:
            raise ValueError(f"immutable component drift: {path}")
    return rows


def apply(stage: Path, lock: dict) -> None:
    for key in PATCHES:
        patch = HERE / key
        if sha(patch) != lock["patchSha256"][key]:
            raise ValueError(f"patch digest mismatch: {key}")
        args = ["git", "apply", "--no-index", "--whitespace=nowarn"]
        subprocess.run([*args, "--check", str(patch)], cwd=stage, check=True)
        subprocess.run([*args, str(patch)], cwd=stage, check=True)
    assets = HERE / "assets" / "pair-skill-baseline"
    dest = stage / ASSET_DEST
    shutil.copytree(assets, dest)
    # Git retains executable bits, not private carrier permissions. Carry the
    # exact release modes for these user-independent third-party resources.
    for path, row in lock["deltaAdded"].items():
        if path == ASSET_DEST or path.startswith(ASSET_DEST + "/"):
            os.chmod(stage / path, row[1])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    baseline = args.baseline.absolute()
    output = args.output.absolute()
    if not output.parent.is_dir() or output.parent != output.parent.resolve():
        raise ValueError("output requires an existing physical parent")
    if os.path.lexists(output) or output.is_relative_to(baseline) or baseline.is_relative_to(output):
        raise ValueError("output must be new and outside the baseline")
    lock = json.loads(LOCK.read_text())
    before = check_baseline(baseline, lock)
    with tempfile.TemporaryDirectory(prefix=".pair-office-compose-", dir=output.parent) as temporary:
        stage = Path(temporary) / "product"
        shutil.copytree(baseline, stage, symlinks=True)
        apply(stage, lock)
        after = inventory(stage)
        changed = {p: [before[p], after[p]] for p in before.keys() & after.keys() if before[p] != after[p]}
        added = {p: after[p] for p in after.keys() - before.keys()}
        if before.keys() - after.keys() or changed != lock["deltaReplaced"] or added != lock["deltaAdded"]:
            raise ValueError("assembly differs from the approved source/asset delta")
        verified = identity(after)
        if verified != lock["final"]:
            raise ValueError("assembled tree differs from the reviewed current candidate")
        # Publish locally only after the whole product is pinned.
        if os.path.lexists(output):
            raise FileExistsError(output)
        stage.rename(output)
    print(json.dumps({"result": "verified-ordinary-mac-office-carrier",
                      **verified, "replaced":len(changed), "added":len(added),
                      "modelCalls":0, "launched":False, "signed":False}, sort_keys=True))


if __name__ == "__main__":
    main()
