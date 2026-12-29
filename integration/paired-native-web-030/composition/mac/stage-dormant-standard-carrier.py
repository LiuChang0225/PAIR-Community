#!/usr/bin/env python3
"""Stage the verified Mac PAIR 0.3 carrier and dormant Standard owner; no launch/admission."""
from __future__ import annotations

import argparse
import ctypes
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import types

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
HELPER = HERE / "assemble_pair_web_reference.py"
HELPER_SHA = "1bd36af38b27904b6d5018e76fd7f141c9d979a8890ecf4dd1ea1beb12161b19"
CHECK = HERE / "check-standard-owner-carrier.mjs"
SOURCE = "4e16e6e44a89eb4f45983328c3f8857872d846d2"
WEB_RECEIPTS = {
    "manifest.json": "a37d8dd31e424d953246d1153a72985a3c43b11697da3dbe222e58901cf9ac42",
    "verified.json": "c7af2bc8f44952f50662ca22e8f8d217d8bf68e34464f5aaacfd3f819a9bcb5e",
    "inventory.json": "c71900bb208fb0d065cb824a0034c266d2b92879932f38374b71799aef24edf7",
    "closure.json": "fa52b25ca77258f25a5806fec739b68cd60d010e7028f3c9fe0013b3812d2335",
}
WEB_TREE = "eff548d7c58a1a9d18601dfb276949041fe729df735ca76b3ce6614d79644082"
WEB_COUNT = 77004
ROOT_PACKAGE = "3b82ff3af29ff1745456fd2cc3e66ebf95d7c98fc9600682ec568e800ff40188"
OWNER_RECEIPTS = {
    "inventory.json": "e62f0a4b93048b63059d70d22f203690d5f1a1b66064bccc545b0a71f1b99e92",
    "verified.json": "df4bcace3524711a8a7c8f0f1e53d981accbd51fe007128e6fe6c1ebb69aad29",
}
OWNER_DIR = "native-standard-owner-host"
ENTRY = "dist/host/host/standard-091-production-native-profile.js"
NODE = "ba7073582822078d8c90bca3facacc46690bc5366fab4b815aeef9148cd6e854"
VERIFIER = "34c0c70b1254b47c437ca00dc7222370300dc6553f63f391658fa7fa59cdba2a"
PACKAGE = "packages/pair-kb-standard"
PACKAGE_ROW = {"path": PACKAGE, "name": "@pair/kb-standard", "version": "0.1.0"}
LINK = "node_modules/@pair/kb-standard"
LINK_TARGET = "../../" + PACKAGE
PATCH = "pair-overlays/30-knowledge.patch.yml"
PACKAGE_INVENTORY = "package-inventory.json"
DEFAULT_PATCHES = ("pair-overlays/10-engineering.patch.yml", "pair-overlays/20-meeting.patch.yml")
SOURCE_PINS = {
    PACKAGE + "/README.md": "e62742e7f13c9097b560cbd56dac4d5e915890f120b59ee0155784f1fd094b94",
    PACKAGE + "/client.js": "45208ab76f8f8225202ab8eb71a05d99c2276c351d8cc8d86074cb6699f2b959",
    PACKAGE + "/cordis.mjs": "48c3ef65e68e92b4d4a1807e4a3d8b3663a7115fbc460c0a2401ff9efacdd93e",
    PACKAGE + "/package.json": "80d1eb7f843bc7ff602fd29cb40a78c410ec126dff0b09308e4e2e9876440a5f",
    PACKAGE + "/standard-documents.d.mts": "149e9d9dbf89efea0085beecfebb82b8628dd44e88e6a7759de209df8ac26b98",
    PACKAGE + "/standard-documents.mjs": "c83e741c3a5d60089508fd43e3da0bef11329b5a009dc3696337116330b540b8",
    PATCH: "c8fa3fb530bef0e4c39007590eb2f0ba96eaf3dda9e672fa740b4852b45ee3b8",
}
IMPORT_PROOF = {
    "nativeInstallScopeResolved": True,
    "samePhysicalCordisModule": True,
    "existingCordisAndWebServer": True,
    "clientExportResolved": True,
    "noOwnerNoEffects": True,
    "ownerEntryImportInert": True,
}


def load_reference():
    import hashlib
    with os.fdopen(os.open(HELPER, os.O_RDONLY | os.O_NOFOLLOW), "rb") as stream:
        data = stream.read(262144)
    if hashlib.sha256(data).hexdigest() != HELPER_SHA:
        raise ValueError("reviewed Web assembly helper changed")
    module = types.ModuleType("_pair_dormant_carrier_reference")
    module.__file__ = str(HELPER)
    sys.modules[module.__name__] = module
    exec(compile(data, str(HELPER), "exec"), module.__dict__)
    return module


def pinned(a, path, digest, *, data=False):
    a.physical(path)
    actual, info, body = a.regular(path, data=data)
    a.need(actual == digest, f"reviewed bytes do not match: {path.name}")
    return info, body


def read_source(a):
    package = REPO / PACKAGE
    a.physical(package, directory=True)
    a.need({path.name for path in package.iterdir()} ==
           {Path(rel).name for rel in SOURCE_PINS if rel.startswith(PACKAGE + "/")},
           "Standard addon contains unreviewed files/dependencies")
    src = {rel: pinned(a, REPO / rel, digest, data=True)[1] for rel, digest in SOURCE_PINS.items()}
    meta = a.json.loads(src[PACKAGE + "/package.json"])
    a.need(meta["name"] == PACKAGE_ROW["name"] and meta["version"] == PACKAGE_ROW["version"]
           and meta["exports"]["."] == meta["exports"]["./cordis"] == "./cordis.mjs"
           and meta["peerDependencies"] == {"@deepseek-ai/cordis": "4.2.0-alpha.4",
                                             "@deepseek-ai/dsh-host-webserver": "0.3.0-alpha.1"}
           and not any(k in meta for k in ("dependencies", "optionalDependencies", "bundledDependencies")),
           "Standard package identity, exports or native peers drifted")
    return src


def read_web(a, carrier):
    contents = {rel: pinned(a, carrier / rel, digest, data=rel != "inventory.json")[1]
                for rel, digest in WEB_RECEIPTS.items()}
    m, v = (a.json.loads(contents[name]) for name in ("manifest.json", "verified.json"))
    a.need(m["effectiveFeatureOverlayFiles"] == list(DEFAULT_PATCHES)
           and v["manifestSha256"] == WEB_RECEIPTS["manifest.json"]
           and m["inventorySha256"] == v["inventorySha256"] == WEB_RECEIPTS["inventory.json"]
           and m["closureSha256"] == v["closureSha256"] == WEB_RECEIPTS["closure.json"]
           and m["candidateTreeSha256"] == v["candidateTreeSha256"] == WEB_TREE
           and m["candidatePathCount"] == v["candidatePathCount"] == WEB_COUNT
           and m["nodeExecutableSha256"] == NODE
           and all(v[prop] is False for prop in ("launched", "signed", "switched"))
           and a.json.loads(contents["closure.json"]) == a.CLOSURE,
           "Web carrier release lineage differs")
    entries, modes = a.product_map(carrier)
    a.need(len(entries) == WEB_COUNT and a.sha(a.canonical_json(entries)) == WEB_TREE
           and a.sha(a.receipt_bytes({"entries": entries, "modes": modes})) == WEB_RECEIPTS["inventory.json"],
           "Web carrier bytes or physical modes differ from the approved inventory")
    overlays = a.physical(carrier/"product/pair-overlays", directory=True)
    a.need(sorted(f"pair-overlays/{path.name}" for path in overlays.iterdir()) == list(DEFAULT_PATCHES),
           "ordinary Web carrier already contains an unexpected overlay")
    return entries, modes


def owner_tree(a, root):
    a.need(stat.S_IMODE(a.physical(root, directory=True).lstat().st_mode) == 0o555,
           "owner payload root must remain sealed read-only")
    result = {}
    def walk(directory):
        initial = directory.lstat()
        for path in sorted(directory.iterdir()):
            rel = path.relative_to(root).as_posix()
            info = path.lstat()
            mode = stat.S_IMODE(info.st_mode)
            if stat.S_ISDIR(info.st_mode):
                a.need(mode == 0o555, "owner directory mode differs")
                result[rel] = ["directory", mode]
                walk(path)
            else:
                sha, same, _ = a.regular(path)
                a.need(mode == (0o555 if path.suffix == ".node" else 0o444)
                       and a.file_id(same) == a.file_id(info), "owner file mode or identity differs")
                result[rel] = ["file", mode, info.st_size, sha]
        a.need(a.file_id(directory.lstat()) == a.file_id(initial), "owner staging raced another writer")
    walk(root)
    return result


def read_owner(a, root):
    for rel, digest in OWNER_RECEIPTS.items():
        pinned(a, root / rel, digest)
    tree = owner_tree(a, root / "payload")
    a.need(ENTRY in tree
           and a.sha(a.receipt_bytes(tree)) == OWNER_RECEIPTS["inventory.json"],
           "owner files differ from the independently verified payload")
    return tree


def write_file(a, path, body, mode):
    a.physical(path.parent, directory=True)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as fd:
        fd.write(body)
        os.fchmod(fd.fileno(), mode)
        fd.flush()
        os.fsync(fd.fileno())


def declare_install_dependency(a, body):
    # DSH 741a7ae profile.ts:341–395 only discovers install packages by
    # traversing dependency names from the real root package.json. Node's
    # ordinary createRequire() can see a loose link even when Cordis cannot.
    old = a.json.loads(body)
    name, version = PACKAGE_ROW["name"], PACKAGE_ROW["version"]
    a.need(a.sha(body) == ROOT_PACKAGE and old["name"] == "@pair/agent-runtime"
           and old["version"] == "0.3.0-alpha.1"
           and not any(name in old.get(field, {}) for field in
                       ("dependencies", "peerDependencies", "optionalDependencies", "devDependencies")),
           "reviewed install root or dormant dependency absence differs")
    tail = b'    "@pair/llm-provider": "0.3.0-rc.6"\n  },\n  "exports": {'
    replacement = b'    "@pair/llm-provider": "0.3.0-rc.6",\n    "@pair/kb-standard": "0.1.0"\n  },\n  "exports": {'
    a.need(body.count(tail) == 1, "reviewed install root insertion anchor changed")
    changed = body.replace(tail, replacement, 1)
    expected = {**old, "dependencies": {**old["dependencies"], name: version}}
    a.need(a.json.loads(changed) == expected, "only one installed package declaration is allowed")
    return changed


def replace_copied_file(a, path, before, mode, transform):
    a.physical(path)
    digest, info, body = a.regular(path, data=True)
    a.need(before == ["file", 0, digest] and stat.S_IMODE(info.st_mode) == mode and info.st_nlink == 1,
           "copied runtime metadata differs")
    changed = transform(body)
    temp = path.with_name("." + path.name + ".pair-standard-install.new")
    write_file(a, temp, changed, mode)
    a.need(a.file_id(path.lstat()) == a.file_id(info), "runtime metadata changed before replacement")
    temp.replace(path)  # only a file in the private clone; input inode is never written
    return ["file", 0, a.sha(changed)]


def add_package(a, product, src, before, modes):
    prefix = "product/"
    expected, expected_modes = dict(before), dict(modes)
    added = {prefix + PACKAGE: (["dir"], 0o755), prefix + LINK: (["link", LINK_TARGET], None)}
    added.update({prefix + rel: (["file", 0, SOURCE_PINS[rel]], 0o644) for rel in src})
    a.need(not before.keys() & added.keys() and not any(os.path.lexists(product / key[len(prefix):]) for key in added),
           "Standard package, root link or dormant manifest was not absent")
    for dirpath in ("packages", "node_modules/@pair", "pair-overlays"):
        a.physical(product / dirpath, directory=True)
    (product / PACKAGE).mkdir(mode=0o755)
    (product / PACKAGE).chmod(0o755)
    for rel, body in src.items():
        write_file(a, product / rel, body, 0o644)
    (product / LINK).symlink_to(LINK_TARGET, target_is_directory=True)

    def extend_inventory(body):
        rows = a.json.loads(body)
        a.need(isinstance(rows, list) and len(rows) == a.CLOSURE["inventory"]
               and not any(row.get("path") == PACKAGE or row.get("name") == PACKAGE_ROW["name"] for row in rows),
               "physical package inventory did not match the reviewed carrier")
        return a.receipt_bytes([*rows, PACKAGE_ROW])

    # Both the physical package inventory and the real install dependency
    # graph describe this existing built layout. No npm install/lock, profile
    # alias, global lookup, or a second Cordis/WebServer runtime is added.
    delta = {}
    for name, transform in (("package.json", lambda body: declare_install_dependency(a, body)),
                            (PACKAGE_INVENTORY, extend_inventory)):
        key = prefix + name
        expected[key] = replace_copied_file(a, product / name, before[key], modes[key], transform)
        delta[key] = {"before": before[key], "after": expected[key]}
    for key, (kind, md) in added.items():
        expected[key] = kind
        expected_modes[key] = md if md is not None else stat.S_IMODE((product / LINK).lstat().st_mode)
    delta.update({key: {"before": None, "after": kind} for key, (kind, _) in added.items()})
    return expected, expected_modes, delta


def no_app(path):
    return not any(part.casefold().endswith(".app") for part in path.parts)


def publish(stage, out):
    # Same exclusive directory publish as the reviewed Mac host builder.
    rename = ctypes.CDLL(None, use_errno=True).renamex_np
    rename.argtypes, rename.restype = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint), ctypes.c_int
    if rename(os.fsencode(stage), os.fsencode(out), 0x00000004) != 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def assemble(a, args):
    web = a.physical(args.web_carrier, directory=True)
    owner = a.physical(args.owner_host, directory=True)
    parent = a.physical(args.out.parent, directory=True)
    out = parent / args.out.name
    pointer = a.pointer_state(args.active_pointer)
    live = pointer[2]
    a.need(out == args.out and not os.path.lexists(out) and all(no_app(p) for p in (web, owner, out)),
           "stage into a new absolute path outside any app")
    for path in (web, owner):
        a.need(a.disjoint(path, live) and not a.inside_physical(path, live)
               and not a.inside_physical(live, path) and a.disjoint(path, out),
               "refusing a live/destination input")
    for protect in (web, owner, live, args.active_pointer.parent):
        a.need(a.disjoint(out, protect) and not a.inside_physical(parent, protect),
               "output would overlap an approved input / current entry")
    node_info, _ = pinned(a, args.node, NODE)
    pinned(a, args.verifier, VERIFIER)
    a.need(node_info.st_mode & 0o111, "pinned Node is not executable")
    a.physical(CHECK)
    check_sha = a.regular(CHECK)[0]
    stager = HERE / "stage-dormant-standard-carrier.py"
    stage_sha = a.regular(a.physical(stager))[0]
    src, owner_bytes = read_source(a), read_owner(a, owner)
    before, modes = read_web(a, web)
    with tempfile.TemporaryDirectory(prefix=".pair-dormant-standard-", dir=parent) as dirname:
        stage = Path(dirname)
        a.clone_product(web / "product", stage)
        for rel in a.PATCHES:
            shutil.copy2(web / rel, stage / rel, follow_symlinks=False)
        shutil.copytree(owner / "payload", stage / OWNER_DIR, symlinks=True)
        expected, expected_modes, delta = add_package(a, stage/"product", src, before, modes)
        closure = a.exact_closure(stage, args.node, args.verifier, VERIFIER, {
            **a.CLOSURE, "inventory": a.CLOSURE["inventory"] + 1,
            "internalRelativeLinks": a.CLOSURE["internalRelativeLinks"] + 1,
        })
        proof = subprocess.run([args.node, CHECK, stage/"product", stage/OWNER_DIR], cwd=stage,
                               env={"HOME": str(stage/".no-profile"), "PATH": "/usr/bin:/bin", "LC_ALL": "C"},
                               stdin=subprocess.DEVNULL, capture_output=True, timeout=40, check=False)
        a.need(proof.returncode == 0 and a.json.loads(proof.stdout) == IMPORT_PROOF,
               "physical package/owner inert-import proof failed: " + proof.stderr.decode(errors="replace")[-1500:])
        actual, final_modes = a.product_map(stage)
        a.need(actual == expected and final_modes == expected_modes and len(actual) == WEB_COUNT + len(SOURCE_PINS) + 2
               and owner_tree(a, stage/OWNER_DIR) == owner_bytes,
               "unexpected Web carrier or owner payload delta")
        tree = a.sha(a.canonical_json(actual))
        inv = a.write_receipt(stage, "inventory.json", {"entries": actual, "modes": final_modes})
        clos = a.write_receipt(stage, "closure.json", closure)
        owner_manifest = a.write_receipt(stage, "owner-inventory.json", owner_bytes)
        a.need(owner_manifest == OWNER_RECEIPTS["inventory.json"], "copied owner policy changed")
        manifest = a.write_receipt(stage, "manifest.json", {
            "schemaVersion": 1, "kind": "PAIR 0.3 Mac dormant Standard preassembly",
            "sourceInputRevision": SOURCE, "sourceFiles": SOURCE_PINS,
            "webInputReceipts": WEB_RECEIPTS, "ownerInputReceipts": OWNER_RECEIPTS,
            "productTreeSha256": tree, "productPathCount": len(actual), "productDelta": delta,
            "effectiveFeatureOverlayFiles": list(DEFAULT_PATCHES), "dormantKnowledgeOverlay": PATCH,
            "nativeOwnerEntry": OWNER_DIR + "/" + ENTRY, "ownerInventorySha256": owner_manifest,
            "productInventorySha256": inv, "closureSha256": clos, "checkSourceSha256": check_sha, "stagerSourceSha256": stage_sha,
            "nodeSha256": NODE, "closureVerifierSha256": VERIFIER,
            "releaseAdmission": False, "started": False, "signed": False,
        })
        a.need(read_web(a, web) == (before, modes) and read_owner(a, owner) == owner_bytes
               and read_source(a) == src and a.regular(CHECK)[0] == check_sha and a.regular(stager)[0] == stage_sha
               and a.pointer_state(args.active_pointer) == pointer,
               "an approved input or the active pointer changed during staging")
        pinned(a, args.node, NODE)
        pinned(a, args.verifier, VERIFIER)
        result = {
            "schemaVersion": 1, "kind": "pair-native030-dormant-standard-staging-input",
            "manifestSha256": manifest, "productTreeSha256": tree, "productPathCount": len(actual),
            "ownerInventorySha256": owner_manifest, "importProbe": IMPORT_PROOF,
            "activePointerUnchanged": True, "launched": False, "switched": False,
            "signed": False, "releaseAdmission": False,
        }
        a.marker(stage, result)
        a.need({p.name for p in stage.iterdir()} == {
            "product", *a.PATCHES, OWNER_DIR, "inventory.json", "owner-inventory.json",
            "closure.json", "manifest.json", "verified.json"}, "unexpected staging entry")
        publish(stage, out)
        return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("web-carrier", "owner-host", "node", "verifier", "active-pointer", "out"):
        p.add_argument("--" + name, type=Path, required=True)
    args = p.parse_args()
    if sys.platform != "darwin":
        p.exit(1, "Use the standalone unit checks on other platforms. This Mac layer must be staged on Mac.\n")
    os.umask(0o022)
    a = load_reference()
    try:
        out = assemble(a, args)
    except (OSError, ValueError, RuntimeError, KeyError, subprocess.SubprocessError) as exc:
        p.exit(1, "PAIR dormant Standard stage rejected: " + str(exc) + "\n")
    print(a.canonical_json(out).decode())


if __name__ == "__main__":
    main()
