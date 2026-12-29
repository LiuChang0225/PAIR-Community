#!/usr/bin/env python3
"""Compile an inert Standard owner-host input for the native PAIR 0.3 Mac package."""
import argparse
import base64
import ctypes
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import platform
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile

REPO = Path(__file__).resolve().parents[4]
MAC = Path(__file__).resolve().parent
ENTRY = "dist/host/host/standard-091-production-native-profile.js"
INSTALL_RELATIVE = "native-standard-owner-host"
TS = (
    "pairkb-azure-snapshot", "pairkb-owned-reader", "pairkb-reader-bundle",
    "standard-091-fresh-owner", "standard-091-owned-http", "standard-091-owned-shutdown",
    "standard-091-production-boot", "standard-091-production-native-profile",
    "standard-091-production", "standard-owned-socket",
)
SIDE = ("owner-lease.mjs", "owner-lease-kernel.mjs")
DECLARATION = "owner-lease.d.mts"
ADDON = "owner-lease-kernel.node"
DEPS = (
    ("typescript", "typescript_tar", "6.0.3"),
    ("@types/node", "node_types_tar", "24.10.1"),
    ("undici-types", "undici_types_tar", "7.16.0"),
    ("zod", "zod_tar", "4.3.6"),
)
OPTIONS = ("node", "typescript-tar", "node-types-tar", "undici-types-tar", "zod-tar",
           "lease-addon", "lease-addon-sha256", "out")
SOURCE_NAMES = tuple("src/host/" + x for x in
                     (*[x + ".ts" for x in TS], *SIDE, DECLARATION)) + (
    "scripts/macos/owner-lease-kernel.c", "scripts/macos/owner-lease-preflight.mjs",
    "integration/paired-native-web-030/composition/mac/standard-owner-dependencies.lock.json", "integration/paired-native-web-030/composition/mac/compose-web.lock.json",
    "integration/paired-native-web-030/composition/mac/build-standard-owner-host.py",
)


def need(ok, message):
    if not ok:
        raise ValueError(message)


def record(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")) + "\n").encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def physical_file(path):
    need(path.is_absolute() and path.resolve(strict=True) == path and not path.is_symlink(),
         "inputs must be physical absolute files")
    need(stat.S_ISREG(path.lstat().st_mode), "input is not a regular file")
    return path


def tree(root):
    result = {}
    for parent, dirs, files in os.walk(root, followlinks=False):
        for name in sorted(dirs + files):
            path = Path(parent) / name
            mode = path.lstat().st_mode
            rel = path.relative_to(root).as_posix()
            if stat.S_ISDIR(mode):
                result[rel] = ["directory", mode & 0o777]
            else:
                need(stat.S_ISREG(mode), "symlinks/special files not admitted")
                data = path.read_bytes()
                result[rel] = ["file", mode & 0o777, len(data), digest(data)]
    return result


def source_inputs(repo):
    return {name: physical_file(repo / name).read_bytes() for name in SOURCE_NAMES}


def load_plan(sources):
    lock = json.loads(sources["integration/paired-native-web-030/composition/mac/standard-owner-dependencies.lock.json"])
    web = json.loads(sources["integration/paired-native-web-030/composition/mac/compose-web.lock.json"])
    rows = {}
    for name, flag, version in DEPS:
        item = lock["packages"]["node_modules/" + name]
        need(item["version"] == version and item["integrity"].startswith("sha512-"),
             "locked owner build dependency changed: " + name)
        rows[name] = {"flag": flag, "version": version, "integrity": item["integrity"]}
    need(web["product"] == "@pair/agent-runtime@0.3.0-alpha.1", "wrong native carrier")
    return {"node": "24.22.3", "nodeSha256": web["baseline"]["nodeSha256"], "packageSet": rows,
            "entry": ENTRY, "installationSubdirectory": INSTALL_RELATIVE, "arguments": list(OPTIONS),
            "outerSigned": False, "releaseAdmission": False, "startsProfile": False}


def expand(archive, target, rule, name):
    data = physical_file(archive).read_bytes()
    need("sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode() == rule["integrity"],
         "archive SRI mismatch for " + name)
    target.mkdir(parents=True, mode=0o700)
    # Verify the locked bytes first, then only extract regular files/directories.
    # No npm lifecycle scripts are executed and no compiler downloads are made.
    import io
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        root = None
        for member in tar:
            parts = PurePosixPath(member.name).parts
            need(parts and not member.name.startswith("/") and ".." not in parts,
                 "nonrelative archive layout")
            if root is None:
                root = parts[0]
            need(parts[0] == root and (len(parts) > 1 or member.isdir()), "multiple archive roots")
            path = target.joinpath(*parts[1:])
            if member.isdir():
                path.mkdir(parents=True, exist_ok=True)
                continue
            need(member.isfile() and path not in seen, "duplicate or nonregular archive file")
            seen.add(path)
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as output:
                with tar.extractfile(member) as contents:
                    shutil.copyfileobj(contents, output)
    pkg = json.loads((target / "package.json").read_bytes())
    need(pkg["name"] == name and pkg["version"] == rule["version"], "wrong package identity")


def put(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as file:
        file.write(body)


def assemble(args, sources, plan):
    need(sys.platform == "darwin" and platform.machine() == "arm64", "native arm64 Mac required")
    node = physical_file(args.node)
    need(digest(node.read_bytes()) == plan["nodeSha256"], "wrong reviewed PAIR Node")
    addon = physical_file(args.lease_addon).read_bytes()
    need(digest(addon) == args.lease_addon_sha256, "owner-lease addon did not match reviewed input SHA")
    # little-endian Mach-O 64-bit arm64 bundle. Its runtime ABI is checked below.
    need(addon[:8] == bytes.fromhex("cffaedfe0c000001") and
         int.from_bytes(addon[12:16],"little") == 8, "owner-lease addon is not an arm64 Mach-O bundle")
    out = args.out
    need(out.is_absolute() and out.parent.resolve(strict=True) == out.parent and
         not any(p.suffix == ".app" for p in (out, *out.parents)) and not os.path.lexists(out),
         "output must be a new physical staging directory outside apps")
    with tempfile.TemporaryDirectory(prefix=".pair-standard-host-",dir=out.parent) as tmp:
        work = Path(tmp) / "source"
        stage = Path(tmp) / "stage"
        payload = stage / "payload"
        home = Path(tmp) / "home"
        home.mkdir()
        environment = {"PATH":"/usr/bin:/bin","HOME":str(home),"TMPDIR":str(home),"LANG":"C"}
        env = {"cwd": work, "env":environment,"stdin":subprocess.DEVNULL,
               "capture_output":True,"check":True}
        for name, data in sources.items():
            if name.startswith("src/host/"):
                put(work/name,data)
        put(work/"package.json",record({"private":True,"type":"module"}))
        for name, rule in plan["packageSet"].items():
            expand(getattr(args,rule["flag"]),work/"node_modules"/name,rule,name)
        put(work/"tsconfig.json",record({"compilerOptions":{
          "target":"ES2023","module":"NodeNext","moduleResolution":"NodeNext","strict":True,
          "noUncheckedIndexedAccess":True,"exactOptionalPropertyTypes":True,"skipLibCheck":True,
          "noEmitOnError":True,"rewriteRelativeImportExtensions":True,"types":["node"],
          "rootDir":"./src","outDir":str(payload/"dist/host")},
          "files":["src/host/standard-091-production-native-profile.ts"]}))
        version = subprocess.run([node,"--version"],timeout=10,**env).stdout.strip()
        need(version == ("v" + plan["node"]).encode(),"wrong Node version")
        subprocess.run([node,work/"node_modules/typescript/bin/tsc","-p",work/"tsconfig.json"],timeout=90,**env)
        output_host = payload/"dist/host/host"
        need(set(p.name for p in output_host.iterdir()) == {p + ".js" for p in TS},
             "unexpected emitted TypeScript closure")
        for name in SIDE:
            put(output_host/name,sources["src/host/"+name])
        put(output_host/ADDON,addon)
        put(payload/"package.json",record({"name":"@pair/standard-native-owner-host","version":"0.1.0",
             "type":"module","private":True,"exports":"./"+ENTRY,"dependencies":{"zod":"4.3.6"}}))
        shutil.copytree(work/"node_modules/zod",payload/"node_modules/zod")
        runtime_test = work/"lease-preflight.mjs"
        put(runtime_test,sources["scripts/macos/owner-lease-preflight.mjs"])
        proof_script = """
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL as URL } from 'node:url';
const [payload, lease] = process.argv.slice(1);
const pkg = await import(URL(join(payload, 'dist/host/host/standard-091-production-native-profile.js')));
assert.deepEqual(Object.keys(pkg).sort(), ['assertStandard091NativeProfileBinding','startReviewedStandard091FreshNativeProfile','startReviewedStandard091NativeProfile']);
await assert.rejects(pkg.startReviewedStandard091FreshNativeProfile({
  resourcesRoot:'/never-opened/PAIR.app/Contents/Resources/PAIRNEW',
  installAnchor:'/never-opened/product/package.json',
  externalReview:undefined,hostLifetime:new AbortController().signal,
  firstRun:{mode:'initialize-new-store',emptyDirectory:'/never-opened/state'},
  prepareProfile:()=>assert.fail('unadmitted launcher opened a profile'),
}),/KNOWLEDGE_STANDARD_091_PRODUCTION_REVIEW_REQUIRED/);
const {checkKernelLeaseRuntime}=await import(URL(lease));
console.log(JSON.stringify(await checkKernelLeaseRuntime(payload)));
"""
        outcome = subprocess.run([node,"--input-type=module","-e",proof_script,payload,runtime_test],
                                 timeout=45,**env)
        expected = {"kernelLease":True,"competingWriterRefused":True,
                    "previousLockBytesUnchanged":True,"forceQuitReleased":True,"independentDomain":True}
        need(json.loads(outcome.stdout) == expected, "compiled owner/kernel preflight did not match")
        need(digest(physical_file(args.lease_addon).read_bytes()) == args.lease_addon_sha256 and
             digest(physical_file(args.node).read_bytes()) == plan["nodeSha256"] and source_inputs(REPO) == sources,
             "source or reviewed native file changed during staging")
        for parent, dirs, files in os.walk(payload,topdown=False):
            for name in files:
                path = Path(parent)/name
                path.chmod(0o555 if path.suffix == ".node" else 0o444)
            for name in dirs:
                (Path(parent)/name).chmod(0o555)
        payload.chmod(0o555)
        inventory = record(tree(payload))
        put(stage/"inventory.json",inventory)
        put(stage/"verified.json",record({"schemaVersion":1,"kind":"pair-standard-owner-host-assembly-input",
            **plan,"leaseAddonSha256":args.lease_addon_sha256,"kernelCheck":expected,
            "sourceFiles":{p:digest(data) for p,data in sources.items()},"compiled":True,
            "nativeOwnerEntryVerifiedInert":True,"userDataTouched":False,
            "hostSupervision":"call admitted entry in process and await its owned close()",
            "inventorySha256":digest(inventory)}))
        # Reuse the repository's renamex_np(RENAME_EXCL) publication pattern.
        # Move the whole writable staging container; never rename its 0555
        # payload directory between parents, which Darwin denies. A failed
        # rename leaves no published receipt and cleanup owns only its tmp dir.
        stage.chmod(0o700)
        exclusive_rename = ctypes.CDLL(None, use_errno=True).renamex_np
        exclusive_rename.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint)
        exclusive_rename.restype = ctypes.c_int
        if exclusive_rename(os.fsencode(stage),os.fsencode(out),0x00000004) != 0:
            error = ctypes.get_errno()
            raise OSError(error,os.strerror(error))
        print(digest(inventory))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan",action="store_true",help="print build input pins without running tools or staging")
    for flag in OPTIONS:
        parser.add_argument("--"+flag,type=str if flag=="lease-addon-sha256" else Path)
    args = parser.parse_args()
    sources = source_inputs(REPO)
    plan = load_plan(sources)
    passed = [getattr(args,f.replace("-","_")) is not None for f in OPTIONS]
    if args.plan:
        need(not any(passed),"--plan does not accept build inputs")
        print(record(plan).decode().strip())
        return
    need(all(passed),"all build flags are required; use --plan to read pins")
    assemble(args,sources,plan)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as problem:
        for output in (problem.stdout,problem.stderr):
            if output:
                sys.stderr.write(output.decode("utf8",errors="replace")[-6000:])
        sys.exit("PAIR Standard owner host compiler/preflight failed")
    except (OSError,ValueError,KeyError,subprocess.SubprocessError) as problem:
        sys.exit("PAIR Standard owner host build rejected: "+str(problem))
