"""Host-owned read-only ordinary Windows package/cache observer.
Load only the two adjacent, independently sealed PAIR native security helpers.
No elevation, ACL edits, content reads, creation, deletion, shell or network.
Only package PROGRAM bytes may have multiple links; all profile/cache files and
existing user-data observers retain their original single-link rule.
"""
from contextlib import ExitStack
from pathlib import Path, PureWindowsPath
import ctypes as C
import json
import os
import re
import sys
from importlib.util import module_from_spec, spec_from_file_location


def sealed_adjacent(module, filename):
    # Python -I excludes the script directory on some distributions. Load
    # only explicit adjacent files whose byte identities the host verified.
    spec = spec_from_file_location(module, Path(__file__).with_name(filename))
    loaded = module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


security = sealed_adjacent("pair_private_security", "win_private_storage.py")
native = sealed_adjacent("pair_native_read", "win_selected_notes.py")

MAX_INPUT = 32 * 1024 * 1024
PACKAGE_NAMES = frozenset(("@pair/llm-provider-canonical", "@pair/document-processing",
                           "@pair/kb-lite", "@pair/meeting-notes", "@pair/skill-center",
                           "@pair/llm-provider-models-ui"))


class ProgramApi(native.Api):
    """Separate read-only program view: never used for user files or vaults."""
    def checked(self, h, directory):
        legacy = native.Legacy()
        identity = native.FileId()
        if (self.ftype(h) != 1 or not self.info(h, C.byref(legacy))
                or not self.extra(h, 18, C.byref(identity), C.sizeof(identity))
                or bool(legacy.attrs & native.DIR) != directory or legacy.attrs & native.REPARSE
                or (not directory and legacy.links < 1) or not any(identity.identifier)):
            native.stop("FILE_NOT_ALLOWED")
        full = {"volume": format(identity.volume, "016x"), "id": bytes(identity.identifier).hex()}
        node = {"dev": str(legacy.serial), "ino": str(legacy.index_hi << 32 | legacy.index_lo),
                "birth": str((legacy.created.ticks() - 116444736000000000) * 100)}
        return full, node, (legacy.size_hi << 32 | legacy.size_lo, legacy.written.ticks())


def need(condition):
    if not condition:
        raise ValueError("WINDOWS_STANDARD_STORAGE_UNQUALIFIED")


def checked_path(value):
    need(isinstance(value, str) and 0 < len(value) <= 32767)
    p = PureWindowsPath(value)
    need(str(p) == value and bool(re.fullmatch(r"[A-Za-z]:\\", p.anchor)))
    need(all(x not in (".", "..") and not any(ch in x for ch in "\x00:/\\")
             and not os.path.isreserved(x) for x in p.parts[1:]))
    return p


def pin_valid(pin):
    return isinstance(pin, dict) and set(pin) == {"dev", "ino", "birth"} and all(
        isinstance(x, str) and re.fullmatch(r"[0-9]{1,32}", x) for x in pin.values())


def observe(req):
    need(sys.platform == "win32" and C.sizeof(C.c_void_p) == 8 and isinstance(req, dict))
    profile = checked_path(req["profileRoot"])
    need(profile.name == "profile" and profile.parent != PureWindowsPath(profile.anchor))
    mode, target = req["mode"], checked_path(req["target"])
    members = req["members"]
    need(isinstance(members, list) and 1 <= len(members) <= 100000)
    if mode in ("package", "reference-package"):
        need(set(req) == {"mode", "profileRoot", "profileDir", "target", "packageName", "members"})
        name = req["packageName"]
        need(name in PACKAGE_NAMES)
        active = checked_path(req["profileDir"])
        if mode == "package":
            need(active == profile / "profiles" / "web")
        else:
            ref = active.parent.parent
            need(ref.parent == profile / "pair-standard-shim-reference")
            need(bool(re.fullmatch(r"run-[A-Za-z0-9]{6}", ref.name)))
            need(active == ref / "profiles" / "web")
            need(name in ("@pair/llm-provider-canonical", "@pair/skill-center"))
        need(target == active / "node_modules" / PureWindowsPath(name))
        api = ProgramApi()
    elif mode == "reference-cleanup":
        need(set(req) == {"mode", "profileRoot", "target", "members"})
        need(target.parent == profile / "pair-standard-shim-reference")
        need(bool(re.fullmatch(r"run-[A-Za-z0-9]{6}", target.name)))
        api = ProgramApi()
    elif mode == "archive-cache":
        need(set(req) == {"mode", "profileRoot", "target", "members"} and len(members) == 1)
        cache = profile / "pair-standard-archives"
        need(target == profile or target == cache or cache in target.parents)
        if target not in (profile, cache):
            tail = target.relative_to(cache).parts
            need(len(tail) in (1, 2) and re.fullmatch(r"[0-9a-f]{64}", tail[0]))
            if len(tail) == 2:
                need(bool(re.fullmatch(r"[A-Za-z0-9_.-]+\.tgz", tail[1])))
        api = native.Api()  # no hardlinks for private archive files
    elif mode == "shim-reference":
        need(set(req) == {"mode", "profileRoot", "target", "members"} and len(members) == 1)
        ref_base = profile / "pair-standard-shim-reference"
        need(target == profile or target == ref_base or ref_base in target.parents)
        if target not in (profile, ref_base):
            tail = target.relative_to(ref_base).parts
            need(bool(re.fullmatch(r"run-[A-Za-z0-9]{6}", tail[0])))
            need(tail[1:] in ((), ("profiles",), ("profiles", "web"), ("profiles", "web", "package.json"),
                              ("profiles", "web", "pnpm-lock.yaml"), ("profiles", "web", "cordis.patch.yml"),
                              ("profiles", "web", "pnpm-workspace.yaml")))
        api = native.Api()
    elif mode == "profile-meta":
        need(set(req) == {"mode", "profileRoot", "target", "members"} and len(members) == 1)
        active = profile / "profiles" / "web"
        allowed = (profile, profile / "profiles", active, profile / "cordis.patch.yml",
                   active / "package.json", active / "cordis.patch.yml", active / "pnpm-lock.yaml",
                   active / "pnpm-workspace.yaml", active / "pair-standard-seeds-v1.json",
                   active / "pair-standard-seeds-v1.json.next", active / "pair-standard-seed-backup-v1",
                   active / "pair-standard-seed-backup-v1" / "package.json",
                   active / "pair-standard-seed-backup-v1" / "pnpm-lock.yaml",
                   active / "pair-standard-seeds-v2.json", active / "pair-standard-seeds-v2.json.next",
                   active / "pair-standard-seed-backup-v2",
                   active / "pair-standard-seed-backup-v2" / "package.json",
                   active / "pair-standard-seed-backup-v2" / "pnpm-lock.yaml",
                   profile / "pair-standard-profile-owner-receipt.json",
                   profile / "pair-standard-profile-owner-receipt.json.next",
                   profile / "pair-standard-profile-receipts")
        receipt_dir = profile / "pair-standard-profile-receipts"
        receipt = target.parent == receipt_dir and bool(re.fullmatch(r"owner-[1-9][0-9]{0,9}\.json(?:\.next)?", target.name))
        need(target in allowed or receipt)
        api = native.Api()
    elif mode == "update-private":
        need(set(req) == {"mode", "profileRoot", "target", "members"} and len(members) == 1)
        update = profile / ".enterprise-update-qualification"
        revisions = profile / ".pair-update-metadata-v2"
        admission = profile / "pair-update-admission-v2.json"
        need(target in (admission, revisions, update) or target.parent == revisions or update in target.parents)
        if target.parent == revisions:
            need(target.name == "origin.json" or bool(re.fullmatch(r"revision-00(?:0[1-9]|[1-5][0-9]|6[0-4])-(?:pending|commit)\.json", target.name)))
        if update in target.parents:
            tail = target.relative_to(update).parts
            need(bool(re.fullmatch(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", tail[0])))
            need(tail[1:] in ((), ("channel.json",), ("objects",), ("objects", "sha256")) or
                 (len(tail) == 4 and tail[1:3] == ("objects", "sha256") and
                  bool(re.fullmatch(r"[0-9a-f]{64}\.(?:json|tgz)", tail[3]))))
        api = native.Api()
    elif mode == "managed-private-root":
        need(set(req) == {"mode", "profileRoot", "target", "members"} and len(members) == 1)
        need(target in (profile, profile / "pair-document-processing", profile / "pair-kb-lite"))
        api = native.Api()
    else:
        need(False)
    expected = {}
    for member in members:
        need(isinstance(member, dict) and set(member) == {"path", "kind", "pin"})
        path = checked_path(member["path"])
        kind = member["kind"]
        need(kind in ("directory", "file") and pin_valid(member["pin"]))
        need(path == target or (mode in ("package", "reference-package", "reference-cleanup") and target in path.parents))
        need(path not in expected)
        expected[path] = kind, member["pin"]
    need(target in expected)
    if mode in ("package", "reference-package", "reference-cleanup", "managed-private-root"):
        need(expected[target][0] == "directory")
    if mode == "archive-cache":
        need(expected[target][0] == ("file" if target.suffix == ".tgz" else "directory"))
    if mode in ("profile-meta", "shim-reference"):
        need(expected[target][0] == ("file" if target.suffix in (".json", ".yml", ".yaml", ".next") else "directory"))
    if mode == "update-private":
        need(expected[target][0] == ("file" if target.suffix in (".json", ".tgz") else "directory"))
    directories = {p for p, (kind, _) in expected.items() if kind == "directory"}
    for entry in expected:
        if entry != target:
            need(entry.parent in directories)

    acl = security.OrdinaryAccess()
    # A newly created cache/snapshot must not inherit content access for an
    # unrelated ordinary principal before it can be checked. This is the
    # same conservative inherited-ACE protection as native toolbox scratch.
    creator = acl.known_sid(3)
    classify = acl.principal
    original_policy = security.ordinary_acl_policy
    acl.principal = lambda sid,user: "creator-owner" if acl.equal(sid,creator) else classify(sid,user)
    def inherited_policy(owner, aces, current, directory):
        original_policy(owner, aces, current, directory)
        if not directory:
            return
        for kind,flags,mask,who in aces:
            if kind != 0 or not flags & 3 or who in ("current-user","system","builtin-admin") or (who == "creator-owner" and flags & 8):
                continue
            need(mask & ~security.ALLOWED_METADATA == 0)
    security.ordinary_acl_policy = inherited_policy
    seen = set()
    # Hold the full ancestor chain. Each child is opened relative to its
    # already-held parent with FILE_OPEN_REPARSE_POINT, read metadata only.
    with ExitStack() as stack:
        token_buffer, user, query, elevated = acl.token(stack)
        parent = stack.enter_context(api.drive_root(target.anchor))
        current = PureWindowsPath(target.anchor)
        held = []

        def check(handle, path, is_dir, private):
            attr = security.AttrInfo()
            need(api.extra(handle, 9, C.byref(attr), C.sizeof(attr)))
            need(not attr.tag and not attr.attrs & security.UNSUPPORTED_ATTRS)
            full, legacy, _ = api.checked(handle, is_dir)
            need(int(full["volume"], 16) != 0)
            owner = acl.checked_acl(handle, user, query, is_dir) if private else None
            if path in expected:
                kind, pin = expected[path]
                need(pin == legacy and (kind == "directory") == is_dir)
                seen.add(path)
            return full, legacy, owner

        for component in target.parts[1:]:
            current = current / component
            private = current == profile.parent or profile.parent in current.parents
            is_dir = current != target or expected[target][0] == "directory"
            parent = stack.enter_context(api.child(parent, component, is_dir, private_metadata=private))
            observed = check(parent, current, is_dir, private)
            held.append((parent, current, is_dir, private, observed))

        if mode in ("package", "reference-package", "reference-cleanup"):
            children = {}
            for path in expected:
                if path != target:
                    children.setdefault(path.parent, []).append(path)

            def visit(parent_handle, path):
                for item in children.get(path, ()):
                    is_dir = expected[item][0] == "directory"
                    with api.child(parent_handle, item.name, is_dir, private_metadata=True) as handle:
                        observed = check(handle, item, is_dir, True)
                        if is_dir:
                            visit(handle, item)
                        need(check(handle, item, is_dir, True) == observed)
            visit(parent, target)
        for handle, path, is_dir, private, observed in held:
            need(check(handle, path, is_dir, private) == observed)
        need(seen == set(expected))
        return {"ok": True, "count": len(seen), "ordinaryReadWriteObserved": True,
                "adminSystemIsolationClaimed": False}


def main():
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT + 1)
        need(len(raw) <= MAX_INPUT)
        response = observe(json.loads(raw))
    except Exception:
        # No actual paths, OS user SID, ACLs or raw error messages leave helper.
        response = {"ok": False, "reason": "WINDOWS_STANDARD_STORAGE_UNQUALIFIED"}
    print(json.dumps(response, separators=(",", ":")))


if __name__ == "__main__":
    main()
