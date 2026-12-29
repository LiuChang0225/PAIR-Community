"""An explicitly selected local source → fresh PAIR-private review stage.

Import, read-only binding, batch import, and shared pattern reads use distinct grants.
Source handle admission is the same observer that the native picker used.
The destination is the registry-created empty stage, never a selected source.
"""
from contextlib import ExitStack, contextmanager, nullcontext
import ctypes as c
import hashlib
import os
from pathlib import Path
import unicodedata

CHUNK = 1024 * 1024


class ImportBlocked(ValueError):
    pass


def require(value, code="KC_PRIVATE_IMPORT_NOT_CONFIRMED"):
    if not value:
        raise ImportBlocked(code)


class BasicInfo(c.Structure):
    _fields_ = [("created", c.c_int64), ("accessed", c.c_int64), ("written", c.c_int64),
                ("changed", c.c_int64), ("attributes", c.c_uint32)]


def stamp(api, handle, directory):
    identity, _, meta = api.checked(handle, directory)
    basic = BasicInfo()
    require(api.extra(handle, 0, c.byref(basic), c.sizeof(basic)))  # FileBasicInfo
    return identity, meta, basic.changed, basic.attributes


class NewEntries:
    """Create fresh children, never open an existing file for writing."""
    def __init__(self, w, api):
        self.w = w
        self.api = api
        nt = c.WinDLL("ntdll.dll", use_last_error=True, winmode=0x800)
        kernel = c.WinDLL("kernel32.dll", use_last_error=True, winmode=0x800)
        self.create = nt.NtCreateFile
        self.create.argtypes = [w.PTR(w.H), w.U32, w.PTR(w.Attributes), w.PTR(w.IoStatus),
                                c.POINTER(c.c_int64), w.U32, w.U32, w.U32, w.U32, w.H, w.U32]
        self.create.restype = c.c_int32
        self.write = kernel.WriteFile
        self.write.argtypes = [w.H, w.H, w.U32, w.PTR(w.U32), w.H]
        self.write.restype = c.c_int
        self.flush = kernel.FlushFileBuffers
        self.flush.argtypes = [w.H]
        self.flush.restype = c.c_int

    @contextmanager
    def _entry(self, parent, name, directory, *, new):
        w = self.w
        require(isinstance(name, str) and name and name not in (".", "..") and
                not any(ch in name for ch in "\x00:/\\") and not os.path.isreserved(name))
        encoded = name.encode("utf-16le")
        require(0 < len(encoded) <= 510)
        text = c.create_unicode_buffer(name, len(encoded) // 2 + 1)
        string = w.UnicodeString(len(encoded), len(encoded) + 2, c.cast(text, w.H))
        obj = w.Attributes(c.sizeof(w.Attributes), parent, c.pointer(string), 0x40, None, None)
        h, ios = w.H(), w.IoStatus()
        opts = 0x00200000 | 0x20 | (0x01 if directory else 0x40)  # no reparse traversal, synchronous
        access = w.ATTR | w.SYNCHRONIZE | (w.LIST | w.TRAVERSE | 0x02 | 0x04 if directory else 0x40000000)
        require(new or directory)  # the only existing entry opened by this writer is its private root
        status = self.create(c.byref(h), access, c.byref(obj), c.byref(ios), None, 0, 1,
                             2 if new else 1, opts, None, 0)  # FILE_CREATE (exclusive) or FILE_OPEN
        require(status == 0 and h.value)
        try:
            require(ios.information == (2 if new else 1))  # FILE_CREATED / FILE_OPENED
            physical = self.api.checked(h.value, directory)[0]
            require(physical["volume"] == self.api.checked(parent, True)[0]["volume"])
            yield h.value
        finally:
            self.api.close(h)

    def directory(self, parent, name):
        return self._entry(parent, name, True, new=True)

    def file(self, parent, name):
        return self._entry(parent, name, False, new=True)


class PrivateStage(NewEntries):
    """The import writer may open only its already created, empty, PAIR-private root."""
    def __init__(self,w,api,private_check=None):
        super().__init__(w,api)
        self.private_check=private_check

    @contextmanager
    def _entry(self,parent,name,directory,*,new):
        with super()._entry(parent,name,directory,new=new) as held:
            def verify():
                if self.private_check is None:return
                physical=self.api.checked(held,directory)[0]
                with self.api.child(parent,name,directory,private_metadata=True) as actual:
                    require(self.api.checked(actual,directory)[0]==physical)
                    self.private_check(actual,directory)
            verify()
            yield held
            verify()

    @contextmanager
    def root(self, pin, birth):
        p = Path(pin["path"])
        require(p.is_absolute() and len(p.parts) >= 3 and p != Path.home())
        with ExitStack() as stack:
            current = stack.enter_context(self.api.drive_root(p.anchor))
            for name in p.parts[1:-1]:
                current = stack.enter_context(self.api.child(current, name, True))
            h = stack.enter_context(self._entry(current, p.name, True, new=False))
            full, legacy, _ = self.api.checked(h, True)
            require(pin["identity"] == [legacy["dev"], legacy["ino"]] and birth == legacy["birth"])
            require(not list(self.api.names(h)), "KC_STAGE_NOT_EMPTY")
            yield h, full
            require(self.api.checked(h, True)[0] == full, "KC_DIRECTORY_CHANGED")
            with self.api.child(current, p.name, True) as named:
                require(self.api.checked(named, True)[0] == full, "KC_DIRECTORY_CHANGED")



def import_names(records, parts, seen, excluded, valid, incomplete, *, exclude_git=True, skip_marker=False):
    """Reapply the existing KC copier's data/filename rules. Do not use Wiki preview filters."""
    for name, attrs, ident in records:
        if not parts and name == incomplete and skip_marker:
            continue
        if not parts and name.lower() == ".git" and exclude_git:
            excluded.append(".git")
            continue
        valid(name)
        rel = "/".join((*parts, name))
        require(rel != incomplete, "KC_EXPORT_INCOMPLETE")
        require(not (parts and parts[0].lower() == ".obsidian" and len(parts) == 1 and
                     name.lower() in ("plugins", "community-plugins.json")), "KC_EXTERNAL_PLUGIN_DATA_NOT_IMPORTED")
        key = unicodedata.normalize("NFC", rel).casefold()
        require(key not in seen, "KC_PATH_COLLISION")
        seen.add(key)
        yield name, attrs, ident, rel


def stream_file(w, api, origin, size, buf, *, stage=None, output=None, page=None):
    """Hash complete bytes, optionally create a privately owned copy or retain only a bounded page."""
    if page is not None:
        require(0<=page[0]<=size and 1<=page[1]<=65536, "KC_FEDERATION_RANGE_INVALID")
    total,digest,part=0,hashlib.sha256(),bytearray()
    got=w.U32()
    while True:
        require(api.read(origin,buf,len(buf),c.byref(got),None))
        if not got.value:
            break
        at=total;total+=got.value
        require(total<=size)
        chunk=memoryview(buf).cast("B")[:got.value]
        digest.update(chunk)
        if page is not None:
            lo,hi=max(at,page[0]),min(total,page[0]+page[1])
            if lo<hi: part.extend(chunk[lo-at:hi-at])
        off=0
        while stage and off<got.value:
            put=w.U32()
            require(stage.write(output,c.byref(buf,off),got.value-off,c.byref(put),None) and 0<put.value<=got.value-off)
            off+=put.value
    require(total==size and (not stage or stage.flush(output)))
    return total,digest.hexdigest(),bytes(part)


def stream_tree(w, api, root, valid, incomplete, *, stage=None, destination=None,
                wiki_id=None, exclude_git=False, skip_marker=False):
    """Same full KC inventory for copying and independent readback; only a new-entry writer
    can receive bytes. No Wiki preview limit or file-sized in-memory buffer."""
    files, directories, excluded, seen = [], [], [], set()
    buf = c.create_string_buffer(CHUNK)
    def copy(src, dst, parts):
        initial = stamp(api, src, True)
        entries = sorted(api.names(src))
        for name, attrs, identifier, rel in import_names(entries, parts, seen, excluded, valid, incomplete, exclude_git=exclude_git, skip_marker=skip_marker):
            require(not attrs & w.REPARSE, "KC_FILE_NOT_ALLOWED")
            directory = bool(attrs & w.DIR)
            with api.child(src, name, directory, directory) as origin:
                before = stamp(api, origin, directory)
                require(before[0]["id"] == identifier and before[0]["volume"] == initial[0]["volume"])
                if not parts and name == "wiki" and wiki_id is not None:
                    require(before[0] == wiki_id)
                if directory:
                    with (stage.directory(dst, name) if stage else nullcontext(None)) as output:
                        directories.append(rel)
                        copy(origin, output, (*parts, name))
                else:
                    with (stage.file(dst, name) if stage else nullcontext(None)) as output:
                        total, digest, _ = stream_file(w, api, origin, before[1][0], buf, stage=stage, output=output)
                    # NTFS does not grant or report POSIX executable modes.
                    files.append({"path": rel, "size": total, "sha": digest})
                require(stamp(api, origin, directory) == before, "KC_FILE_CHANGED")
                with api.child(src, name, directory) as named:
                    require(stamp(api, named, directory) == before, "KC_FILE_CHANGED")
        require(stamp(api, src, True) == initial and sorted(api.names(src)) == entries, "KC_DIRECTORY_CHANGED")
    copy(root, destination, ())
    return files, directories, excluded


@contextmanager
def selected_source(w, source, selection, plain_folder):
    expected=selection["windows"]
    if plain_folder:
        # Document and sharing inputs do not require an initialized Wiki. No write grants.
        require(set(selection)=={"base","parent","windows"} and set(expected)=={"base","parent"})
        with w.selected_directory(source["path"],selection,expected,listed=True) as (api,root,_):
            yield api,root,None
        require(w.capture_destination(source["path"],selection)==expected,"KC_DIRECTORY_CHANGED")
    else:
        require(set(selection)=={"base","parent","wiki","windows"} and set(expected)=={"base","parent","wiki"})
        with w.anchors(source["path"],selection,expected) as (api,root,_,__):
            yield api,root,expected["wiki"]
        require(w.capture(source["path"],selection)==expected,"KC_DIRECTORY_CHANGED")


def capture(req, w, valid, incomplete, *, privacy=None):
    # Sharing works on ordinary directories (including an empty exchange), not
    # necessarily an initialized vault. All modes can only read their own pick.
    modes={"windowsPrivateImport":("kcImportSelection",False), "windowsBoundRead":("kcBoundSelection",False),
           "windowsDocumentFolder":("kcDocumentSelection",True), "windowsPatternPull":("kcPatternSelection",True),
           "windowsShareInput":("kcShareInputSelection",True)}
    chosen=set(modes).intersection(req)
    require(len(chosen)==1)
    mode=chosen.pop()
    require(set(req)=={"source","destination","excludeGit",mode} and req["excludeGit"] is True
            and (set(req[mode])=={"stageBirth"} if privacy is None else set(req[mode])=={"stageBirth","verifyPrivateEntries"} and req[mode]["verifyPrivateEntries"] is True))
    source,dest=req["source"],req["destination"]
    key,plain_folder=modes[mode]
    selection=source[key]
    require(source["identity"]==[selection["base"]["dev"],selection["base"]["ino"]])
    with selected_source(w,source,selection,plain_folder) as (api,root,wiki_id):
        with ExitStack() as security_scope:
            check=None
            if privacy is not None:
                access=privacy.OrdinaryAccess()
                # The SID points into the TOKEN_USER buffer returned by the
                # ordinary token reader. Keep that buffer alive for every
                # private-entry observation in this scope.
                user_buffer,sid,query,token_elevated=access.token(security_scope)
                def check(handle,directory):
                    try:access.checked_acl(handle,sid,query,directory)
                    except privacy.Unavailable as error:raise ImportBlocked(str(error)) from None
            stage=PrivateStage(w,api,check)
            with stage.root(dest,req[mode]["stageBirth"]) as (private,private_id):
                require(private_id!=selection["windows"]["base"])
                files,directories,excluded=stream_tree(w,api,root,valid,incomplete,
                    stage=stage,destination=private,wiki_id=wiki_id,exclude_git=True)
    return {"ok":True,"files":files,"directories":directories,"excluded":excluded,"exportChildIdentity":None}
