"""Meeting owner only: held NTFS directory identity+ACL; FlushFileBuffers and
same-handle readback for already committed dirty files. No writes, rename,
deletion, ACL change, elevation or directory fsync claim.
Uses exact adjacent public host verifier's existing security/identity code.
"""
from contextlib import ExitStack, contextmanager
import ctypes as C
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import sys
from types import ModuleType

HELPERS = {
    "win_private_storage.py": "57205b3dcbcec60581254d7623029609ab8facca487cd063edc9e6f8f5f5fbd6",
    "win_selected_notes.py": "8666850226e5c742891b329258e40b6bd324ed996605ae49f8fe7e2b932618b4",
}
UUID = r"[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}"
HASH = re.compile(r"[0-9a-f]{64}")
MAX_REQUEST = 32 * 1024 * 1024


def need(ok):
    if not ok:
        raise ValueError("MEETING_UPDATE_NATIVE_STORAGE_UNCONFIRMED")


def helper(root, name):
    # Execute exactly the verified bytes rather than a subsequent path import.
    path = root / name
    data = path.read_bytes()
    need(hashlib.sha256(data).hexdigest() == HELPERS[name])
    module = ModuleType(name[:-3])
    module.__file__ = str(path)
    exec(compile(data, str(path), "exec"), module.__dict__)
    return module


def path_check(raw):
    need(isinstance(raw, str) and 0 < len(raw) <= 32767)
    p = PureWindowsPath(raw)
    need(str(p) == raw and re.fullmatch(r"[A-Za-z]:\\", p.anchor))
    need(all(x not in (".", "..") and not any(c in x for c in "\x00:/\\")
             and not os.path.isreserved(x) for x in p.parts[1:]))
    return p


def pin_check(pin):
    need(isinstance(pin, dict) and set(pin) == {"dev", "ino", "birth"})
    need(all(isinstance(v, str) and re.fullmatch(r"[0-9]{1,32}", v) for v in pin.values()))


def observe(req, root):
    need(sys.platform == "win32" and C.sizeof(C.c_void_p) == 8)
    need(set(req) == {"mode", "profile", "dataRoot", "pid", "writer", "directories", "files"})
    mode = req["mode"]
    need(mode in ("drain", "before-release", "released"))
    profile, data = path_check(req["profile"]), path_check(req["dataRoot"])
    need(profile.name == "profile" and profile.parent != PureWindowsPath(profile.anchor))
    need(data == profile / "pair" / "meetings" and os.environ.get("DSH_HOME") == str(profile))
    need(isinstance(req["pid"], int) and 0 < req["pid"] <= 0xffffffff)
    need(isinstance(req["directories"], list) and 1 <= len(req["directories"]) <= 201)
    directories = {}
    for row in req["directories"]:
        need(isinstance(row, list) and len(row) == 2)
        path, pin = row
        path = path_check(path); pin_check(pin)
        need(path == data or (path.parent == data and re.fullmatch(UUID, path.name)))
        need(path not in directories); directories[path] = pin
    need(data in directories)
    need(isinstance(req["files"], list) and len(req["files"]) <= 100000)
    files={}
    for row in req["files"]:
        need(isinstance(row, list) and len(row) == 3)
        path, pin, digest = row; path = path_check(path); pin_check(pin)
        need(path.parent in directories and path not in files)
        need((path.parent == data and re.fullmatch(UUID + r"\.json", path.name)) or
             (path.parent.parent == data and re.fullmatch(UUID, path.parent.name)
              and re.fullmatch(r"(?:0|[1-9][0-9]*)\.pcm", path.name)))
        need(isinstance(digest, str) and HASH.fullmatch(digest))
        files[path]=(pin,digest)
    if mode != "released":
        pin_check(req["writer"])
        if mode == "before-release": need(not files)
    else:
        need(req["writer"] is None and not files)
    native=helper(root,"win_selected_notes.py")
    security=helper(root,"win_private_storage.py")
    api=native.Api(); acl=security.OrdinaryAccess()
    kernel=C.WinDLL("kernel32.dll",use_last_error=True,winmode=0x800)
    flush=kernel.FlushFileBuffers;flush.argtypes=[native.H];flush.restype=C.c_int
    seek=kernel.SetFilePointerEx;seek.argtypes=[native.H,C.c_int64,C.c_void_p,native.U32];seek.restype=C.c_int

    @contextmanager
    def held_child(parent,name,directory,private,write=False,optional=False):
        # Same proven NT relative-entry primitive: no reparse traversal, no
        # create/open-always, no DELETE/ACL-write. Keep name from rename/delete
        # while this handle is live; dirty files exclude concurrent writers.
        encoded=name.encode("utf-16le")
        need(os.path.isreserved(name) is False and len(encoded)<=510)
        text=C.create_unicode_buffer(name,len(encoded)//2+1)
        u=native.UnicodeString(len(encoded),len(encoded)+2,C.cast(text,native.H))
        obj=native.Attributes(C.sizeof(native.Attributes),parent,C.pointer(u),0x40,None,None)
        out=native.H();ios=native.IoStatus()
        access=native.ATTR|native.SYNCHRONIZE|(0x20000 if private else 0)
        if directory: access |= native.TRAVERSE
        elif write: access |= 0xC0000000  # GENERIC_READ|GENERIC_WRITE for FlushFileBuffers
        else: access |= 1
        share=3 if directory else 1
        opts=0x00200000|0x20|(0x1 if directory else 0x40)
        status=api.open(C.byref(out),access,C.byref(obj),C.byref(ios),share,opts)
        if optional and (status & 0xffffffff) in (0xc0000034,0xc000003a):
            yield None
            return
        need(status == 0 and out.value)
        try:
            yield out.value
        finally:
            need(api.close(out.value))

    def observed(h,directory,private,user,query):
        attr=security.AttrInfo()
        need(api.extra(h,9,C.byref(attr),C.sizeof(attr)) and not attr.tag
             and not attr.attrs&security.UNSUPPORTED_ATTRS)
        full,legacy,size_mtime=api.checked(h,directory)
        need(int(full["volume"],16)!=0)
        owner=acl.checked_acl(h,user,query,directory) if private else None
        return full,legacy,size_mtime,owner

    def digest_file(h,size):
        need(seek(h,0,None,0))
        total=0; digest=hashlib.sha256(); buf=C.create_string_buffer(1024*1024)
        while total < size:
            n=native.U32()
            need(api.read(h,buf,min(len(buf),size-total+1),C.byref(n),None)
                 and 0<n.value<=min(len(buf),size-total))
            digest.update(buf.raw[:n.value]);total+=n.value
        return digest.hexdigest()

    root_rows={};receipt=hashlib.sha256();count=0
    def add_receipt(row):
        receipt.update(json.dumps(row,sort_keys=True,separators=(",",":")).encode()+b"\n")

    with ExitStack() as stack:
        user_buffer,user,query,elevated=acl.token(stack)
        drive=stack.enter_context(api.drive_root(profile.anchor))
        parent=drive;current=PureWindowsPath(profile.anchor)
        # Hold every ancestor while active; verify ordinary private ACL from
        # the existing trusted profile's parent down to the meeting store.
        for part in data.parts[1:]:
            current=current/part
            private=current==profile.parent or profile.parent in current.parents
            parent=stack.enter_context(held_child(parent,part,True,private))
            obs=observed(parent,True,private,user,query)
            if current==data:need(obs[1]==directories[data])
            root_rows[current]=(parent,private,obs)
        data_handle=parent
        held={data:data_handle}
        for path,pin in sorted(directories.items(),key=lambda x:str(x[0])):
            if path==data:continue
            h=stack.enter_context(held_child(data_handle,path.name,True,True))
            obs=observed(h,True,True,user,query);need(obs[1]==pin)
            root_rows[path]=(h,True,obs);held[path]=h
        writer=stack.enter_context(held_child(data_handle,"writer.lock",False,True,optional=mode=="released"))
        if mode=="released":
            need(writer is None)
        else:
            writer_obs=observed(writer,False,True,user,query)
            need(writer_obs[1]==req["writer"] and writer_obs[2][0]==len(str(req["pid"])+"\n"))
            expected=hashlib.sha256((str(req["pid"])+"\n").encode()).hexdigest()
            need(digest_file(writer,writer_obs[2][0])==expected)
        for path,(pin,digest) in sorted(files.items(),key=lambda x:str(x[0])):
            with held_child(held[path.parent],path.name,False,True,write=True) as h:
                before=observed(h,False,True,user,query)
                need(before[1]==pin and digest_file(h,before[2][0])==digest)
                # Native ordinary file flush only: no volume/directory flush,
                # no write-through equivalence or new publication authority.
                need(flush(h))
                need(digest_file(h,before[2][0])==digest
                     and observed(h,False,True,user,query)==before)
                add_receipt([str(path.relative_to(data)),before[0],digest,"file-flushed-readback"])
                count+=1
        for path,(h,private,before) in root_rows.items():
            after=observed(h,True,private,user,query)
            # Directory mtime/size is independent of file data flush; bind the
            # held physical ID and ACL classification, not a fake dir fsync.
            need(after[:2]==before[:2] and after[3]==before[3])
            if path in directories:
                add_receipt([str(path.relative_to(data)),after[0],"directory-identity-observed"])
        if mode!="released":
            need(observed(writer,False,True,user,query)==writer_obs
                 and digest_file(writer,writer_obs[2][0])==expected)
        add_receipt([mode,"ordinary-file-flush-only","no-directory-fsync-or-power-loss-claim"])
    return {"ok":True,"mode":mode,"files":count,"directories":len(directories),
            "sha256":receipt.hexdigest(),"directoryFsync":False,"powerLossQualified":False}


if __name__ == "__main__":
    try:
        need(len(sys.argv)==2)
        root=Path(sys.argv[1])
        raw=sys.stdin.buffer.read(MAX_REQUEST+1);need(len(raw)<=MAX_REQUEST)
        result=observe(json.loads(raw),root)
    except Exception:
        result={"ok":False}
    print(json.dumps(result,separators=(",",":")))
