#!/usr/bin/env python3
"""Assemble and attest one disposable PAIR 0.3 Mac Web product; never start or switch it."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import types

HERE = Path(__file__).resolve().parent
HELPER = HERE / "assemble_pair_web_reference.py"
HELPER_SHA = "1bd36af38b27904b6d5018e76fd7f141c9d979a8890ecf4dd1ea1beb12161b19"
LOCK = HERE / "compose-web.lock.json"
LOCK_SHA = "04390a74a22905d6dcb34d76076e2d91a45193a30183f7a06b81f8ade786fc3e"
GO_PROOF = "pair-settings-go-test-0692-proof.json"
SAVE_PROOF = "pair-settings-0692-save-mirror-proof.json"
GO_MEMBERS = {"loader/client.js", GO_PROOF, "host/provider-account-remotes.mjs",
              "host/provider-account-wire.mjs", "host/provider-connection-check.mjs",
              "react/index.mjs", "react/index.css", "react/index.d.ts", "react/styles.d.ts",
              "react/THIRD-PARTY-NOTICES.txt"}
SAVE_MEMBERS = {"loader/client.js", SAVE_PROOF}
SETTINGS = "packages/0692-dsh-client-ui-settings-models/lib/client.js"
BRAND_CLIENT = "packages/0804-dsh-pair-brand/lib/client.js"
PROVIDER = "packages/pair-llm-provider/"
NEW_PROBE = PROVIDER + "provider-connection-check.mjs"
HOST = {
    PROVIDER + "provider-account-remotes.mjs": ("host/provider-account-remotes.mjs", "goRemotesSha256"),
    PROVIDER + "provider-account-wire.mjs": ("host/provider-account-wire.mjs", "goWireSha256"),
    PROVIDER + "provider-connection-check.mjs": ("host/provider-connection-check.mjs", "goProbeSha256"),
}
ARCHIVE_LIMIT = 8 * 1024 * 1024
MAX_ARCHIVE_FILES = 10
MAX_MEMBER_BYTES = 2 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def load_helper():
    with os.fdopen(os.open(HELPER, os.O_RDONLY | os.O_NOFOLLOW), "rb") as stream:
        data = stream.read(262144)
    require(hashlib.sha256(data).hexdigest() == HELPER_SHA, "assembly helper byte pin mismatch")
    module = types.ModuleType("_pair_reviewed_web_assembly_reference")
    module.__file__ = str(HELPER)
    sys.modules[module.__name__] = module
    exec(compile(data, str(HELPER), "exec"), module.__dict__)  # restricted to the exact reviewed helper
    return module


def json_object(body):
    def unique(items):
        result = {}
        for k, v in items:
            require(k not in result, f"duplicate JSON field {k}")
            result[k] = v
        return result
    def no_nonfinite(value):
        raise ValueError(f"non-finite JSON value {value}")
    value = json.loads(body, object_pairs_hook=unique, parse_constant=no_nonfinite)
    require(isinstance(value, dict), "expected a JSON object")
    return value


def pinned(a, path, digest, *, limit=None):
    a.require_sha(digest)
    a.physical(path)
    if limit is not None:
        require(0 < path.stat().st_size <= limit, f"invalid input size: {path.name}")
    value, info, body = a.regular(path, data=(limit is not None))
    require(value == digest, f"approved SHA mismatch: {path.name}")
    return info, body


def file_hash(a, path, digest):
    pinned(a, path, digest)


def parse_archive(a, path, expected_sha, allowed):
    _, body = pinned(a, path, expected_sha, limit=ARCHIVE_LIMIT)
    output = {}
    with tarfile.open(fileobj=io.BytesIO(body), mode="r:gz") as tf:
        for item in tf:
            require(item.name in allowed and item.name not in output, "unexpected or duplicate provider archive member")
            require(item.isfile() and not item.sparse and 0 < item.size <= MAX_MEMBER_BYTES,
                    "partner archive contains a non-regular or invalid-size member")
            require(len(output) < MAX_ARCHIVE_FILES, "too many archive members")
            data = tf.extractfile(item).read(MAX_MEMBER_BYTES + 1)  # bytes only, never extract into the filesystem
            require(len(data) == item.size, "truncated provider overlay member")
            output[item.name] = data
    require(set(output) == allowed, "missing approved provider archive members")
    return output


def read_provider_overlay(a, plan, go, save):
    p = plan["provider"]
    go_files = parse_archive(a, go, p["goArchiveSha256"], GO_MEMBERS)
    saved = parse_archive(a, save, p["saveArchiveSha256"], SAVE_MEMBERS)
    proof_pins = [(go_files[GO_PROOF], p["goProofSha256"]), (saved[SAVE_PROOF], p["saveProofSha256"])]
    for body, digest in proof_pins:
        require(a.sha(body) == digest, "provider build proof SHA mismatch")
    go_proof = json_object(proof_pins[0][0])
    save_proof = json_object(proof_pins[1][0])
    native = plan["baseline"]["providerNativeDshSha256"]
    good_go_loader = p["goLoaderSha256"]
    require(go_proof.get("nativeModule") == "@deepseek-ai/dsh-client-ui-settings-models"
            and go_proof.get("version") == "0.3.0-alpha.1"
            and go_proof.get("nativeExports") == "./lib/client.js"
            and go_proof["artifacts"]["host/native-dsh.mjs"]["sha256"] == native,
            "Go-build proof is for a different native client or Provider")
    require(a.sha(go_files["loader/client.js"]) == good_go_loader
            and go_proof["artifacts"]["loader/client.js"]["sha256"] == good_go_loader,
            "Go loader proof mismatch")
    require(save_proof.get("module") == go_proof["nativeModule"]
            and save_proof.get("version") == go_proof["version"]
            and save_proof.get("target") == go_proof["nativeExports"]
            and save_proof.get("priorLoader") == good_go_loader
            and save_proof.get("loader") == p["saveLoaderSha256"]
            and save_proof.get("runtimeUnchanged") == native
            and type(save_proof.get("activeHostFilesChanged")) is int and save_proof["activeHostFilesChanged"] == 0,
            "Save mirror does not descend from the reviewed Go loader")
    require(a.sha(saved["loader/client.js"]) == p["saveLoaderSha256"], "Save mirror loader SHA mismatch")
    overlay = {SETTINGS: saved["loader/client.js"]}
    for rel, (archive_name, pk) in HOST.items():
        data = go_files[archive_name]
        require(a.sha(data) == p[pk] == go_proof["artifacts"][archive_name]["sha256"], "Go Probe host proof mismatch")
        overlay[rel] = data
    return overlay


def verify_brand_lineage(a, container, plan):
    b = plan["baseline"]
    files = {"brand-manifest.json": b["brandManifestSha256"], "brand-closure.json": b["brandClosureSha256"],
             "brand-verified.json": b["brandVerifiedSha256"]}
    records = {}
    for name, digest in files.items():
        _, body = pinned(a, container / name, digest, limit=131072)
        records[name] = json_object(body)
        require(a.receipt_bytes(records[name]) == body, f"invalid canonical donor receipt {name}")
    result = records["brand-verified.json"]
    manifest = records["brand-manifest.json"]
    require(result["candidateTreeSha256"] == manifest["candidateTreeSha256"] == b["treeSha256"]
            and result["brandManifestSha256"] == b["brandManifestSha256"]
            and result["brandClosureSha256"] == b["brandClosureSha256"]
            and manifest["candidatePathCount"] == b["pathCount"]
            and manifest["runtimeFactorySha256"] == b["factorySha256"]
            and result["launched"] is False and result["signed"] is False,
            "Brand donor hash chain mismatch")
    require(a.canonical_json(records["brand-closure.json"]) == a.canonical_json(a.CLOSURE),
            "Brand donor runtime closure mismatch")
    return files


def describe_features(a, product, plan):
    items = []
    for relative, canonical, version, digest in plan["packages"]:
        _, body = pinned(a, product / relative, digest, limit=131072)
        package = json_object(body)
        require(package["name"] == canonical and package["version"] == version, "product package identity mismatch")
        if relative == "package.json":
            require(package["bin"] == {"pair": "./lib/bin.js"}, "not the PAIR CLI package")
        items.append({"name": canonical, "version": version, "manifest": relative, "sha256": digest})
    expected_order = [name for name, _ in plan["ordinals"]]
    overlay_root = a.physical(product / "pair-overlays", directory=True)
    require([p.relative_to(product).as_posix() for p in sorted(overlay_root.iterdir())] == expected_order,
            "unexpected product overlay (Standard is pending unless separately approved)")
    for name, digest in plan["ordinals"]:
        file_hash(a, product / name, digest)
    b = plan["baseline"]
    for name, digest in [(a.FACTORY, b["factorySha256"]),
                         (BRAND_CLIENT, b["brandClientSha256"]), (BRAND_CLIENT + ".map", b["brandMapSha256"]),
                         (PROVIDER + "native-dsh.mjs", b["providerNativeDshSha256"])]:
        file_hash(a, product / name, digest)
    a.physical(product / "lib/bin.js")
    return items


def admitted_delta(a, plan, before, modes, overlays):
    policy = plan["providerNativeInstall"]
    do_replace = policy["replaceOldSha256"]
    addition = policy["add"]
    mode = policy["mode"]
    require(mode == 0o644 and set(do_replace) == {SETTINGS, *HOST} - {NEW_PROBE}, "unreviewed replacement slots or mode")
    require(addition["path"] == NEW_PROBE and addition["sha256"] == plan["provider"]["goProbeSha256"],
            "unreviewed native addition slot or digest")
    require(set(overlays) == set(do_replace) | {NEW_PROBE}, "unexpected provider overlay paths")
    expected, expected_modes, delta = dict(before), dict(modes), {}
    for rel, body in overlays.items():
        key = "product/" + rel
        digest = a.sha(body)
        after = ["file", 0, digest]
        if rel == NEW_PROBE:
            require(key not in before and key not in modes, "approved new Provider probe was not absent from baseline")
            require(digest == addition["sha256"], "new Provider probe bytes are not reviewed")
            old = None
            operation = "add"
            expected_modes[key] = mode
        else:
            old = before.get(key)
            require(old == ["file", 0, do_replace[rel]] and modes.get(key) == mode,
                    f"reviewed replacement baseline bytes or mode mismatch: {rel}")
            require(digest != old[2], "expected a real reviewed overlay replacement")
            operation = "replace"
        expected[key] = after
        delta[key] = {"operation": operation, "before": old, "after": after}
    require(len(expected) == len(before) + 1 and len(expected_modes) == len(modes) + 1,
            "expected exactly one additional regular file")
    return expected, expected_modes, delta


def put_owned_module(a, target, data, mutation, mode):
    a.physical(target.parent, directory=True)
    previous = None
    if mutation["operation"] == "add":
        require(mutation["before"] is None and not os.path.lexists(target), "approved addition must not overwrite")
    else:
        a.physical(target)
        old_sha, previous, _ = a.regular(target)
        require(old_sha == mutation["before"][2] and previous.st_nlink == 1 and stat.S_IMODE(previous.st_mode) == mode,
                "unapproved or shared replacement destination")
    require(a.sha(data) == mutation["after"][2], "overlay bytes changed during staging")
    fd, temp = tempfile.mkstemp(prefix=".pair-web-overlay-", dir=target.parent)
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(data)
            os.fchmod(out.fileno(), mode)
            out.flush()
            os.fsync(out.fileno())
        if previous is None:
            os.link(temp, target, follow_symlinks=False)  # exclusive creation; never replace a racing entry
        else:
            require(a.file_id(target.lstat()) == a.file_id(previous), "overlay destination changed during staging")
            os.replace(temp, target)
    finally:
        if os.path.lexists(temp):
            os.unlink(temp)
    digest, status, _ = a.regular(target)
    require(digest == mutation["after"][2] and status.st_nlink == 1 and stat.S_IMODE(status.st_mode) == mode,
            "staged module ownership, bytes or mode mismatch")


def assemble(a, values, plan, lock_sha, overlays):
    base = a.physical(values.baseline, directory=True)
    require(base.name == "product", "baseline must be the sealed donor product folder")
    node, verifier = a.physical(values.node), a.physical(values.verifier)
    observed_pointer = a.pointer_state(values.active_pointer)
    live = observed_pointer[2]
    out = values.output
    parent = a.physical(out.parent, directory=True)
    require(out.is_absolute() and out == parent / out.name and not os.path.lexists(out), "output must be new")
    inputs = (base.parent, live, values.active_pointer.parent, values.go_archive, values.save_archive, node, verifier, LOCK, HELPER)
    for protected in inputs:
        require(a.disjoint(out, protected), "output overlaps an approved input or active tree")
    for forbidden in (base.parent, live, values.active_pointer.parent):
        require(not a.inside_physical(parent, forbidden), "output parent is inside an input/active tree")
    require(a.disjoint(base, live) and not a.inside_physical(base, live) and not a.inside_physical(live, base),
            "refusing to stage from the active product")
    for protected in (values.go_archive, values.save_archive, node, verifier):
        require(not a.inside_physical(protected, live), "refusing a live input")
    b, prov = plan["baseline"], plan["provider"]
    must_keep = {node: b["nodeSha256"], verifier: b["closureVerifierSha256"], LOCK: lock_sha,
                 HELPER: HELPER_SHA, values.go_archive: prov["goArchiveSha256"], values.save_archive: prov["saveArchiveSha256"]}
    must_keep.update({base.parent / name: digest for name, digest in verify_brand_lineage(a, base.parent, plan).items()})
    for path, digest in must_keep.items():
        file_hash(a, path, digest)
    components = describe_features(a, base, plan)
    before, modes = a.product_map(base.parent)
    require(len(before) == b["pathCount"] and a.sha(a.canonical_json(before)) == b["treeSha256"],
            "approved Brand baseline full-tree SHA mismatch")
    require(before["product/" + SETTINGS] == ["file", 0, b["oldSettingsClientSha256"]], "native settings baseline drift")
    expected, expected_modes, delta = admitted_delta(a, plan, before, modes, overlays)
    require(len(expected) == plan["providerNativeInstall"]["finalPathCount"],
            "candidate total path count is not the reviewed baseline plus one")

    out.mkdir(mode=0o700)  # new untouched target; no cleanup of pre-existing trees on failure
    initial = out.lstat()
    def own():
        st = out.lstat()
        require((st.st_dev, st.st_ino) == (initial.st_dev, initial.st_ino)
                and stat.S_ISDIR(st.st_mode) and out.resolve(strict=True) == out, "new output root moved or replaced")
    own()
    a.clone_product(base, out)
    for sidecar in a.PATCHES:
        shutil.copy2(base.parent / sidecar, out / sidecar, follow_symlinks=False)
    own()
    for rel, body in overlays.items():
        put_owned_module(a, out / "product" / rel, body, delta["product/" + rel],
                         plan["providerNativeInstall"]["mode"])

    closure = a.exact_closure(out, node, verifier, b["closureVerifierSha256"], a.CLOSURE)
    actual, final_modes = a.product_map(out)
    require(actual == expected and final_modes == expected_modes, "candidate contains an unexplained byte, link, or mode change")
    require(describe_features(a, out / "product", plan) == components, "product components changed")
    own()
    candidate_sha = a.sha(a.canonical_json(expected))
    inventory_sha = a.write_receipt(out, "inventory.json", {"entries": actual, "modes": final_modes})
    closure_sha = a.write_receipt(out, "closure.json", closure)
    manifest = {
       "schemaVersion": 1, "kind": "PAIR 0.3 Mac native Web product assembly candidate",
       "product": plan["product"], "sourceBranchBase": plan["repositoryBase"], "upstreamDsh": plan["upstreamDsh"],
       "compositionLockSha256": lock_sha, "baselineReceipts": {
           "treeSha256": b["treeSha256"], "brandVerifiedSha256": b["brandVerifiedSha256"],
           "brandManifestSha256": b["brandManifestSha256"], "brandClosureSha256": b["brandClosureSha256"]},
       "candidateTreeSha256": candidate_sha, "candidatePathCount": len(actual),
       "productPackages": components, "effectiveFeatureOverlayFiles": [name for name, _ in plan["ordinals"]],
       "changed": delta, "factorySha256": b["factorySha256"], "nativeDshProviderUnchangedSha256": b["providerNativeDshSha256"],
       "overlayEvidence": {"goArchiveSha256": prov["goArchiveSha256"], "goProofSha256": prov["goProofSha256"],
                           "saveArchiveSha256": prov["saveArchiveSha256"], "saveProofSha256": prov["saveProofSha256"]},
       "closureSha256": closure_sha, "inventorySha256": inventory_sha, "nodeExecutableSha256": b["nodeSha256"],
       "knowledgeBase": "Standard pending: no package activation, owner bridge or user database",
       "disposition": "exact isolated Mac Web assembly only; launch acceptance/signing/publication not performed",
    }
    manifest_sha = a.write_receipt(out, "manifest.json", manifest)
    for path, digest in must_keep.items():
        file_hash(a, path, digest)
    for name, digest in (("manifest.json",manifest_sha),("inventory.json",inventory_sha),("closure.json",closure_sha)):
        file_hash(a, out / name, digest)
    require(a.product_map(base.parent) == (before, modes), "baseline tree changed during assembly")
    require(a.pointer_state(values.active_pointer) == observed_pointer, "active pointer changed during assembly")
    own()
    require(set(p.name for p in out.iterdir()) == {"product", *a.PATCHES, "inventory.json", "manifest.json", "closure.json"},
            "unexpected outside product entry")
    receipt = {"schemaVersion": 1, "kind": manifest["kind"], "status": "verified isolated product assembly",
               "product": manifest["product"], "candidateTreeSha256": candidate_sha, "candidatePathCount": len(actual),
               "inventorySha256": inventory_sha,
               "manifestSha256": manifest_sha, "closureSha256": closure_sha, "factorySha256": b["factorySha256"],
               "activePointerUnchanged": True, "launched": False, "signed": False, "switched": False}
    a.marker(out, receipt)
    return receipt


def run():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("go-archive", "save-archive"):
        p.add_argument("--" + name, required=True, type=Path)
    p.add_argument("--check-inputs", action="store_true", help="verify exact provider artifacts only")
    for name in ("baseline", "node", "verifier", "active-pointer", "output"):
        p.add_argument("--" + name, type=Path)
    values = p.parse_args()
    try:
        a = load_helper()
        lock_sha, _, lock_body = a.regular(LOCK, data=True)
        require(lock_sha == LOCK_SHA, "composition lock differs from the reviewed bytes")
        plan = json_object(lock_body)
        require(plan["schemaVersion"] == 1 and plan["target"] == "mac-native-web-030", "unexpected composition lock type")
        overlays = read_provider_overlay(a, plan, values.go_archive, values.save_archive)
        if values.check_inputs:
            require(not any(getattr(values, k) for k in ("baseline", "node", "verifier", "active_pointer", "output")),
                    "input-only mode never accesses a product")
            result = {"validatedOverlayBytes": {r: a.sha(body) for r, body in overlays.items()},
                      "compositionLockSha256": lock_sha, "assembled": False, "launched": False}
        else:
            require(sys.platform == "darwin", "this sealed composition is for the real Mac; Windows uses its portable lane")
            require(all(getattr(values, k) for k in ("baseline", "node", "verifier", "active_pointer", "output")),
                    "assembly needs all explicit physical input paths and a new output path")
            result = assemble(a, values, plan, lock_sha, overlays)
        print(a.canonical_json(result).decode())
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as exc:
        sys.exit(f"PAIR 0.3 Mac Web assembly rejected: {exc}")

if __name__ == "__main__":
    run()
