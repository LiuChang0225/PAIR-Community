#!/usr/bin/env python3
"""Build one PAIR Web QA candidate from a sealed Web donor; never start PAIR."""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile

FACTORY = "packages/0466-agent-factory/index.mjs"
KEY = "product/" + FACTORY
PATCHES = ("preview-policy.patch.yml", "product.patch.yml")
CLOSURE = {
    "inventory": 819, "internalRelativeLinks": 3553, "stockPackages": 0,
    "pairFactory": "PairAgentFactory",
    "replacementSlots": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-sdk-minimal"],
}

@dataclass(frozen=True)
class Pins:
    old: str = "c4b64875763ccb50f7e70d1d603984cb74a728aa307811de93f060272aa4615e"
    new: str = "a1beb1d89f6eac81db6d6c37dd70ff61199f9d37dfa87fea2e0908cb88237b52"
    verifier: str = "34c0c70b1254b47c437ca00dc7222370300dc6553f63f391658fa7fa59cdba2a"

class Rejected(RuntimeError):
    pass

def need(ok, message):
    if not ok:
        raise Rejected(message)

def sha(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()

def canonical_json(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()

def receipt_bytes(obj) -> bytes:
    return canonical_json(obj) + b"\n"

def require_sha(pin):
    need(re.fullmatch("[0-9a-f]{64}", pin) is not None, "expected an exact lowercase SHA-256")

def physical(path: Path, *, directory=False) -> Path:
    need(path.is_absolute() and path == path.resolve(strict=True), f"not a physical absolute path: {path}")
    needed = stat.S_ISDIR if directory else stat.S_ISREG
    need(needed(path.lstat().st_mode), f"wrong path kind: {path}")
    return path

def file_id(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mode, info.st_nlink, info.st_mtime_ns, info.st_ctime_ns)

def disjoint(a: Path, b: Path) -> bool:
    return a != b and not a.is_relative_to(b) and not b.is_relative_to(a)

def inside_physical(path: Path, directory: Path) -> bool:
    # APFS can be case-insensitive; lexical "relative to" alone is insufficient.
    target = directory.stat()
    for part in (path, *path.parents):
        info = part.stat()
        if (info.st_dev, info.st_ino) == (target.st_dev, target.st_ino):
            return True
    return False

def regular(path: Path, *, data=False):
    before = path.lstat()
    need(stat.S_ISREG(before.st_mode), f"not a regular file: {path}")
    h = hashlib.sha256()
    chunks = []
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as handle:
        need(file_id(os.fstat(handle.fileno())) == file_id(before), f"file changed before read: {path}")
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            h.update(block)
            if data:
                chunks.append(block)
        need(file_id(os.fstat(handle.fileno())) == file_id(before), f"file changed during read: {path}")
    need(file_id(path.lstat()) == file_id(before), f"file changed after read: {path}")
    return h.hexdigest(), before, b"".join(chunks) if data else None

def pointer_state(link: Path):
    need(link.is_absolute() and link.parent == link.parent.resolve(strict=True), "active pointer parent must be physical")
    info = link.lstat()
    need(stat.S_ISLNK(info.st_mode), "active pointer is not a symlink")
    link_text = os.readlink(link)
    destination = physical(link.resolve(strict=True), directory=True)
    need(file_id(link.lstat()) == file_id(info), "active pointer changed during observation")
    return file_id(info), link_text, destination

def product_map(container: Path):
    root = physical(container / "product", directory=True)
    # Exact legacy map for both closure receipt and independent before/after comparison.
    entries, modes = {}, {}
    def walk(directory):
        key = directory.relative_to(container).as_posix()
        start = directory.lstat()
        need(stat.S_ISDIR(start.st_mode), f"directory changed kind: {directory}")
        if directory != root:
            entries[key] = ["dir"]
        modes[key] = stat.S_IMODE(start.st_mode)
        for child in sorted(directory.iterdir()):
            name = child.relative_to(container).as_posix()
            info = child.lstat()
            modes[name] = stat.S_IMODE(info.st_mode)
            if stat.S_ISDIR(info.st_mode):
                walk(child)
            elif stat.S_ISLNK(info.st_mode):
                link = os.readlink(child)
                need(not os.path.isabs(link) and child.resolve(strict=True).is_relative_to(root),
                     f"external product link: {name}")
                need(file_id(child.lstat()) == file_id(info), f"changed product link: {name}")
                entries[name] = ["link", link]
            else:
                digest, info, _ = regular(child)
                modes[name] = stat.S_IMODE(info.st_mode)
                entries[name] = ["file", info.st_mode & 0o111, digest]
        need(file_id(directory.lstat()) == file_id(start), f"directory changed during survey: {directory}")
    walk(root)
    for patch in PATCHES:
        digest, info, _ = regular(container / patch)
        entries[patch], modes[patch] = ["patch", digest], stat.S_IMODE(info.st_mode)
    return entries, modes

def exact_closure(out: Path, node: Path, verifier: Path, verifier_pin: str, expected):
    verify_before, _, _ = regular(verifier)
    need(verify_before == verifier_pin, "closure verifier differs from the reviewed bytes")
    env = {"HOME": str(out / ".qa-no-home"), "LC_ALL": "C", "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}
    result = subprocess.run([str(node), str(verifier), str(out / "product")],
                            cwd=out, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                            check=False, timeout=180)
    need(result.returncode == 0, "owned-runtime closure verifier rejected this candidate: " +
         result.stderr.decode(errors="replace")[-2000:])
    def no_duplicate_keys(pairs):
        obj = {}
        for key, value in pairs:
            need(key not in obj, f"duplicate field in closure result: {key}")
            obj[key] = value
        return obj
    actual = json.loads(result.stdout, object_pairs_hook=no_duplicate_keys)
    # JSON encoding comparison also rejects bool/int equality and unrelated fields.
    need(canonical_json(actual) == canonical_json(expected), "runtime closure differs from the reviewed result")
    need(regular(verifier)[0] == verifier_pin, "closure verifier changed during verification")
    return actual

def replace_factory(product: Path, body: bytes, old: str):
    factory = physical(product / FACTORY)
    digest, info, _ = regular(factory)
    need(digest == old and info.st_nlink == 1, "copied factory does not uniquely own the expected old bytes")
    # Atomic replacement changes only this new copy, not a hard-link target.
    fd, temp = tempfile.mkstemp(prefix=".factory-build-", dir=factory.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(body)
            os.fchmod(stream.fileno(), stat.S_IMODE(info.st_mode))
            stream.flush()
            os.fsync(stream.fileno())
        need(file_id(factory.lstat()) == file_id(info), "copied factory raced another writer")
        os.replace(temp, factory)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)

def write_receipt(out, filename, obj):
    data = receipt_bytes(obj)
    with (out / filename).open("xb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    return sha(data)

def marker(out, obj):
    # verified.json appears only when complete, and never replaces another entry.
    tmp = ".verified.staging"
    write_receipt(out, tmp, obj)
    os.link(out / tmp, out / "verified.json", follow_symlinks=False)
    os.unlink(out / tmp)

def clone_product(base, out):
    if sys.platform == "darwin":
        need(base.stat().st_dev == out.stat().st_dev, "put the candidate on the same SSD as the verified Web baseline")
        subprocess.run(["/bin/cp", "-cRpP", str(base), str(out / "product")],
                       check=True, stdin=subprocess.DEVNULL, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"})
    else:
        shutil.copytree(base, out / "product", symlinks=True)

def assemble(*, baseline, candidate_factory, output, node, verifier, active_pointer,
             baseline_tree_sha256, node_sha256, pins=Pins(), expected_closure=CLOSURE):
    for pin in (pins.old, pins.new, pins.verifier, baseline_tree_sha256, node_sha256):
        require_sha(pin)
    base = physical(baseline, directory=True)
    need(base.name == "product", "baseline must be the physical product directory beside its two sidecars")
    factory = physical(candidate_factory)
    node, verifier = physical(node), physical(verifier)
    old_pointer = pointer_state(active_pointer)
    live = old_pointer[2]
    parent = physical(output.parent, directory=True)
    need(output.is_absolute() and output == parent / output.name and not os.path.lexists(output),
         "output must be a new absolute path under a physical directory")
    for protected in (base.parent, live, active_pointer.parent, factory, node, verifier):
        need(disjoint(output, protected), f"output overlaps an input/active tree: {protected}")
    for protected in (base.parent, live, active_pointer.parent):
        need(not inside_physical(parent, protected), f"output parent belongs to an input/active directory: {protected}")
    need(disjoint(base, live) and not inside_physical(base, live) and not inside_physical(live, base),
         "will not copy the current user's running tree")
    need(not Path(output).is_symlink(), "output must not be a symlink")
    new_sha, _, factory_body = regular(factory, data=True)
    need(new_sha == pins.new, "candidate factory SHA-256 mismatch")
    need(regular(node)[0] == node_sha256, "wrong pinned Node bytes")
    need(regular(verifier)[0] == pins.verifier, "wrong pinned closure verifier bytes")
    for item in (base / FACTORY, *(base.parent / p for p in PATCHES)):
        physical(item)
    before, before_modes = product_map(base.parent)
    need(sha(canonical_json(before)) == baseline_tree_sha256, "baseline full-tree pin mismatch")
    need(before[KEY][0] == "file" and before[KEY][2] == pins.old, "baseline factory SHA-256 mismatch")
    expected = before.copy()
    expected[KEY] = ["file", before[KEY][1], pins.new]
    need(pins.new != pins.old, "pins must identify exactly one real change")
    new_tree = sha(canonical_json(expected))

    output.mkdir(mode=0o700)    # exclusive; no reuse, no deletion of an existing directory.
    out_id = output.lstat()
    def own_output():
        current = output.lstat()
        need(stat.S_ISDIR(current.st_mode) and (out_id.st_dev, out_id.st_ino) == (current.st_dev, current.st_ino)
             and output.resolve(strict=True) == output, "new output directory was moved or replaced")
    own_output()
    clone_product(base, output)
    for patch in PATCHES:
        shutil.copy2(base.parent / patch, output / patch, follow_symlinks=False)
    own_output()
    replace_factory(output / "product", factory_body, pins.old)

    actual, modes = product_map(output)
    need(actual == expected and modes == before_modes, "candidate contains an unexpected byte, link or mode change")
    closure = exact_closure(output, node, verifier, pins.verifier, expected_closure)

    manifest = {
        "schemaVersion": 1, "kind": "PAIR Web runtime-only isolated candidate",
        "baselineTreeSha256": baseline_tree_sha256, "candidateTreeSha256": new_tree,
        "pathCount": len(expected), "changed": {KEY: {"before": before[KEY], "after": expected[KEY]}},
        "factorySha256": pins.new, "closureVerifierSha256": pins.verifier, "nodeSha256": node_sha256,
        "disposition": "isolated candidate only; not switched or signed",
    }
    own_output()
    manifest_sha = write_receipt(output, "manifest.json", manifest)
    closure_sha = write_receipt(output, "closure.json", closure)
    # Re-fold both trees and receipt files after running verifier and staging receipts;
    # only then commit the outside-of-product proof marker.
    after_baseline, after_modes = product_map(base.parent)
    need(after_baseline == before and after_modes == before_modes, "baseline changed during assembly")
    final, final_modes = product_map(output)
    need(final == expected and final_modes == before_modes, "candidate changed during closure/receipt generation")
    need(regular(output / "manifest.json")[0] == manifest_sha and regular(output / "closure.json")[0] == closure_sha,
         "outside receipt changed after writing")
    need(regular(factory)[0] == pins.new and regular(node)[0] == node_sha256
         and regular(verifier)[0] == pins.verifier, "approved input changed during assembly")
    need(pointer_state(active_pointer) == old_pointer, "active pointer changed; keep the staged tree unverified")
    own_output()
    need({p.name for p in output.iterdir()} == {"product", *PATCHES, "manifest.json", "closure.json"},
         "unexpected file outside the candidate product")
    verified = {
        "schemaVersion": 1, "status": "verified isolated Web candidate", "factorySha256": pins.new,
        "baselineTreeSha256": baseline_tree_sha256, "candidateTreeSha256": new_tree, "manifestSha256": manifest_sha,
        "closureSha256": closure_sha, "activePointerUnchanged": True, "launched": False, "signed": False,
    }
    marker(output, verified)
    return verified

def args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True, help="physical approved older product root")
    parser.add_argument("--candidate-factory", type=Path, required=True, help="compiled isolated factory; pinned in this script")
    parser.add_argument("--output", type=Path, required=True, help="nonexistent destination under a physical directory")
    parser.add_argument("--node", type=Path, required=True)
    parser.add_argument("--node-sha256", required=True, help="separately reviewed digest for the pinned Node executable")
    parser.add_argument("--verifier", type=Path, required=True, help="reviewed verify-owned-runtime.mjs; pinned in this script")
    parser.add_argument("--active-pointer", type=Path, required=True, help="existing active symlink; observed only")
    parser.add_argument("--baseline-tree-sha256", required=True,
                        help="independently approved legacy full-tree digest, including both sidecars")
    return parser.parse_args()

if __name__ == "__main__":
    try:
        print(canonical_json(assemble(**vars(args()))).decode())
    except (Rejected, OSError, ValueError, subprocess.SubprocessError) as exc:
        sys.exit(f"PAIR Web candidate rejected: {exc}. Use only a candidate that received verified.json.")
