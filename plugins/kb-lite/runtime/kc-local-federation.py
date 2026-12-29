"""Explicit local read-only KC projection and existing offline graph rendering.

Physical source roots are identity pins issued by the trusted Host. Read only
the recognized original KC personal Wiki (plus its local DLP policy inputs)
and shared concepts/patterns markdown, via platform-native handles.
No source writes, git, remote access, shell commands, credentials, or discovery.
"""
from __future__ import annotations
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import sys
import unicodedata
import base64

class Refused(Exception):
    pass


def demand(ok, code="KC_FEDERATION_SOURCE_CHANGED"):
    if not ok:
        raise Refused(code)


def identity(st):
    return [str(st.st_dev), str(st.st_ino)]


def same_file(a, b):
    return (identity(a) == identity(b) and a.st_size == b.st_size
            and a.st_mtime_ns == b.st_mtime_ns and a.st_ctime_ns == b.st_ctime_ns
            and a.st_nlink == b.st_nlink == 1 and stat.S_ISREG(b.st_mode))


def safe_part(name):
    demand(isinstance(name, str) and name not in ("", ".", "..") and
           not re.search(r'[\\/\x00-\x1f<>:"|?*]', name) and not name.endswith((" ", ".")) and
           not re.match(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)', name, re.I),
           "KC_FEDERATION_PATH_INVALID")


def platform():
    demand(os.open in os.supports_dir_fd and os.stat in os.supports_dir_fd and
           os.mkdir in os.supports_dir_fd and os.listdir in os.supports_fd and
           hasattr(os, "O_DIRECTORY") and hasattr(os, "O_NOFOLLOW"),
           "KC_DIRECTORY_PLATFORM_UNQUALIFIED")


def open_pin(pin):
    demand(isinstance(pin, dict) and isinstance(pin.get("path"), str) and
           os.path.isabs(pin["path"]) and pin["path"] != os.path.dirname(pin["path"]),
           "KC_FEDERATION_GRANT_REQUIRED")
    fd = os.open(pin["path"], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        demand(identity(os.fstat(fd)) == pin.get("identity"), "KC_DIRECTORY_CHANGED")
        return fd
    except Exception:
        os.close(fd)
        raise


def confirm_pin(pin, fd):
    check = open_pin(pin)
    try:
        demand(identity(os.fstat(check)) == identity(os.fstat(fd)), "KC_DIRECTORY_CHANGED")
    finally:
        os.close(check)


def lookup(fd, name):
    try:
        return os.stat(name, dir_fd=fd, follow_symlinks=False)
    except FileNotFoundError:
        return None


@contextlib.contextmanager
def child_dir(fd, name, *, required=True):
    safe_part(name)
    before = lookup(fd, name)
    if before is None and not required:
        yield None
        demand(lookup(fd, name) is None)
        return
    demand(before is not None and stat.S_ISDIR(before.st_mode), "KC_FEDERATION_FILE_NOT_ALLOWED")
    child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
    try:
        demand(identity(before) == identity(os.fstat(child)))
        yield child
        after = lookup(fd, name)
        demand(after is not None and identity(after) == identity(os.fstat(child)))
    finally:
        os.close(child)


@contextlib.contextmanager
def out_dir(dest, name):
    if dest is None:
        yield None
        return
    os.mkdir(name, mode=0o700, dir_fd=dest)
    with child_dir(dest, name) as fd:
        yield fd


def read_file(fd, name, before, rel, dest=None, page=None):
    demand(before is not None and stat.S_ISREG(before.st_mode) and before.st_nlink == 1,
           "KC_FEDERATION_FILE_NOT_ALLOWED")
    src = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, "O_NONBLOCK", 0), dir_fd=fd)
    out = None
    try:
        demand(same_file(before, os.fstat(src)))
        if dest is not None:
            out = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=dest)
        digest = hashlib.sha256()
        at = 0
        pieces = []
        while True:
            chunk = os.read(src, 128 * 1024)
            if not chunk:
                break
            digest.update(chunk)
            if out is not None:
                pending = memoryview(chunk)
                while pending:
                    pending = pending[os.write(out, pending):]
            if page is not None:
                left = max(page[0], at)
                right = min(page[1], at+len(chunk))
                if left < right:
                    pieces.append(chunk[left-at:right-at])
            at += len(chunk)
        after = lookup(fd, name)
        demand(at == before.st_size and after is not None and
               same_file(before, os.fstat(src)) and same_file(before, after))
        if out is not None:
            os.fsync(out)
        result = {"path": rel, "sha256": digest.hexdigest(), "bytes": at}
        if page is not None:
            result["data"] = base64.b64encode(b"".join(pieces)).decode("ascii")
        return result
    finally:
        os.close(src)
        if out is not None:
            os.close(out)


# Identical original local/shared projection on both platforms. Shared roots need
# no local index.md; neither tier includes raw/, and only local has DLP inputs.
SHARED_SECTIONS = ("concepts", "patterns")
LOCAL_TOP_FILES = ("index.md", "purpose.md", "log.md", "README.md", "denylist.json")
LOCAL_POLICY_FILES = (("tables", "customers.md"), (".knowledge-compiler", "denylist.json"))


def capture(req):
    platform()
    kind = req["kind"]
    demand(kind in ("local", "shared"), "KC_FEDERATION_GRANT_REQUIRED")
    root_pin, dest_pin = req["source"], req.get("destination")
    root = open_pin(root_pin)
    dest = open_pin(dest_pin) if dest_pin else None
    files, dirs, seen = [], [], set()
    def record(rel):
        key = unicodedata.normalize("NFC", rel).casefold()
        demand(key not in seen, "KC_PATH_COLLISION")
        seen.add(key)
    def copy_one(source, target, name, rel, *, optional=False):
        before = lookup(source, name)
        if before is None and optional:
            return False
        record(rel)
        files.append(read_file(source, name, before, rel, target))
        return True
    def walk(source, target, prefix):
        before_dir = os.fstat(source)
        names = sorted(os.listdir(source))
        for name in names:
            # Hidden directories and unrelated non-note resources are not
            # queried or projected by this explicit federation profile.
            if name.startswith("."):
                continue
            safe_part(name)
            rel = prefix + "/" + name
            st = lookup(source, name)
            demand(st is not None)
            if stat.S_ISDIR(st.st_mode):
                record(rel);dirs.append(rel)
                with child_dir(source, name) as child, out_dir(target, name) as out:
                    walk(child, out, rel)
            elif name.endswith(".md"):
                copy_one(source, target, name, rel)
            elif stat.S_ISLNK(st.st_mode):
                # Do not follow an apparent directory through a link.
                raise Refused("KC_FEDERATION_FILE_NOT_ALLOWED")
        after_dir = os.fstat(source)
        demand(identity(before_dir) == identity(after_dir) and before_dir.st_mtime_ns == after_dir.st_mtime_ns
               and before_dir.st_ctime_ns == after_dir.st_ctime_ns and names == sorted(os.listdir(source)))
    try:
        if dest is not None:
            demand(not os.listdir(dest), "KC_STAGE_NOT_EMPTY")
        with child_dir(root, "wiki") as wiki, out_dir(dest, "wiki") as target:
            dirs.append("wiki")
            if kind == "local":
                walk(wiki, target, "wiki")
            else:
                found = False
                for folder in SHARED_SECTIONS:
                    with child_dir(wiki, folder, required=False) as child:
                        if child is None:
                            continue
                        found = True
                        dirs.append("wiki/"+folder)
                        with out_dir(target, folder) as out:
                            walk(child, out, "wiki/"+folder)
                demand(found, "KC_FEDERATION_SHARED_LAYOUT_REQUIRED")
        if kind == "local":
            # Original DLP helpers use these exact per-vault inputs, never a
            # global profile. Include only approved local canonical paths.
            for name in LOCAL_TOP_FILES:
                copy_one(root, dest, name, name, optional=True)
            for folder, name in LOCAL_POLICY_FILES:
                with child_dir(root, folder, required=False) as child:
                    if child is None or lookup(child, name) is None:
                        continue
                    dirs.append(folder)
                    with out_dir(dest, folder) as out:
                        copy_one(child, out, name, folder+"/"+name)
        if req.get("strictStage") is True:
            # Private projections must contain exactly the approved materialized
            # files/directories. Unlike a physical selected folder, unexpected
            # names are not allowed even when outside original query categories.
            # Verify names and file types without reading any unexpected bytes.
            expected_files = {f["path"] for f in files}
            expected_dirs = set(dirs)
            observed_files, observed_dirs = set(), set()
            def inventory(fd, prefix=""):
                before = os.fstat(fd)
                names = sorted(os.listdir(fd))
                for name in names:
                    safe_part(name)
                    rel = prefix + "/" + name if prefix else name
                    st = lookup(fd, name)
                    demand(st is not None)
                    if rel in expected_dirs:
                        demand(stat.S_ISDIR(st.st_mode))
                        observed_dirs.add(rel)
                        with child_dir(fd, name) as child:
                            inventory(child, rel)
                    elif rel in expected_files:
                        demand(stat.S_ISREG(st.st_mode) and st.st_nlink == 1)
                        observed_files.add(rel)
                    else:
                        raise Refused("KC_FEDERATION_SOURCE_CHANGED")
                after = os.fstat(fd)
                demand(identity(before) == identity(after) and before.st_mtime_ns == after.st_mtime_ns
                       and before.st_ctime_ns == after.st_ctime_ns and names == sorted(os.listdir(fd)))
            inventory(root)
            demand(observed_files == expected_files and observed_dirs == expected_dirs)
        confirm_pin(root_pin, root)
        if dest is not None:
            confirm_pin(dest_pin, dest)
        return {"files": sorted(files, key=lambda f:f["path"]), "directories": sorted(dirs)}
    finally:
        os.close(root)
        if dest is not None:
            os.close(dest)


def read_note(req):
    platform()
    pin, rel = req["source"], req["path"]
    parts = rel.split("/")
    for p in parts:
        safe_part(p)
    demand(parts[-1].endswith(".md"), "KC_FEDERATION_NOTE_NOT_FOUND")
    offset, max_bytes = req["offset"], req["maxBytes"]
    demand(type(offset) is int and type(max_bytes) is int and 0 <= offset and 1 <= max_bytes <= 65536,
           "KC_FEDERATION_RANGE_INVALID")
    with contextlib.ExitStack() as stack:
        fd = open_pin(pin)
        stack.callback(os.close, fd)
        root = fd
        for p in parts[:-1]:
            fd = stack.enter_context(child_dir(fd, p))
        before = lookup(fd, parts[-1])
        demand(before is not None and offset <= before.st_size, "KC_FEDERATION_RANGE_INVALID")
        data = read_file(fd, parts[-1], before, rel, page=(offset, offset+max_bytes))
        confirm_pin(pin, root)
        data["offset"] = offset
        data["nextOffset"] = offset+max_bytes if offset+max_bytes < data["bytes"] else None
        return data


def render(req):
    # Reuse the approved existing KC stock renderer and offline family
    # template/CSP helper. No network or shell.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from read_adapter import pinned_modules, present_graph, offline_html, forbid_network
    job = Path(req["job"]).resolve(strict=True)
    kc = Path(req["kcRoot"]).resolve(strict=True)
    pinned_modules(kc, job)
    sys.addaudithook(forbid_network)
    with contextlib.redirect_stdout(io.StringIO()):
        from vault_graph import render_graph_html, _serialize_graph_html_payload
        data = present_graph(req["data"], has_sample=False)
        data["vaultName"] = "Project Wiki + Shared Patterns"
        return {"html": offline_html(data, render_graph_html, _serialize_graph_html_payload)}


def main():
    try:
        req = json.load(sys.stdin)
        command = req.get("command")
        if os.name == "nt" and command in ("capture","read"):
            # -I excludes the script folder. All modules are fixed PAIR-owned siblings;
            # no source path, user configuration, or external module search is accepted.
            from importlib.util import spec_from_file_location, module_from_spec
            def sibling(name):
                spec=spec_from_file_location("pair_federated_"+name,Path(__file__).with_name(name+".py"))
                demand(spec is not None and spec.loader is not None, "KC_FEDERATION_RUNTIME_UNAVAILABLE")
                mod=module_from_spec(spec);spec.loader.exec_module(mod);return mod
            w=sibling("win_selected_notes"); writer=sibling("win_import_stage"); fed=sibling("win_local_federation")
            try:
                result=fed.run(req,w,writer,safe_part,SHARED_SECTIONS,LOCAL_TOP_FILES,LOCAL_POLICY_FILES)
            except (w.ReadBlocked,writer.ImportBlocked) as exc:
                # Fixed ordinary failure classes only; retain platform/shape distinction.
                mapping={"PLATFORM_READ_BOUNDARY_UNVERIFIED":"KC_DIRECTORY_PLATFORM_UNQUALIFIED",
                         "KC_STAGE_NOT_EMPTY":"KC_STAGE_NOT_EMPTY","FILE_NOT_ALLOWED":"KC_FEDERATION_FILE_NOT_ALLOWED",
                         "KC_FEDERATION_RANGE_INVALID":"KC_FEDERATION_RANGE_INVALID"}
                raise Refused(mapping.get(str(exc),"KC_FEDERATION_SOURCE_CHANGED")) from None
            except fed.FederationRefused as exc:
                raise Refused(str(exc)) from None
        else:
            result = capture(req) if command == "capture" else read_note(req) if command == "read" else render(req) if command == "render" else None
        demand(result is not None, "KC_FEDERATION_GRANT_REQUIRED")
        print(json.dumps({"ok": True, **result}, ensure_ascii=False))
    except Refused as exc:
        print(json.dumps({"ok":False,"error":str(exc)}))
    except Exception:
        print(json.dumps({"ok":False,"error":"KC_FEDERATION_SOURCE_CHANGED"}))


if __name__ == "__main__":
    main()
