"""Windows-only read backend for one PAIR-selected, published KC Wiki.

Internal file primitives: no server, shell, machine configuration, writes or
privilege adjustments. Python and Node expose *different* Windows stat shapes;
their independently obtained identities are checked, never truncated into one.
"""
from contextlib import ExitStack, contextmanager
import ctypes as c
import os
from pathlib import Path
import struct
from typing import NamedTuple


class ReadBlocked(ValueError):
    """Only stable, non-sensitive classifications cross the read bridge."""


def stop(code):
    raise ReadBlocked(code)


def directory_records(buffer):
    """FILE_ID_EXTD_DIR_INFO variable-length records. All offsets are bytes."""
    pos = 0
    while True:
        if pos + 88 > len(buffer):
            stop("VAULT_CHANGED")
        step = struct.unpack_from("<I", buffer, pos)[0]
        attrs, size = struct.unpack_from("<II", buffer, pos + 56)
        end = pos + step if step else len(buffer)
        if (size < 2 or size % 2 or pos + 88 + size > end or end > len(buffer)
                or (step and step % 8)):
            stop("VAULT_CHANGED")
        name = buffer[pos + 88:pos + 88 + size].decode("utf-16le", errors="strict")
        if name not in (".", ".."):
            yield name, attrs, buffer[pos + 72:pos + 88].hex()
        if not step:
            return
        pos = end


U32, U64, H, PTR = c.c_uint32, c.c_uint64, c.c_void_p, c.POINTER
INVALID = H(-1).value
DIR, REPARSE = 0x10, 0x400
ATTR, SYNCHRONIZE, LIST, TRAVERSE = 0x80, 0x100000, 1, 0x20
ROOT_FILES = frozenset(("index.md","purpose.md","log.md","README.md"))
LIMIT_FILE = 512 * 1024


class UnicodeString(c.Structure):
    _fields_ = [("length",c.c_ushort),("capacity",c.c_ushort),("data",H)]


class Attributes(c.Structure):
    _fields_ = [("size",U32),("root",H),("name",PTR(UnicodeString)),("flags",U32),
                ("security_descriptor",H),("security_qos",H)]


class IoStatus(c.Structure):
    # The first NTSTATUS/pointer union occupies one pointer-sized slot.
    _fields_ = [("status",H),("information",c.c_size_t)]


class Filetime(c.Structure):
    _fields_ = [("lo",U32),("hi",U32)]

    def ticks(self):
        return self.hi << 32 | self.lo


class Legacy(c.Structure):
    _fields_ = [("attrs",U32),("created",Filetime),("accessed",Filetime),("written",Filetime),
                ("serial",U32),("size_hi",U32),("size_lo",U32),("links",U32),
                ("index_hi",U32),("index_lo",U32)]


class FileId(c.Structure):
    _fields_ = [("volume",U64),("identifier",c.c_ubyte * 16)]


class Entry(NamedTuple):
    handle: int
    plane: str


class Api:
    def __init__(self):
        if os.name != "nt" or not getattr(os.path,"isreserved",None):
            stop("PLATFORM_READ_BOUNDARY_UNVERIFIED")
        # No searching the selected vault, current directory or user PATH for DLLs.
        k = c.WinDLL("kernel32.dll",use_last_error=True,winmode=0x800)
        nt = c.WinDLL("ntdll.dll",use_last_error=True,winmode=0x800)
        def bind(lib,name,result,*args):
            f=getattr(lib,name); f.restype=result; f.argtypes=args; return f
        self.drive=bind(k,"GetDriveTypeW",U32,c.c_wchar_p)
        self.fd=bind(k,"CreateFileW",H,c.c_wchar_p,U32,U32,H,U32,U32,H)
        self.volume=bind(k,"GetVolumeInformationByHandleW",c.c_int,H,c.c_wchar_p,U32,PTR(U32),
                         PTR(U32),PTR(U32),c.c_wchar_p,U32)
        self.open=bind(nt,"NtOpenFile",c.c_int32,PTR(H),U32,PTR(Attributes),PTR(IoStatus),U32,U32)
        self.ftype=bind(k,"GetFileType",U32,H)
        self.info=bind(k,"GetFileInformationByHandle",c.c_int,H,PTR(Legacy))
        self.extra=bind(k,"GetFileInformationByHandleEx",c.c_int,H,c.c_int,H,U32)
        self.read=bind(k,"ReadFile",c.c_int,H,H,U32,PTR(U32),H)
        self.close=bind(k,"CloseHandle",c.c_int,H)

    @contextmanager
    def drive_root(self, path):
        if len(path)!=3 or path[0] not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" or path[1:]!=":\\" or self.drive(path)!=3:
            stop("PLATFORM_READ_BOUNDARY_UNVERIFIED")
        # BACKUP_SEMANTICS opens a directory; no backup/restore privileges are enabled.
        h=self.fd("\\\\?\\"+path,ATTR|TRAVERSE|SYNCHRONIZE,7,None,3,0x02000000|0x00200000,None)
        if not h or h==INVALID: stop("INVALID_VAULT")
        try:
            fs=c.create_unicode_buffer(32)
            if not self.volume(h,None,0,None,None,None,fs,len(fs)) or fs.value.upper()!="NTFS":
                stop("PLATFORM_READ_BOUNDARY_UNVERIFIED")
            self.checked(h,True)
            yield h
        finally:
            self.close(h)

    @contextmanager
    def child(self,parent,name,directory,listed=False,*,optional=False,private_metadata=False,hold_name=False):
        # A separately approved existing-write transaction may hold actual
        # directory names during its ordinary operations. No stronger rights;
        # default readers and current private metadata observation unchanged.
        if hold_name and (not directory or private_metadata):
            stop("FILE_NOT_ALLOWED")
        if (not isinstance(name,str) or not name or name in (".","..")
                or any(ch in name for ch in "\x00:/\\") or os.path.isreserved(name)):
            stop("FILE_NOT_ALLOWED")
        encoded=name.encode("utf-16le")
        if len(encoded)>510: stop("FILE_NOT_ALLOWED")
        # One named entry relative to an already-held directory. No full path
        # traversal, link following, or create/write disposition is available here.
        text=c.create_unicode_buffer(name, len(encoded)//2+1); u=UnicodeString(len(encoded),len(encoded)+2,c.cast(text,H))
        obj=Attributes(c.sizeof(Attributes),parent,c.pointer(u),0x40,None,None)
        h=H(); ios=IoStatus()
        if private_metadata and listed: stop("FILE_NOT_ALLOWED")
        # Owner/private-access observation requests READ_CONTROL only with
        # attributes and directory traverse. It cannot read file content,
        # enumerate children, write, modify ACLs or take ownership.
        access=(ATTR|SYNCHRONIZE|0x20000|(TRAVERSE if directory else 0) if private_metadata
                else ATTR|SYNCHRONIZE|(TRAVERSE|(LIST if listed else 0) if directory else 1))
        opts=0x00200000|0x20|(0x1 if directory else 0x40) # open reparse point, synchronous, type
        status=self.open(c.byref(h),access,c.byref(obj),c.byref(ios),(3 if hold_name else 7) if directory or private_metadata else 1,opts)
        if optional and (status & 0xffffffff) in (0xc0000034,0xc000003a):  # OBJECT_NAME/PATH_NOT_FOUND
            yield None
            return
        if status!=0 or not h.value:
            if private_metadata:
                code=status & 0xffffffff
                stop({0xc0000022:"PRIVATE_STORAGE_READ_CONTROL_DENIED",
                      0xc0000034:"PRIVATE_STORAGE_MEMBER_MISSING",
                      0xc000003a:"PRIVATE_STORAGE_MEMBER_MISSING"}.get(code,"PRIVATE_STORAGE_NATIVE_MEMBER_UNAVAILABLE"))
            stop("SOURCE_CHANGED")
        try:
            self.checked(h, directory)
            yield h.value
        finally:
            self.close(h)

    def checked(self,h,directory):
        legacy=Legacy(); identity=FileId()
        if (self.ftype(h)!=1 or not self.info(h,c.byref(legacy))
                or not self.extra(h,18,c.byref(identity),c.sizeof(identity))
                or bool(legacy.attrs&DIR)!=directory or legacy.attrs&REPARSE
                or (not directory and legacy.links!=1) or not any(identity.identifier)):
            stop("FILE_NOT_ALLOWED")
        full = {"volume":format(identity.volume,"016x"),"id":bytes(identity.identifier).hex()}
        # Compare the independently returned legacy view to Node, not a masked full ID.
        node = {"dev":str(legacy.serial),"ino":str(legacy.index_hi<<32|legacy.index_lo),
                "birth":str((legacy.created.ticks()-116444736000000000)*100)}
        return full,node,(legacy.size_hi<<32|legacy.size_lo,legacy.written.ticks())

    def names(self,h):
        buf=c.create_string_buffer(65536); kind=20 # FileIdExtdDirectoryRestartInfo
        while True:
            if not self.extra(h,kind,buf,len(buf)):
                if c.get_last_error()==18: return # ERROR_NO_MORE_FILES
                stop("VAULT_CHANGED")
            yield from directory_records(buf.raw)
            kind=19 # FileIdExtdDirectoryInfo


def selected_components(root, home):
    # A drive root is its own parent. A direct child is not a volume grant:
    # its ordinary parent handle is the volume root, opened without LIST access.
    if not root.is_absolute() or root==root.parent or root==home:
        stop("NOT_AN_EXPLICIT_OKF_VAULT")
    return root.anchor,root.parts[1:-1],root.name


@contextmanager
def directory_handles(root, *, listed=False, hold_name=False):
    """Physical ordinary local directory traversal. Never list the parent or volume root."""
    anchor,parents,name=selected_components(Path(root),Path.home())
    api=Api()
    with ExitStack() as stack:
        parent=stack.enter_context(api.drive_root(anchor))
        for part in parents:
            parent=stack.enter_context(api.child(parent,part,True,hold_name=hold_name))
        base=stack.enter_context(api.child(parent,name,True,listed,hold_name=hold_name))
        yield api,parent,base


@contextmanager
def selected_directory(root,pins,expected=None,*,listed=False,hold_name=False):
    """An explicitly chosen ordinary folder, not an entire knowledge library.
    Listing (for batch import) is confined to this selected directory, never its parent."""
    with directory_handles(root,listed=listed,hold_name=hold_name) as (api,parent,base):
        def observe():
            current={}
            for label,h in (("parent",parent),("base",base)):
                full,legacy,_=api.checked(h,True)
                if legacy!=pins.get(label) or (expected is not None and full!=expected.get(label)):
                    stop("VAULT_CHANGED")
                current[label]=full
            return current
        initial=observe()
        yield api,base,initial
        if observe()!=initial: stop("VAULT_CHANGED")


def capture_destination(root,pins):
    # Kept as the single metadata-only receipt used by both native directory picks.
    with selected_directory(root,pins) as (_,__,ids):
        return ids


@contextmanager
def anchors(root,node_pins,expected=None,*,hold_name=False):
    with directory_handles(root,listed=True,hold_name=hold_name) as (api,parent,base), api.child(base,"wiki",True,True,hold_name=hold_name) as wiki:
        def pins():
            result={}
            for label,handle in (("parent",parent),("base",base),("wiki",wiki)):
                full,legacy,_=api.checked(handle,True)
                if legacy!=node_pins.get(label) or (expected is not None and full!=expected.get(label)):
                    stop("VAULT_CHANGED")
                result[label]=full
            return result
        current=pins()
        yield api,base,wiki,current
        if pins()!=current: stop("VAULT_CHANGED")


def capture(root,node_pins):
    """Capture the full ID separately from (and alongside) the assigned Node pins."""
    with anchors(root,node_pins) as (_,__,___,current):
        return current


class Selected:
    def __init__(self,api,base,wiki,allowed,raw):
        self.api=api; self.base=Entry(base,""); self.wiki=Entry(wiki,"wiki")
        self.allowed=allowed; self.raw=raw

    def scope(self,plane):
        return self.raw if plane=="raw" or plane.startswith("raw/") else self.allowed

    @contextmanager
    def folder(self,parent,name,identity=None):
        path=f"{parent.plane}/{name}" if parent.plane else name
        scope=self.scope(path)
        if (name.startswith(".") or (not parent.plane and name not in ("raw","wiki"))
                or (scope is not None and not any(n.startswith(path+"/") for n in scope))):
            stop("NOTE_OUTSIDE_SCOPE")
        with self.api.child(parent.handle,name,True,True) as child:
            before=self.api.checked(child,True)[0]
            if before["volume"]!=self.api.checked(parent.handle,True)[0]["volume"] or (identity is not None and before["id"]!=identity):
                stop("SOURCE_CHANGED")
            yield Entry(child,path)
            # The named item still identifies the same full file/volume object.
            with self.api.child(parent.handle,name,True) as named:
                if self.api.checked(named,True)[0]!=before: stop("SOURCE_CHANGED")

    def _entries(self,parent):
        output=[]; scanned=0
        for name,attrs,identifier in self.api.names(parent.handle):
            scanned+=1
            if scanned>4096: stop("PREVIEW_LIMIT")
            if name.startswith("."): continue
            path=f"{parent.plane}/{name}" if parent.plane else name
            scope=self.scope(path)
            if not parent.plane and (attrs&DIR or name not in ROOT_FILES): continue
            if scope is not None and not (any(x.startswith(path+"/") for x in scope) if attrs&DIR else path in scope): continue
            output.append((name,attrs,identifier))
        return scanned,output

    def entries(self,parent):
        return self._entries(parent)[1]

    def root_entries(self):
        return {name:ident for name,_,ident in self.entries(self.base)}

    def walk_entries(self,parent):
        scanned,entries=self._entries(parent)
        return scanned,((name,bool(attrs&DIR and not attrs&REPARSE),ident)
                        for name,attrs,ident in sorted(entries))

    def note(self,parent,name,identity,limit):
        path=f"{parent.plane}/{name}" if parent.plane else name
        scope=self.scope(path)
        if (not isinstance(name,str) or not name.lower().endswith(".md") or name.startswith(".")
                or not 0<limit<=LIMIT_FILE or (not parent.plane and name not in ROOT_FILES)
                or (scope is not None and path not in scope)):
            stop("NOTE_OUTSIDE_SCOPE")
        with self.api.child(parent.handle,name,False) as h:
            full,_,meta=self.api.checked(h,False)
            if full["id"]!=identity or full["volume"]!=self.api.checked(parent.handle,True)[0]["volume"]:
                stop("SOURCE_CHANGED")
            size,mtime=meta
            if size>limit: stop("FILE_NOT_ALLOWED")
            buf=c.create_string_buffer(size+1); done=U32()
            if not self.api.read(h,buf,size+1,c.byref(done),None) or done.value!=size:
                stop("SOURCE_CHANGED")
            if self.api.checked(h,False)[::2]!=(full,(size,mtime)): stop("SOURCE_CHANGED")
            return buf.raw[:size]


@contextmanager
def selected(root,node_pins,full_ids,allowed=None,raw_allowed=None):
    if not isinstance(full_ids,dict) or set(full_ids)!={"parent","base","wiki"}: stop("VAULT_CHANGED")
    with anchors(root,node_pins,full_ids) as (api,base,wiki,_):
        yield Selected(api,base,wiki,allowed,raw_allowed or frozenset())
    # Validate the actual current name chain again before allowing a result.
    if capture(root,node_pins)!=full_ids: stop("VAULT_CHANGED")
