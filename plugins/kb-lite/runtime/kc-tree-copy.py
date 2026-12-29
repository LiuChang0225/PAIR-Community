"""Copy a KC vault or export into an explicitly chosen new local directory.
POSIX directory capabilities are never returned to the caller/Agent. No network,
subprocess, symlink, hardlink, automatic plugin activation, or overwrite.
"""
import hashlib
import json
import os
import re
import stat
import sys


INCOMPLETE = 'PAIR-EXPORT-INCOMPLETE.txt'


class CopyError(Exception):
    pass


def demand(ok, code):
    if not ok:
        raise CopyError(code)


def identity(st):
    return [str(st.st_dev), str(st.st_ino)]


def same_file(a, b):
    return (
        identity(a) == identity(b)
        and a.st_size == b.st_size
        and a.st_mtime_ns == b.st_mtime_ns
        and a.st_ctime_ns == b.st_ctime_ns
        and a.st_nlink == b.st_nlink == 1
        and stat.S_ISREG(b.st_mode)
    )


def part_ok(name):
    demand(
        isinstance(name, str) and name not in ("", ".", "..")
        and name.lower() != ".git"
        and not re.search(r'[\\/\x00-\x1f<>:"|?*]', name)
        and not name.endswith((" ", "."))
        and not re.match(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)', name, re.I),
        "KC_PATH_INVALID",
    )


def open_pin(pin):
    demand(isinstance(pin, dict) and isinstance(pin.get("path"), str)
           and os.path.isabs(pin["path"]), "KC_DIRECTORY_GRANT_REQUIRED")
    demand(pin["path"] != os.path.dirname(pin["path"]), "KC_DIRECTORY_GRANT_REQUIRED")
    fd = os.open(pin["path"], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    if identity(os.fstat(fd)) != pin.get("identity"):
        os.close(fd)
        raise CopyError("KC_DIRECTORY_CHANGED")
    return fd


def check_pin(pin, fd):
    other = open_pin(pin)
    try:
        demand(identity(os.fstat(fd)) == identity(os.fstat(other)), "KC_DIRECTORY_CHANGED")
    finally:
        os.close(other)


def main(request):
    if os.name == "nt" and any(mode in request for mode in ("windowsPrivateImport","windowsDocumentFolder","windowsBoundRead","windowsPatternPull","windowsShareInput","windowsNewExport")):
        # Only fixed PAIR-owned siblings are loaded. -I excludes the script directory.
        from importlib.util import module_from_spec, spec_from_file_location
        from pathlib import Path
        def sibling(label, filename):
            spec = spec_from_file_location(label, Path(__file__).with_name(filename))
            demand(spec is not None and spec.loader is not None, "KC_DIRECTORY_PLATFORM_UNQUALIFIED")
            module = module_from_spec(spec); spec.loader.exec_module(module)
            return module
        windows = sibling("pair_import_read", "win_selected_notes.py")
        stage = sibling("pair_private_import", "win_import_stage.py")
        try:
            if "windowsNewExport" in request:
                export = sibling("pair_new_export", "win_export_new_tree.py")
                return export.run(request, windows, stage, part_ok, INCOMPLETE)
            # In a trusted existing-directory transaction, each private
            # created child must be observed before copying any approved bytes.
            extra=any(isinstance(value,dict) and value.get("verifyPrivateEntries") is True
                      for key,value in request.items() if key.startswith("windows"))
            privacy=sibling("pair_private_entry_access","win_private_storage.py") if extra else None
            return stage.capture(request, windows, part_ok, INCOMPLETE,privacy=privacy)
        except stage.ImportBlocked as error:
            code = str(error)
            if "windowsNewExport" in request and code == "KC_PRIVATE_IMPORT_NOT_CONFIRMED": code = "KC_EXPORT_INCOMPLETE"
            raise CopyError(code) from None
        except windows.ReadBlocked as error:
            classified = {"FILE_NOT_ALLOWED":"KC_FILE_NOT_ALLOWED", "VAULT_CHANGED":"KC_DIRECTORY_CHANGED",
                          "SOURCE_CHANGED":"KC_FILE_CHANGED", "PLATFORM_READ_BOUNDARY_UNVERIFIED":"KC_DIRECTORY_PLATFORM_UNQUALIFIED"}
            raise CopyError(classified.get(str(error), "KC_EXPORT_INCOMPLETE" if "windowsNewExport" in request else "KC_PRIVATE_IMPORT_NOT_CONFIRMED")) from None
    demand(all(f in os.supports_dir_fd for f in (os.open, os.stat, os.mkdir))
           and os.listdir in os.supports_fd and hasattr(os, "O_NOFOLLOW")
           and hasattr(os, "O_DIRECTORY"), "KC_DIRECTORY_PLATFORM_UNQUALIFIED")
    source, destination = request["source"], request["destination"]
    source_fd = open_pin(source)
    parent_fd = open_pin(destination)
    dest_fd = parent_fd
    files, dirs, excluded = [], [], []
    try:
        if request.get("finalize") is True:
            return finalize_export(request, source_fd, parent_fd)

        demand(identity(os.fstat(source_fd)) != identity(os.fstat(parent_fd)), "KC_DIRECTORY_CHANGED")
        new_name = request.get("newName")
        if new_name is not None:
            part_ok(new_name)
            demand(not new_name.startswith("."), "KC_PATH_INVALID")
            # Only a fresh directory is created; existing files/directories are
            # not overwritten. On an interruption it is reported incomplete.
            os.mkdir(new_name, mode=0o700, dir_fd=parent_fd)
            dest_fd = os.open(new_name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent_fd)
            marker = os.open(INCOMPLETE, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=dest_fd)
            try:
                content = ('PAIR export incomplete; do not open as a finished vault.\n'+request['exportId']+'\n').encode('utf-8')
                while content:
                    content = content[os.write(marker, content):]
                os.fsync(marker)
            finally:
                os.close(marker)
            os.fsync(dest_fd)
            os.fsync(parent_fd)
        else:
            demand(not os.listdir(dest_fd), "KC_STAGE_NOT_EMPTY")
        seen = set()

        def copy_dir(src, dst, parts=()):
            initial = os.fstat(src)
            names = sorted(os.listdir(src))
            for name in names:
                if not parts and name.lower() == ".git" and request.get("excludeGit") is True:
                    excluded.append(".git")
                    continue
                part_ok(name)
                demand(not (not parts and name==INCOMPLETE), 'KC_EXPORT_INCOMPLETE')
                rel_parts = (*parts, name)
                rel = "/".join(rel_parts)
                demand(not (rel_parts[0].lower() == ".obsidian" and len(rel_parts) >= 2
                            and rel_parts[1].lower() in ("plugins", "community-plugins.json")),
                       "KC_EXTERNAL_PLUGIN_DATA_NOT_IMPORTED")
                import unicodedata
                key = unicodedata.normalize("NFC", rel).casefold()
                demand(key not in seen, "KC_PATH_COLLISION")
                seen.add(key)
                before = os.stat(name, dir_fd=src, follow_symlinks=False)
                if stat.S_ISDIR(before.st_mode):
                    child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=src)
                    try:
                        demand(identity(before) == identity(os.fstat(child)), "KC_DIRECTORY_CHANGED")
                        os.mkdir(name, mode=0o700, dir_fd=dst)
                        output = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=dst)
                        dirs.append(rel)
                        try:
                            copy_dir(child, output, rel_parts)
                        finally:
                            os.close(output)
                        demand(identity(os.stat(name, dir_fd=src, follow_symlinks=False)) == identity(os.fstat(child)),
                               "KC_DIRECTORY_CHANGED")
                    finally:
                        os.close(child)
                elif stat.S_ISREG(before.st_mode):
                    demand(before.st_nlink == 1, "KC_FILE_NOT_ALLOWED")
                    inp = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, "O_NONBLOCK", 0), dir_fd=src)
                    try:
                        demand(same_file(before, os.fstat(inp)), "KC_FILE_CHANGED")
                        out = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=dst)
                        try:
                            h = hashlib.sha256()
                            size = 0
                            while True:
                                chunk = os.read(inp, 1024 * 1024)
                                if not chunk:
                                    break
                                h.update(chunk)
                                size += len(chunk)
                                shifted = memoryview(chunk)
                                while shifted:
                                    shifted = shifted[os.write(out, shifted):]
                            demand(size == before.st_size and same_file(before, os.fstat(inp))
                                   and same_file(before, os.stat(name, dir_fd=src, follow_symlinks=False)), "KC_FILE_CHANGED")
                            os.fsync(out)
                            files.append({"path": rel, "sha": h.hexdigest(), "size": size, "mode": stat.S_IMODE(before.st_mode) & 0o777})
                        finally:
                            os.close(out)
                    finally:
                        os.close(inp)
                else:
                    raise CopyError("KC_FILE_NOT_ALLOWED")
            current = os.fstat(src)
            demand(identity(initial) == identity(current) and initial.st_mtime_ns == current.st_mtime_ns
                   and initial.st_ctime_ns == current.st_ctime_ns and names == sorted(os.listdir(src)), "KC_DIRECTORY_CHANGED")
            os.fsync(dst)

        copy_dir(source_fd, dest_fd)
        check_pin(source, source_fd)
        check_pin(destination, parent_fd)
        if new_name is not None:
            named = os.stat(new_name, dir_fd=parent_fd, follow_symlinks=False)
            demand(stat.S_ISDIR(named.st_mode) and identity(named) == identity(os.fstat(dest_fd)), "KC_DIRECTORY_CHANGED")
            os.fsync(parent_fd)
        return {"ok": True, "files": files, "directories": dirs, "excluded": excluded, "exportChildIdentity": identity(os.fstat(dest_fd)) if new_name is not None else None}
    finally:
        if dest_fd != parent_fd:
            os.close(dest_fd)
        os.close(parent_fd)
        os.close(source_fd)


def finalize_export(req, source_fd, parent_fd):
    """The marker is removed ONLY after the real destination matches every
    copied file and directory, not merely because the copier returned."""
    name = req["newName"]
    part_ok(name)
    child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent_fd)
    try:
        demand(identity(os.fstat(child)) == req["exportChildIdentity"], "KC_DIRECTORY_CHANGED")
        marker = os.open(INCOMPLETE, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=child)
        try:
            demand(os.read(marker, 4096) == ('PAIR export incomplete; do not open as a finished vault.\n'+req['exportId']+'\n').encode('utf-8'), "KC_EXPORT_MARKER_CHANGED")
        finally:
            os.close(marker)
        actual_files, actual_dirs = [], []
        def verify(fd, parts=()):
            initial = os.fstat(fd)
            names = sorted(os.listdir(fd))
            for item in names:
                if not parts and item == INCOMPLETE:
                    continue
                part_ok(item)
                rel = "/".join((*parts,item))
                old = os.stat(item, dir_fd=fd, follow_symlinks=False)
                if stat.S_ISDIR(old.st_mode):
                    other = os.open(item, os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW, dir_fd=fd)
                    try:
                        demand(identity(old)==identity(os.fstat(other)), "KC_DIRECTORY_CHANGED")
                        actual_dirs.append(rel)
                        verify(other,(*parts,item))
                    finally:
                        os.close(other)
                else:
                    demand(stat.S_ISREG(old.st_mode) and old.st_nlink==1, "KC_FILE_NOT_ALLOWED")
                    inp=os.open(item,os.O_RDONLY|os.O_NOFOLLOW|getattr(os,"O_NONBLOCK",0),dir_fd=fd)
                    try:
                        demand(same_file(old,os.fstat(inp)), "KC_FILE_CHANGED")
                        h=hashlib.sha256()
                        while chunk:=os.read(inp,1024*1024):h.update(chunk)
                        demand(same_file(old,os.fstat(inp)) and same_file(old,os.stat(item,dir_fd=fd,follow_symlinks=False)), "KC_FILE_CHANGED")
                        actual_files.append((rel,h.hexdigest()))
                    finally:
                        os.close(inp)
            current=os.fstat(fd)
            demand(identity(initial)==identity(current) and initial.st_mtime_ns==current.st_mtime_ns and names==sorted(os.listdir(fd)), "KC_DIRECTORY_CHANGED")
        verify(child)
        expected=[(f['path'],f['sha']) for f in req["expectedFiles"]]
        demand(sorted(actual_files)==sorted(expected) and sorted(actual_dirs)==sorted(req["expectedDirectories"]), "KC_EXPORT_DIGEST_CHANGED")
        check_pin(req["source"],source_fd)
        check_pin(req["destination"],parent_fd)
        demand(identity(os.stat(name,dir_fd=parent_fd,follow_symlinks=False))==identity(os.fstat(child)), "KC_DIRECTORY_CHANGED")
        os.unlink(INCOMPLETE,dir_fd=child)
        os.fsync(child);os.fsync(parent_fd)
        return {"ok": True, "published": True}
    finally:
        os.close(child)


if __name__ == "__main__":
    try:
        print(json.dumps(main(json.load(sys.stdin))))
    except CopyError as error:
        print(json.dumps({"ok": False, "error": str(error)}))
        sys.exit(1)
    except (OSError, KeyError, TypeError, ValueError, RuntimeError):
        # Do not reveal machine paths or partial file names in an error.
        print(json.dumps({"ok": False, "error": "KC_DIRECTORY_COPY_FAILED"}))
        sys.exit(1)
