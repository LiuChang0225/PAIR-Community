"""Private native transport. One Windows PAIR invitation, no filesystem/service discovery.

Security descriptors are supplied ONLY when creating our two new objects. All
security checks are read-only, against the handles actually used. No SET ACL,
token adjustment, impersonation, remote transport, or arbitrary pipe names.
"""
from contextlib import contextmanager
import ctypes as C
from ctypes import wintypes as W
import importlib.util
import os
from pathlib import Path
import re
import sys

H, P, D, B = C.c_void_p, C.POINTER, W.DWORD, W.BOOL
KEY = re.compile(r"pair-kb-invite-([0-9a-f]{32})\.json", re.ASCII)
PIPE_PREFIX = "\\\\.\\pipe\\pair-kb-lite-v1-"
READ_CONTROL, SYNC, DELETE = 0x20000, 0x100000, 0x10000
# Individual access bits. The pipe ACL does not grant FILE_CREATE_PIPE_INSTANCE.
PIPE_ACCESS = READ_CONTROL | SYNC | 0x19b
FILE_ACCESS = READ_CONTROL | SYNC | DELETE | 0x19b
SHARED_READ_WRITE_DELETE = 7
INVALID = H(-1).value


class Halt(Exception):
    """No raw filenames, authority values, or operating-system details in errors."""


def need(x):
    if not x:
        raise Halt("WINDOWS_INVITATION_UNAVAILABLE")


def fixed_import(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def components():
    return fixed_import("pair_kb_local_ntfs", Path(__file__).resolve().with_name("win_selected_notes.py"))


def parse_descriptor(path):
    p = Path(path)
    m = KEY.fullmatch(p.name)
    need(isinstance(path, str) and p.is_absolute() and str(p) == path and
         len(p.anchor) == 3 and p.anchor[1:] == ":\\" and p.anchor[0].isascii()
         and p.anchor[0].isalpha() and p.parent != Path(p.anchor) and m)
    need(all(x not in (".", "..") and not os.path.isreserved(x) for x in p.parts[1:]))
    return p, PIPE_PREFIX + m.group(1)


class SA(C.Structure):
    _fields_ = [("length", D), ("security", H), ("inherit", B)]


class SidAttr(C.Structure):
    _fields_ = [("sid", H), ("attrs", D)]


class Groups(C.Structure):
    _fields_ = [("count", D), ("first", SidAttr)]


class Overlapped(C.Structure):
    _fields_ = [("internal", C.c_size_t), ("transferred", C.c_size_t),
                ("offset", D), ("offset_high", D), ("event", H)]


class AclHeader(C.Structure):
    _fields_ = [("revision", C.c_ubyte), ("unused", C.c_ubyte), ("length", W.WORD),
                ("count", W.WORD), ("unused2", W.WORD)]


class Api:
    def __init__(self):
        need(os.name == "nt" and C.sizeof(H) == 8 and sys.flags.isolated and
             sys.flags.ignore_environment and sys.flags.no_site)
        k = C.WinDLL("kernel32.dll", use_last_error=True, winmode=0x800)
        a = C.WinDLL("advapi32.dll", use_last_error=True, winmode=0x800)
        n = C.WinDLL("ntdll.dll", use_last_error=True, winmode=0x800)

        def bind(lib, name, result, *args):
            f = getattr(lib, name)
            f.restype, f.argtypes = result, args
            return f

        self.close = bind(k, "CloseHandle", B, H)
        self.free = bind(k, "LocalFree", H, H)
        self.proc = bind(k, "GetCurrentProcess", H)
        self.token = bind(a, "OpenProcessToken", B, H, D, P(H))
        self.token_info = bind(a, "GetTokenInformation", B, H, D, H, D, P(D))
        self.sid_text = bind(a, "ConvertSidToStringSidW", B, H, P(H))
        self.valid = bind(a, "IsValidSid", B, H)
        self.equal = bind(a, "EqualSid", B, H, H)
        self.sid_len = bind(a, "GetLengthSid", D, H)
        self.descriptor = bind(a, "ConvertStringSecurityDescriptorToSecurityDescriptorW",
                               B, W.LPCWSTR, D, P(H), P(D))
        self.security = bind(a, "GetSecurityInfo", D, H, D, D, P(H), P(H), P(H), P(H), P(H))
        self.control = bind(a, "GetSecurityDescriptorControl", B, H, P(W.WORD), P(D))
        self.ace = bind(a, "GetAce", B, H, D, P(H))
        self.create_pipe = bind(k, "CreateNamedPipeW", H, W.LPCWSTR, D, D, D, D, D, D, P(SA))
        self.connect = bind(k, "ConnectNamedPipe", B, H, P(Overlapped))
        self.event = bind(k, "CreateEventW", H, H, B, B, W.LPCWSTR)
        self.overlapped_result = bind(k, "GetOverlappedResult", B, H, P(Overlapped), P(D), B)
        self.pipe_pid = bind(k, "GetNamedPipeServerProcessId", B, H, P(D))
        self.client_session = bind(k, "GetNamedPipeClientSessionId", B, H, P(D))
        self.session = bind(k, "ProcessIdToSessionId", B, D, P(D))
        self.open_pipe = bind(k, "CreateFileW", H, W.LPCWSTR, D, D, H, D, D, H)
        self.read = bind(k, "ReadFile", B, H, H, D, P(D), H)
        self.write = bind(k, "WriteFile", B, H, H, D, P(D), H)
        self.fs = components()
        self.open_entry = bind(n, "NtCreateFile", C.c_int32, P(H), D,
                               P(self.fs.Attributes), P(self.fs.IoStatus), H, D, D, D, D, H, D)
        self.user, self.logon = self._current()
        session = D()
        need(self.session(os.getpid(), C.byref(session)))
        self.session_id = session.value

    def _current(self):
        token = H()
        # Ordinary query of this process alone. Never modify a token.
        need(self.token(self.proc(), 0x0008, C.byref(token)))
        with self.handle(token.value):
            def info(kind):
                needed = D()
                self.token_info(token, kind, None, 0, C.byref(needed))
                need(8 <= needed.value <= 65536)
                buf = C.create_string_buffer(needed.value)
                need(self.token_info(token, kind, buf, len(buf), C.byref(needed)))
                return buf
            user, group = info(1), info(28)  # TokenUser / TokenLogonSid
            g = Groups.from_buffer(group)
            need(g.count == 1 and g.first.attrs & 0xc0000000 == 0xc0000000)
            def copy(sid):
                need(sid and self.valid(sid))
                length = self.sid_len(sid)
                need(8 <= length <= 68)
                return C.create_string_buffer(C.string_at(sid, length))
            return copy(SidAttr.from_buffer(user).sid), copy(g.first.sid)

    def sid_string(self, sid):
        text = H()
        need(self.sid_text(sid, C.byref(text)))
        try:
            return C.wstring_at(text)
        finally:
            self.free(text)

    @contextmanager
    def handle(self, h):
        need(h not in (None, 0, INVALID))
        try:
            yield h
        finally:
            self.close(h)

    @contextmanager
    def private_at_creation(self, mask):
        sd = H()
        # Owner is the account. Access is granted only to this *logon*, not
        # to its account across terminal sessions or to a user-controlled ID.
        sddl = f"O:{self.sid_string(self.user)}D:P(A;;0x{mask:x};;;{self.sid_string(self.logon)})"
        need(self.descriptor(sddl, 1, C.byref(sd), None))
        try:
            yield sd
        finally:
            self.free(sd)

    def check_private(self, handle, mask, object_type):
        owner, acl, sd = H(), H(), H()
        # NTFS descriptors are file objects; the pipe is a kernel object.
        result = self.security(handle, object_type, 0x5, C.byref(owner), None, C.byref(acl), None, C.byref(sd))
        try:
            need(result == 0 and owner.value and self.valid(owner) and
                 self.equal(owner, self.user) and acl.value and sd.value)
            flags, revision = W.WORD(), D()
            need(self.control(sd, C.byref(flags), C.byref(revision)) and flags.value & 0x1000)
            head = C.cast(acl, P(AclHeader)).contents
            need(head.count == 1 and head.length >= 24)
            ptr = H()
            need(self.ace(acl, 0, C.byref(ptr)) and ptr.value)
            address = ptr.value
            size = W.WORD.from_address(address + 2).value
            sid = address + 8
            need(C.c_ubyte.from_address(address).value == 0 and
                 C.c_ubyte.from_address(address+1).value == 0 and 16 <= size <= head.length-8 and
                 D.from_address(address+4).value == mask and self.valid(sid) and
                 self.sid_len(sid) + 8 <= size and self.equal(sid, self.logon))
        finally:
            if sd.value:
                self.free(sd)

    @contextmanager
    def invite_file(self, path, *, new):
        p, _ = parse_descriptor(path)
        w = self.fs
        with w.directory_handles(p.parent) as (store_api, _, parent):
            namebuf = C.create_unicode_buffer(p.name)
            nbytes = len(p.name) * 2  # ASCII basename fixed by parse_descriptor
            name = w.UnicodeString(nbytes, nbytes+2, C.cast(namebuf, H))
            from contextlib import nullcontext
            with self.private_at_creation(FILE_ACCESS) if new else nullcontext(None) as sd:
                oa = w.Attributes(C.sizeof(w.Attributes), parent, C.pointer(name), 0x40, sd, None)
                ios, h = w.IoStatus(), H()
                # SECURE create-once relative to a held ordinary directory;
                # no filesystem ACL changes. Host denies other writes and lets
                # the kernel remove this exact new file when its handles close.
                want = READ_CONTROL | SYNC | 0x80 | (DELETE | 0x03 if new else 0x01)
                opts = 0x00200000 | 0x20 | 0x40 | (0x1000 if new else 0)
                status = self.open_entry(C.byref(h), want, C.byref(oa), C.byref(ios),
                                         None, 0x100, 5 if new else SHARED_READ_WRITE_DELETE,
                                         2 if new else 1, opts, None, 0)
                need(status == 0 and h.value and ios.information == (2 if new else 1))
                with self.handle(h.value) as actual:
                    identity, _, meta = store_api.checked(actual, False)
                    need(identity["volume"] == store_api.checked(parent, True)[0]["volume"])
                    self.check_private(actual, FILE_ACCESS, 1)
                    need(meta[0] == 0 if new else 0 < meta[0] <= 512)
                    yield actual, meta[0]

    def get(self, h, size):
        buf, n = C.create_string_buffer(size), D()
        need(self.read(h, buf, size, C.byref(n), None) and n.value)
        return buf.raw[:n.value]

    def put(self, h, data):
        n = D()
        need(data and self.write(h, data, len(data), C.byref(n), None) and n.value == len(data))

    @contextmanager
    def server(self, path):
        _, pipe = parse_descriptor(path)
        with self.private_at_creation(PIPE_ACCESS) as sd:
            sa = SA(C.sizeof(SA), sd, False)
            # Duplex, first and ONLY instance, byte mode, reject remote clients.
            with self.handle(self.create_pipe(pipe, 3 | 0x80000 | 0x40000000, 0x8, 1, 65536, 65536,
                                              0, C.byref(sa))) as h:
                self.check_private(h, PIPE_ACCESS, 6)
                yield h

    def accept(self, h):
        with self.handle(self.event(None, True, False, None)) as event:
            op, n = Overlapped(event=event), D()
            if not self.connect(h, C.byref(op)):
                error = C.get_last_error()
                if error == 997:  # ERROR_IO_PENDING
                    need(self.overlapped_result(h, C.byref(op), C.byref(n), True))
                else:
                    need(error == 535)  # ERROR_PIPE_CONNECTED
        remote_session = D()
        need(self.client_session(h, C.byref(remote_session)) and remote_session.value == self.session_id)

    @contextmanager
    def client(self, path, server_pid):
        _, pipe = parse_descriptor(path)
        # SECURITY_SQOS_PRESENT + SECURITY_ANONYMOUS; no impersonation needed.
        with self.handle(self.open_pipe(pipe, READ_CONTROL | SYNC | 3, 0, None, 3, 0x100000 | 0x40000000, None)) as h:
            self.check_private(h, PIPE_ACCESS, 6)
            actual = D()
            need(self.pipe_pid(h, C.byref(actual)) and actual.value == server_pid)
            yield h


    def transfer(self, h, buf, size, *, writing):
        # Independent event/storage per operation permits simultaneous reads
        # and writes. No two threads share an OVERLAPPED or a mutable buffer.
        with self.handle(self.event(None, True, False, None)) as event:
            op, n = Overlapped(event=event), D()
            fn = self.write if writing else self.read
            started = fn(h, buf, size, C.byref(n), C.byref(op))
            if not started:
                error = C.get_last_error()
                if not writing and error in (109, 232, 233):
                    return 0
                need(error == 997)
            if not self.overlapped_result(h, C.byref(op), C.byref(n), True):
                if not writing and C.get_last_error() in (109, 232, 233):
                    return 0
                need(False)
            return n.value

    def take_pipe(self,h,size):
        buf=C.create_string_buffer(size)
        n=self.transfer(h, buf, size, writing=False)
        need(n)
        return buf.raw[:n]

    def put_pipe(self,h,data):
        need(data and self.transfer(h, data, len(data), writing=True) == len(data))
