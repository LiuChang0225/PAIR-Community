"""Source policy test only. Execute actual observer's closed path admission
branches up to, but not including, native Windows handle construction.
This deliberately makes no Windows ACL, physical identity or product claim.
"""
import ast
import json
from pathlib import Path, PureWindowsPath
import re
import sys

source = Path(__file__).resolve().parents[2] / "apps/pair-web/standard-package-win-observer.py"
tree = ast.parse(source.read_text())
observe = next(x for x in tree.body if isinstance(x, ast.FunctionDef) and x.name == "observe")
policy = next(x for x in tree.body if isinstance(x, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "PACKAGE_NAMES" for t in x.targets))
need = next(x for x in tree.body if isinstance(x, ast.FunctionDef) and x.name == "need")
# Only actual in-source path policy before native.Api()/ProgramApi() allocation.
prefixes = {}
for mode, expression in [("profile-meta", "mode == 'profile-meta'"), ("package", "mode in ('package', 'reference-package')"), ("update-private", "mode == 'update-private'")]:
    branch = next(x for x in ast.walk(observe) if isinstance(x, ast.If) and ast.unparse(x.test) == expression and ast.unparse(x.body[-1]).startswith("api = "))
    assert ast.unparse(branch.body[-1]).startswith("api = ")
    prefixes[mode] = compile(ast.Module(body=[policy, need, *branch.body[:-1]], type_ignores=[]), str(source), "exec")
profile = PureWindowsPath(r"C:\PAIR-QA\fixture\data\profile")
active = profile / "profiles" / "web"

def allowed(mode, target, name=None, directory=active):
    req = dict(mode=mode, profileRoot=str(profile), target=str(target), members=[{}])
    if name is not None:
        req.update(packageName=name, profileDir=str(directory))
    env = dict(profile=profile, target=target, req=req, members=req["members"], mode=mode, re=re,
               PureWindowsPath=PureWindowsPath, checked_path=PureWindowsPath)
    try:
        exec(prefixes[mode if mode in ("profile-meta", "update-private") else "package"], env)
        return True
    except ValueError:
        return False

paths = json.loads(sys.argv[1]) if len(sys.argv)>1 else []
for name in paths:
    assert allowed("profile-meta", active / PureWindowsPath(name)), "actual transaction control rejected: " + name
if paths:
    print("actual transaction control paths admitted")
    sys.exit(0)
for version in ("v1", "v2"):
    for name in (f"pair-standard-seeds-{version}.json", f"pair-standard-seeds-{version}.json.next",
                 f"pair-standard-seed-backup-{version}", f"pair-standard-seed-backup-{version}/package.json",
                 f"pair-standard-seed-backup-{version}/pnpm-lock.yaml"):
        assert allowed("profile-meta", active / PureWindowsPath(name)), name
for path in (active / "pair-standard-seeds-v3.json", active / "pair-standard-seed-backup-v2" / "other.json",
             profile / "pair-standard-seeds-v2.json", active.parent / "foreign" / "pair-standard-seeds-v2.json"):
    assert not allowed("profile-meta", path)
names = ("@pair/llm-provider-canonical", "@pair/document-processing", "@pair/kb-lite", "@pair/meeting-notes",
         "@pair/skill-center", "@pair/llm-provider-models-ui")
for name in names:
    assert allowed("package", active / "node_modules" / PureWindowsPath(name), name), name
for name in ("@pair/llm-provider-models-ui-extra", "@foreign/llm-provider-models-ui", "@deepseek-ai/dsh-client-ui-settings-models"):
    assert not allowed("package", active / "node_modules" / PureWindowsPath(name), name)
name = names[-1]
assert not allowed("package", active / "node_modules" / PureWindowsPath(names[0]), name)
assert not allowed("package", active.parent / "foreign" / "node_modules" / PureWindowsPath(name), name, active.parent / "foreign")
ref = profile / "pair-standard-shim-reference" / "run-Ab12Cd" / "profiles" / "web"
assert not allowed("reference-package", ref / "node_modules" / PureWindowsPath(name), name, ref)
print("actual closed observer source policy: v1/v2 exact controls and six package identities; foreign path/name/reference denied; native Windows ACL not exercised")

update = profile / ".enterprise-update-qualification"
stage = update / "12345678-1234-1234-1234-123456789abc"
objects = stage / "objects" / "sha256"
revisions = profile / ".pair-update-metadata-v2"
for path in (profile / "pair-update-admission-v2.json", revisions, revisions / "origin.json",
             revisions / "revision-0001-pending.json", revisions / "revision-0064-commit.json", update, stage,
             stage / "channel.json", stage / "objects", objects,
             objects / ("a" * 64 + ".tgz"), objects / ("b" * 64 + ".json")):
    assert allowed("update-private", path), path
    assert not allowed("profile-meta", path), path
for path in (profile, profile / "other.json", profile / "high-water.json", update / "intent.json",
             revisions / "publication.pending.json", revisions / "revision-0000-commit.json", revisions / "revision-0065-pending.json",
             revisions / "other.json", revisions / "revision-0001-commit.json" / "extra", update / "data.json", update / "invalid-id",
             stage / "foreign.json", stage / "objects" / "bad.json", objects / "foreign.tgz",
             objects / ("A" * 64 + ".tgz"), objects / ("a" * 64 + ".exe"),
             objects / ("a" * 64 + ".tgz") / "extra"):
    assert not allowed("update-private", path), path
print("canonical update-private path policy only: exact current generation and digest-addressed metadata/archive, no arbitrary profile paths")
