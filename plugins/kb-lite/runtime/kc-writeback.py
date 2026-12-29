"""Transfer only reviewed native KC candidate deltas into the same vault.
No replacement of KC algorithms, no symlinks, no arbitrary destination, no
network. Caller validates operation-specific scope and persists the journal.
"""
import ctypes
import hashlib
import json
import os
import re
import stat
import sys


class Refused(Exception):
    pass


def need(condition, code):
    if not condition:
        raise Refused(code)


def idof(st):
    return [str(st.st_dev), str(st.st_ino)]


def open_pin(pin):
    fd = os.open(pin["path"], os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    if idof(os.fstat(fd)) != pin["identity"]:
        os.close(fd)
        raise Refused("KC_DIRECTORY_CHANGED")
    return fd


def segments(path, directory=False):
    need(isinstance(path, str), "KC_PATH_INVALID")
    if directory:
        need(path.endswith("/"), "KC_PATH_INVALID")
        path = path[:-1]
    pieces = path.split("/")
    need(all(p and p not in (".","..") and p.lower()!=".git"
             and not re.search(r'[\\/\x00-\x1f<>:"|?*]', p)
             and not p.endswith((" ","."))
             and not re.match(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)',p,re.I)
             for p in pieces), "KC_PATH_INVALID")
    need(not (pieces[0].lower()==".obsidian" and len(pieces)>1
              and pieces[1].lower() in ("plugins","community-plugins.json")), "KC_PATH_INVALID")
    return pieces


def file_parent(root, path, directory=False, allow_missing=False):
    parts = segments(path,directory)
    fd = os.dup(root)
    try:
        for part in parts[:-1]:
            try:
                next_fd = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            except FileNotFoundError:
                if allow_missing:
                    os.close(fd)
                    return None,parts[-1]
                raise
            os.close(fd)
            fd = next_fd
        return fd, parts[-1]
    except BaseException:
        os.close(fd)
        raise


def inspect_entry(root, path, directory=False):
    fd,name=file_parent(root,path,directory,allow_missing=True)
    if fd is None:
        return None,None
    try:
        try:
            if directory:
                st=os.stat(name,dir_fd=fd,follow_symlinks=False)
                need(stat.S_ISDIR(st.st_mode), "KC_WRITEBACK_CONFLICT")
                return "dir",st
            return inspect(fd,name)
        except FileNotFoundError:
            return None,None
    finally:
        os.close(fd)


def rename_exclusive(parent,temporary,name):
    # macOS SDK sys/stdio.h: renameatx_np(..., RENAME_EXCL=0x00000004)
    # One new file becomes visible atomically without overwriting any path.
    # A platform without the qualified primitive fails closed.
    need(sys.platform=="darwin","KC_WRITEBACK_CREATE_PLATFORM_UNQUALIFIED")
    libc=ctypes.CDLL(None,use_errno=True)
    try:rename=libc.renameatx_np
    except AttributeError:raise Refused("KC_WRITEBACK_CREATE_PLATFORM_UNQUALIFIED")
    rename.argtypes=[ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint]
    rename.restype=ctypes.c_int
    if rename(parent,os.fsencode(temporary),parent,os.fsencode(name),0x00000004)!=0:
        raise Refused("KC_WRITEBACK_CONFLICT")


def inspect(parent, name):
    original = os.stat(name, dir_fd=parent, follow_symlinks=False)
    need(stat.S_ISREG(original.st_mode) and original.st_nlink == 1, "KC_FILE_NOT_ALLOWED")
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, "O_NONBLOCK", 0), dir_fd=parent)
    try:
        first = os.fstat(fd)
        need(idof(first) == idof(original) and first.st_nlink == 1, "KC_FILE_CHANGED")
        h = hashlib.sha256()
        while chunk := os.read(fd, 1024 * 1024):
            h.update(chunk)
        last = os.fstat(fd)
        named = os.stat(name, dir_fd=parent, follow_symlinks=False)
        need(idof(first) == idof(last) == idof(named) and first.st_size == last.st_size
             and first.st_mtime_ns == last.st_mtime_ns and first.st_ctime_ns == last.st_ctime_ns
             and last.st_nlink == named.st_nlink == 1, "KC_FILE_CHANGED")
        return h.hexdigest(), last
    finally:
        os.close(fd)


def same_stat(a, b):
    return idof(a) == idof(b) and a.st_size == b.st_size and a.st_mtime_ns == b.st_mtime_ns and a.st_ctime_ns == b.st_ctime_ns


def clean_known_temp(root, path, name, reviewed_dirs, allow):
    """After an explicit recovery only, remove the journal's own uniquely
    named partial temp if it exactly matches a prefix of a reviewed image."""
    parent, _ = file_parent(root, path, allow_missing=True)
    if parent is None:return
    try:
        try:
            info = os.stat(name, dir_fd=parent, follow_symlinks=False)
        except FileNotFoundError:
            return
        need(allow and stat.S_ISREG(info.st_mode) and info.st_nlink==1, "KC_WRITEBACK_TEMP_CONFLICT")
        matches=False
        partial=os.open(name,os.O_RDONLY|os.O_NOFOLLOW,dir_fd=parent)
        try:
            for candidate in reviewed_dirs:
                cp,cn=file_parent(candidate,path,allow_missing=True)
                if cp is None:continue
                try:
                    try:reference=os.open(cn,os.O_RDONLY|os.O_NOFOLLOW,dir_fd=cp)
                    except FileNotFoundError:continue
                    try:
                        if info.st_size>os.fstat(reference).st_size:
                            continue
                        os.lseek(partial,0,os.SEEK_SET)
                        matches=True
                        while block:=os.read(partial,1024*1024):
                            data=b""
                            while len(data)<len(block):
                                chunk=os.read(reference,len(block)-len(data))
                                if not chunk:break
                                data+=chunk
                            if data!=block:
                                matches=False;break
                    finally:
                        os.close(reference)
                finally:
                    os.close(cp)
                if matches:break
            final=os.fstat(partial)
            named=os.stat(name,dir_fd=parent,follow_symlinks=False)
            need(matches and same_stat(info,final) and same_stat(info,named), "KC_WRITEBACK_TEMP_CONFLICT")
        finally:
            os.close(partial)
        os.unlink(name,dir_fd=parent)
        os.fsync(parent)
    finally:
        os.close(parent)


def run(req, applied):
    need(all(f in os.supports_dir_fd for f in (os.open, os.stat, os.unlink, os.mkdir, os.rmdir))
         and hasattr(os, "O_NOFOLLOW") and hasattr(os, "O_DIRECTORY"), "KC_DIRECTORY_PLATFORM_UNQUALIFIED")
    root = open_pin(req["binding"])
    target = open_pin(req["target"])
    alternate = open_pin(req["alternateTarget"]) if req.get("alternateTarget") else None
    try:
        # All changes: exact preflight, then individually durable operations.
        # New folders first, then files, then empty directory removals.
        # The already durable journal covers interruption of any operation.
        plan=[]
        seen=set()
        for change in req["changes"]:
            path=change["path"]
            directory=change.get("directory") is True
            pieces=segments(path,directory)
            key="/".join(pieces).casefold()
            need(key not in seen,"KC_WRITEBACK_INVALID")
            seen.add(key)
            kind=change.get("kind")
            before,after=change["beforeSha"],change["afterSha"]
            digest=lambda x:isinstance(x,str) and re.fullmatch(r"[a-f0-9]{64}",x)
            if directory:
                need(kind in ("added","deleted") and before is None and after is None,"KC_WRITEBACK_INVALID")
                old,wanted=(None,"dir") if kind=="added" else ("dir",None)
            else:
                need((kind=="added" and before is None and digest(after))
                     or (kind=="deleted" and digest(before) and after is None)
                     or (kind=="modified" and digest(before) and digest(after) and before!=after),"KC_WRITEBACK_INVALID")
                old,wanted=before,after
                temporary=change.get("temporary")
                need(isinstance(temporary,str) and re.fullmatch(r"\.pair-kc-writeback-tmp_[a-f0-9]{32}",temporary),"KC_WRITEBACK_INVALID")
                clean_known_temp(root,path,temporary,[x for x in (target,alternate) if x is not None],req.get("resume") is True)
            current,initial=inspect_entry(root,path,directory)
            chosen,_=inspect_entry(target,path,directory)
            need(chosen==wanted,"KC_WRITEBACK_SOURCE_CHANGED")
            need(current==old or req.get("resume") is True and current==wanted,"KC_WRITEBACK_CONFLICT")
            plan.append((change,old,wanted,initial,current==wanted))
        def order(p):
            c=p[0]
            if c.get("directory") is True:
                return (0 if c["kind"]=="added" else 2,c["path"].count("/")*(1 if c["kind"]=="added" else -1),c["path"])
            return (1,0,c["path"])
        for change,old,wanted,initial,skip in sorted(plan,key=order):
            if skip:continue
            path=change["path"]
            directory=change.get("directory") is True
            rd,rn=file_parent(root,path,directory)
            created=False
            temporary=change.get("temporary")
            try:
                current,st=inspect_entry(root,path,directory)
                need(current==old,"KC_WRITEBACK_CONFLICT")
                if initial is not None:
                    need(st is not None and (idof(initial)==idof(st) if directory else same_stat(initial,st)), "KC_WRITEBACK_CONFLICT")
                if directory:
                    if wanted=="dir":
                        os.mkdir(rn,0o700,dir_fd=rd)
                    else:
                        # Never recursively delete; unrelated child means conflict.
                        os.rmdir(rn,dir_fd=rd)
                elif wanted is None:
                    # Explicitly reviewed deletion of a single regular file.
                    # Same exclusive-writer precondition as one-file replace.
                    actual,last=inspect(rd,rn)
                    need(actual==old and same_stat(st,last),"KC_WRITEBACK_CONFLICT")
                    os.unlink(rn,dir_fd=rd)
                else:
                    sd,sn=file_parent(target,path)
                    try:
                        source=os.open(sn,os.O_RDONLY|os.O_NOFOLLOW,dir_fd=sd)
                        try:
                            mode=stat.S_IMODE(st.st_mode)&0o777 if st is not None else change.get("afterMode")
                            if type(mode) is not int or mode<0 or mode>0o777:mode=0o600
                            out=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,mode,dir_fd=rd)
                            created=True
                            try:
                                h=hashlib.sha256()
                                while chunk:=os.read(source,1024*1024):
                                    h.update(chunk)
                                    remain=memoryview(chunk)
                                    while remain:remain=remain[os.write(out,remain):]
                                need(h.hexdigest()==wanted,"KC_WRITEBACK_SOURCE_CHANGED")
                                os.fchmod(out,mode)
                                os.fsync(out)
                            finally:os.close(out)
                        finally:os.close(source)
                    finally:os.close(sd)
                    if old is None:
                        # RENAME_EXCL guarantees no overwrite even if a
                        # non-cooperating writer adds the name after preflight.
                        need(inspect_entry(root,path)[0] is None,"KC_WRITEBACK_CONFLICT")
                        rename_exclusive(rd,temporary,rn)
                    else:
                        actual,last=inspect(rd,rn)
                        need(actual==old and same_stat(st,last),"KC_WRITEBACK_CONFLICT")
                        os.replace(temporary,rn,src_dir_fd=rd,dst_dir_fd=rd)
                    created=False
                applied.append(path)
                os.fsync(rd)
                need(inspect_entry(root,path,directory)[0]==wanted,"KC_WRITEBACK_CONFLICT")
            finally:
                try:
                    if created:os.unlink(temporary,dir_fd=rd)
                except FileNotFoundError:pass
                os.close(rd)
        check=open_pin(req["binding"]);os.close(check)
    finally:
        if alternate is not None:os.close(alternate)
        os.close(target)
        os.close(root)


if __name__ == "__main__":
    applied = []
    try:
        request=json.load(sys.stdin)
        if os.name=="nt" and "windowsPlan" in request:
            # Internal typed request from the existing approved transaction
            # coordinator; no separate Windows launcher or product enable flag.
            from importlib.util import module_from_spec, spec_from_file_location
            from pathlib import Path
            def sibling(label,filename):
                spec=spec_from_file_location(label,Path(__file__).with_name(filename))
                need(spec is not None and spec.loader is not None,"KC_DIRECTORY_PLATFORM_UNQUALIFIED")
                module=module_from_spec(spec);spec.loader.exec_module(module);return module
            windows=sibling("pair_writeback_notes","win_selected_notes.py")
            stage=sibling("pair_writeback_stage","win_import_stage.py")
            retained=sibling("pair_retained_writeback","win_retained_writeback.py")
            try:result=retained.run(request,windows,stage,segments)
            except retained.Pending as error:raise Refused(str(error)) from None
            print(json.dumps(result))
        else:
            run(request, applied)
            print(json.dumps({"ok": True, "appliedCount": len(applied)}))
    except Refused as error:
        print(json.dumps({"ok": False, "error": str(error), "appliedCount": len(applied)}))
        sys.exit(1)
    except (OSError, KeyError, ValueError, TypeError):
        print(json.dumps({"ok": False, "error": "KC_WRITEBACK_INTERRUPTED", "appliedCount": len(applied)}))
        sys.exit(1)
