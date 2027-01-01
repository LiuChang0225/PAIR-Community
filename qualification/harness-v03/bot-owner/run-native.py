"""Disposable Bot physical-owner proof; never activates an existing profile.
Use two retained exact input donors; no download, source changes, or model calls.
"""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
repo = here.parents[2]
BASE = "73200100c181fbee9e09da2a4bc84983938af895"
if len(sys.argv) != 5:
    raise SystemExit("usage: run-native.py <Node24.22.3> <original-RC1-native-donor> <retained-canonical-Mac-donor> <scratch-parent>")
node, stock, combined, parent = [Path(v).resolve(strict=True) for v in sys.argv[1:]]
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
git = lambda root, *args: subprocess.check_output(["git", "-C", str(root), *args])
original = json.loads((here / "native-donor-lock.json").read_text())
canonical = json.loads((here / "combined-donor-lock.json").read_text())
assert sys.platform == "darwin"
assert subprocess.check_output([str(node), "--version"], text=True).strip() == "v"+original["node"]
assert git(stock, "rev-parse", "HEAD").decode().strip() == original["sourceRevision"]
for name, info in original["packages"].items():
    root = stock/name
    files = sorted((root/"src").rglob("*.ts")) + [root/"package.json"]
    assert len(files) == info["sourceFiles"] and sha(root/"lib/index.js") == info["builtEntrySha256"], name
    for file in files:
        assert file.read_bytes() == git(stock, "show", f"HEAD:{file.relative_to(stock)}"), name
for name, info in canonical["packages"].items():
    root = combined/name
    files = sorted((root/"src").rglob("*.ts")) + [root/"package.json"]
    roster = "".join(f"{p.relative_to(root).as_posix()} {sha(p)}\n" for p in files)
    assert len(files) == info["sourceFiles"] and sha(root/"lib/index.js") == info["entrySha256"], name
    assert hashlib.sha256(roster.encode()).hexdigest() == info["sourceRosterSha256"], name
source = json.loads(git(repo, "show", BASE+":packages/host-integration/canonical-native-sources/source-lock.json"))
source_pins = {row["target"]:row["after"] for row in source["files"]}
for row in canonical["canonicalSourceComparison"]:
    file = combined/row["target"]
    observed = sha(file) if file.is_file() else None
    assert observed == row["retainedSourceSha256"] and source_pins[row["target"]] == row["currentSourceSha256"]
    assert (observed == row["currentSourceSha256"]) == row["matches"]
for donor, lock in [(stock, original), (combined, canonical)]:
    for path, pin in lock["flock"].items():
        assert sha(donor/path) == pin
print(json.dumps({
    "scope":"native-owner-proof-only", "base":BASE,
    "originalUpstream":original["sourceRevision"],"originalCompiledEntries":len(original["packages"]),
    "originalExactSourceFiles":sum(x["sourceFiles"] for x in original["packages"].values()),
    "retainedCanonicalCompiledEntries":len(canonical["packages"]),
    "currentCanonicalTargetMatches":sum(row["matches"] for row in canonical["canonicalSourceComparison"]),
    "currentCanonicalTargetCount":len(canonical["canonicalSourceComparison"]),
    "notWholeCurrentProduct":True, "flockPinsPerDonor":[len(original["flock"]),len(canonical["flock"])]
}),flush=True)
links = {
    "cordis":"vendor/cordis","dsh-session":"packages/core/session",
    "dsh-session-store":"packages/core/session-store","dsh-session-data-persisted":"packages/session/session-data-persisted",
    "dsh-session-persistence-jsonl":"packages/session/session-persistence-jsonl",
    "dsh-session-persistence":"packages/session/session-persistence","dsh-workspace":"packages/workspace/workspace",
    "dsh-storage":"packages/storage/storage","dsh-storage-json":"packages/storage/storage-json",
    "dsh-storage-domain":"packages/storage/storage-domain","dsh-session-projection-cache":"packages/session/session-projection-cache",
    "node-addon-system":"native/system/packages/entry",
}
authority_files = ["index.mjs","body.mjs","owner.mjs","receipt.mjs","package.json","reconcile-receipts.mjs",
                   "text-policy.mjs","native-context.mjs","native-system-policy.mjs","windows-native.mjs","windows-publication-comparison.mjs"]
metadata_files = ["index.mjs","owner-fixture.mjs","native-fixture.mjs"]

with tempfile.TemporaryDirectory(prefix="pair-bot-owner-proof-",dir=parent) as temp:
    root = Path(temp)
    for folder in ["home","tmp","fixture","old","new","v4"]:(root/folder).mkdir()
    for lane, donor in [("old",combined),("new",combined),("v4",stock)]:
        base=root/lane
        namespace=base/"node_modules/@deepseek-ai"
        namespace.mkdir(parents=True)
        for name, target in links.items():(namespace/name).symlink_to(donor/target,target_is_directory=True)
        if lane == "v4":continue
        authority=base/"node_modules/@pair/session-authority"
        authority.mkdir(parents=True)
        for f in authority_files:
            (authority/f).write_bytes(git(repo,"show", BASE+":packages/host-integration/session-authority/"+f))
        for f in metadata_files:
            (base/f).write_bytes(git(repo,"show", BASE+":packages/host-integration/session-metadata/"+f))
    # Exactly original old control first. Assert intended semantic RED, not merely nonzero.
    shutil.copyfile(here/"red-control.test.mjs",root/"old/red-control.test.mjs")
    env={"PATH":"/usr/bin:/bin","HOME":str(root/"home"),"TMPDIR":str(root/"tmp"),"DSH_HOME":str(root/"home"),
         "DSH_TELEMETRY_DISABLED":"1","DSH_TELEMETRY_MODE":"DISABLED","PAIR_BOT_PROOF_ROOT":str(root/"fixture")}
    def run(lane, test):
        return subprocess.run([str(node),"--experimental-transform-types","--test",test],cwd=root/lane,env=env,
             stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=30)
    red=run("old","red-control.test.mjs")
    print(red.stdout,flush=True)
    assert red.returncode == 1 and '"hasBotBinding":false' in red.stdout and '"oldGenericReadAccepted":true' in red.stdout and 'AssertionError' in red.stdout
    # Apply explicit tiny qualification-only patch in disposable candidate modules.
    subprocess.run(["/usr/bin/patch","--batch","-p1","-i",str(here/"bot-physical-owner-proof.patch")],
                   cwd=root/"new/node_modules/@pair/session-authority",check=True,timeout=15)
    for src,out in [("native-owner.test.mjs","new/native-owner.test.mjs"),("old-v4-check.mjs","v4/old-v4-check.mjs")]:
        shutil.copyfile(here/src,root/out)
    green=run("new","native-owner.test.mjs")
    print(green.stdout,flush=True)
    assert green.returncode == 0 and "tests 2" in green.stdout and "pass 2" in green.stdout
    print(json.dumps({"root":"disposable","causalRed":True,"actualGreen":True,"ordinaryCompatibility":True,"productActivation":False}),flush=True)
