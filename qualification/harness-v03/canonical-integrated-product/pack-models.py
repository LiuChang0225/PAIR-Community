#!/usr/bin/env python3
"""Exact current public provider source-only derivation; never import a historical UI archive."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile
import subprocess
import tempfile

VERSION = "0.4.0-alpha.23"
PREVIOUS = "0.4.0-community.2"
PRIOR_PINS = {
    "azure-cli-guided-login.mjs": "3656b39e9064d0ec31dda92e2505af600defaae92bf4bc248cd8dc58f17d0d14",
    "azure-setup-flow.mjs": "afdc602a5f75da06853eeb33a373c55c285a31f1f0d427206481ac2d752fd080",
    "dsh-provider-signin.mjs": "14bc99c0f5cceb26fec5a5ee5ce8005e9453991645526233f42bfca283154c5d",
    "native-azure-setup-bridge.mjs": "d22b19c77d8ec41e427e3a58f5b6a04d1db2406712d2e5a9d63c81bc9b008b90",
    "native-dsh.mjs": "cca9c6f5d2b73da0972fff3634e4906d942d90528298019bed9f0b0c96ecd23f",
    "sdk-text-preview-route.mjs": "0133d57756b34554c26a453d8497439a89275feb375b60505f868cca4a745bb3",
}
PINS = {
    "azure-cli-guided-login.mjs": "3656b39e9064d0ec31dda92e2505af600defaae92bf4bc248cd8dc58f17d0d14",
    "azure-setup-flow.mjs": "afdc602a5f75da06853eeb33a373c55c285a31f1f0d427206481ac2d752fd080",
    "dsh-provider-signin.mjs": "14bc99c0f5cceb26fec5a5ee5ce8005e9453991645526233f42bfca283154c5d",
    "native-azure-setup-bridge.mjs": "d22b19c77d8ec41e427e3a58f5b6a04d1db2406712d2e5a9d63c81bc9b008b90",
    "native-dsh.mjs": "a3f70830adf6aedd16d3a7d2acdc18896711763ea01b45b7d1fcc520ec6ff6ae",
    "sdk-text-preview-route.mjs": "0133d57756b34554c26a453d8497439a89275feb375b60505f868cca4a745bb3",
    "sdk-host-inference.mjs": "46e492ff10663c89d7b6fd4451e9af6e0db79de68ce1e0a375d1adf4592467bb",
    "sdk-local-product-route.mjs": "68cfd9ca37899336660747c08ffa3ec7795aa4e438625ade24a9a15cc717614a",
}
NEW = "sdk-text-preview-route.mjs"
LOCAL = "sdk-local-product-route.mjs"
HOST_INFERENCE = "sdk-host-inference.mjs"
def digest(data): return hashlib.sha256(data).hexdigest()
def file_sha(path):
    with path.open("rb") as f: return hashlib.file_digest(f, "sha256").hexdigest()
def archive_manifest(path):
    with tarfile.open(path, "r:gz") as source:
        return json.load(source.extractfile("package/package.json"))

# The previously reviewed M6 owner change is materialized directly from the
# exact current public prerequisite package and source patch, not from a Mac QA artifact.
def source_overlays(old, repo, node):
    provider = repo / "packages/host-integration/provider"
    lock_file = provider / "native-use-scope.lock.json"
    assert file_sha(lock_file) == "245452938236e8a07530576f6c90825e5dceaeba9a016bbbbb4963446b7594ae"
    lock = json.loads(lock_file.read_text())
    assert lock["canonicalVersion"] == PREVIOUS and file_sha(old) == lock["canonicalArchive"]
    assert file_sha(provider / "canonical.lock.json") == lock["canonicalLock"]
    patch = provider / "native-use-scope.patch"
    preview = repo / "packages/agent-factory/qualification/native-context-joined/provider-native.patch"
    assert file_sha(patch) == lock["patch"]
    assert file_sha(preview) == "75f0f1328d8bd3c2a78c9d3ccec875d60fbf207851bd5eb4c880e81d3434eaf1"
    # Limit extraction to five already-known changed ordinary files. No
    # archive-controlled paths, dependencies or full package extraction.
    with tempfile.TemporaryDirectory(prefix="pair-provider-source-", dir=None) as temp:
        work = Path(temp)
        with tarfile.open(old, "r:gz") as arc:
            for name in lock["candidate"]:
                member = arc.getmember("package/"+name)
                assert member.isfile() and "/" not in name
                data = arc.extractfile(member).read()
                assert digest(data) == lock["stock"][name]
                (work/name).write_bytes(data)
        for f, zero in [(patch, False), (preview, True)]:
            command = ["git", "-c", "core.autocrlf=false", "-c", "core.eol=lf", "apply", "--no-index", "--whitespace=nowarn"]
            if zero: command.append("--unidiff-zero")
            subprocess.run([*command, "--check", str(f)], cwd=work, check=True)
            subprocess.run([*command, str(f)], cwd=work, check=True)
            if f == patch:
                assert {name:file_sha(work/name) for name in lock["candidate"]} == lock["candidate"]
        overlays = {name:(work/name).read_bytes() for name in lock["candidate"]}
    overlays[NEW] = (provider/NEW).read_bytes()
    assert {name:digest(data) for name,data in overlays.items()} == PRIOR_PINS
    # Apply the independently qualified local SDK owner to exactly the prior
    # public production body, with the official build Node (never a shell).
    script = "import {readFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';if(process.versions.node!=='24.22.3')throw Error('wrong Node');const {renderCanonicalLocalSdkProduct}=await import(pathToFileURL(process.argv[1]).href);process.stdout.write(renderCanonicalLocalSdkProduct(readFileSync(0)));"
    overlays["native-dsh.mjs"] = subprocess.run([str(node), "--input-type=module", "-e", script, str(provider/"canonical-local-sdk-runtime.mjs")], input=overlays["native-dsh.mjs"], stdout=subprocess.PIPE, check=True).stdout
    overlays[LOCAL] = (provider/LOCAL).read_bytes()
    overlays[HOST_INFERENCE] = (provider/HOST_INFERENCE).read_bytes()
    assert {name:digest(data) for name,data in overlays.items()} == PINS
    return overlays

def pack(old, out, name, expected_sha, overlays, *, version=VERSION, public_metadata=False):
    assert file_sha(old) == expected_sha
    old_manifest = archive_manifest(old)
    assert old_manifest["name"] == name and old_manifest["version"] == PREVIOUS
    assert old_manifest["private"] is True and old_manifest["license"] == "MIT"
    next_manifest = dict(old_manifest, version=version)
    if public_metadata:
        assert name == "@pair/llm-provider-canonical"
        assert version == VERSION
        next_manifest["repository"] = {
            "type": "git",
            "url": "https://github.com/LiuChang0225/PAIR-Community.git",
            "directory": "plugins/llm-provider"
        }
    replacements = dict(overlays, **{"package.json": (json.dumps(next_manifest, ensure_ascii=False, indent=2)+"\n").encode()})
    old_members, new_members = {}, {}
    with tarfile.open(old, "r|gz") as src, out.open("xb") as raw, gzip.GzipFile(fileobj=raw, filename="", mode="wb", mtime=0, compresslevel=6) as gz, tarfile.open(fileobj=gz, mode="w|", format=tarfile.PAX_FORMAT) as dst:
        for member in src:
            assert member.isfile() and member.name.startswith("package/") and member.name not in old_members
            rel = member.name.removeprefix("package/")
            assert not any(s in ("", ".", "..") for s in rel.split("/"))
            original = src.extractfile(member).read()
            old_members[member.name] = digest(original)
            data = replacements.pop(rel, original)
            new_members[member.name] = digest(data)
            info = tarfile.TarInfo(member.name)
            info.size, info.mode, info.mtime = len(data), member.mode, 0
            dst.addfile(info, io.BytesIO(data))
        assert set(replacements) == ({NEW, LOCAL, HOST_INFERENCE} if overlays else set())
        for rel, data in replacements.items():
            info = tarfile.TarInfo("package/"+rel)
            info.size, info.mode, info.mtime = len(data), 0o644, 0
            dst.addfile(info, io.BytesIO(data))
            new_members[info.name] = digest(data)
    expected = {"package/package.json", *("package/"+x for x in overlays)}
    changed = {n for n,d in new_members.items() if old_members.get(n) != d}
    assert changed == expected and set(old_members) <= set(new_members)
    with tarfile.open(out, "r|gz") as t:
        verified = {}
        for member in t:
            assert member.isfile() and member.name not in verified
            verified[member.name] = digest(t.extractfile(member).read())
    assert verified == new_members
    return {"name":name,"version":version,"archive":str(out),"bytes":out.stat().st_size,"sha256":file_sha(out),"priorSha256":expected_sha,"members":len(verified),"unchanged":len(verified)-len(changed),"changed":{n:verified[n] for n in sorted(changed)}}
def main():
    p=argparse.ArgumentParser(); p.add_argument("prior",type=Path); p.add_argument("provider",type=Path); p.add_argument("out",type=Path); p.add_argument("--from-source",action="store_true"); p.add_argument("--provider-archive",type=Path); p.add_argument("--ui-archive",type=Path); p.add_argument("--community-provider-only",action="store_true"); p.add_argument("--node",type=Path,required=True); a=p.parse_args()
    assert a.out.is_dir() and not any(a.out.iterdir())
    if a.community_provider_only:
        # The public UI is now compiled directly at its new version. Do not
        # import or recreate the historical private metadata UI archive.
        assert a.from_source and a.provider_archive is not None and a.ui_archive is None
        base = a.provider_archive.resolve()
        overlays = source_overlays(base, a.provider.resolve(),a.node.resolve(strict=True))
        row = pack(base, a.out/"pair-llm-provider-canonical-0.4.0-alpha.23.tgz",
                   "@pair/llm-provider-canonical",
                   "38740ea8859b34e0bad5379f9fa756dc364dd6a048f429bea6a312d6ad43a1e9",
                   overlays, version=VERSION, public_metadata=True)
        (a.out/"pair-models-derivation.json").write_text(json.dumps({
            "scope":"public canonical source candidate; not release",
            "sourceMaterialized":True, "packages":[row]
        }, indent=2)+"\n")
        print(json.dumps([row],indent=2))
        return
    raise ValueError("Only current public provider derivation from fresh source build is supported")
if __name__ == "__main__": main()
