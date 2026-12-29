# Shared PAIR read-only Windows primitives, extracted from the KC Windows host.
# Independent source parity test pins this snapshot against the reviewed implementation.
"""PAIR local private journal/data observation, read-only ordinary Windows APIs.

Reuses the selected-notes physical NTFS handle traversal and the W1 ordinary
owner/DACL observations. No elevation, privilege adjustment, thread
impersonation, access-control edits, directory creation, content reads, or
alternate account. Host-only fixed JSON input for the current launcher root;
never a user-facing tool. Independent native product admission is separate.
"""
from contextlib import ExitStack
import ctypes as C
from ctypes import wintypes as W
from importlib.util import module_from_spec, spec_from_file_location
import json
import os
from pathlib import Path, PureWindowsPath
import re
import sys

ALLOWED_METADATA = 0x00120080  # SYNCHRONIZE | READ_CONTROL | FILE_READ_ATTRIBUTES
READ_WRITE = 0x0012019F         # FILE_GENERIC_READ | FILE_GENERIC_WRITE
UNSUPPORTED_ATTRS = 0x400 | 0x1000 | 0x40000 | 0x400000


class Unavailable(ValueError):
    pass


def need(value, code):
    if not value:
        raise Unavailable(code)


def ordinary_acl_policy(owner_class, aces, access_granted, directory):
    """Only describe effective ordinary allow/deny entries, no invented ACL.
    AccessCheck determines actual current-token read/write. Other principals
    may have metadata/traverse only; never infer private content from owner.
    Administrators and SYSTEM are the normal OS trust boundary.
    """
    need(owner_class in ("current-user", "system", "builtin-admin"), "PRIVATE_STORAGE_OWNER_UNVERIFIED")
    current_grant = False
    for entry in aces:
        kind, flags, mask, principal = entry
        need(kind in (0, 1), "PRIVATE_STORAGE_ACL_TYPE_UNSUPPORTED")
        if flags & 0x8:  # INHERIT_ONLY; each actual child is inspected separately.
            continue
        if kind == 1:     # Ordinary deny never expands another trustee's access.
            continue      # Current token access is determined by actual AccessCheck.
        if principal == "current-user" and mask:
            current_grant = True
        elif principal not in ("current-user", "system", "builtin-admin"):
            metadata = ALLOWED_METADATA | (0x20 if directory else 0)
            need(mask & ~metadata == 0, "PRIVATE_STORAGE_OTHER_CONTENT_ACCESS")
    need(current_grant and access_granted, "PRIVATE_STORAGE_CURRENT_ACCESS_DENIED")


class AclSizeInfo(C.Structure):
    _fields_ = [("ace_count", W.DWORD), ("bytes_in_use", W.DWORD), ("bytes_free", W.DWORD)]


class AceHeader(C.Structure):
    _fields_ = [("type", C.c_ubyte), ("flags", C.c_ubyte), ("size", W.WORD)]


class SidAndAttributes(C.Structure):
    _fields_ = [("sid", C.c_void_p), ("attributes", W.DWORD)]


class Luid(C.Structure):
    # Windows LUID and TOKEN_PRIVILEGES use fixed 32-bit fields.
    _fields_ = [("low", C.c_uint32), ("high", C.c_int32)]


class LuidAndAttributes(C.Structure):
    _fields_ = [("luid", Luid), ("attributes", C.c_uint32)]


class TokenPrivileges(C.Structure):
    _fields_ = [("count", C.c_uint32), ("privileges", LuidAndAttributes * 1)]


def enabled_privileges(buffer, length):
    """Read only the returned TOKEN_PRIVILEGES variable-length structure."""
    offset, entry = TokenPrivileges.privileges.offset, C.sizeof(LuidAndAttributes)
    need(offset <= length <= C.sizeof(buffer), "PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE")
    count = C.c_uint32.from_buffer(buffer).value
    need(count <= (length-offset)//entry, "PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE")
    found = set()
    for i in range(count):
        privilege = LuidAndAttributes.from_buffer(buffer,offset+i*entry)
        if privilege.attributes & 0x2:  # SE_PRIVILEGE_ENABLED, not enabled-by-default.
            found.add((privilege.luid.low,privilege.luid.high))
    return found


class Mapping(C.Structure):
    _fields_ = [("read", W.DWORD), ("write", W.DWORD), ("execute", W.DWORD), ("all", W.DWORD)]


class AttrInfo(C.Structure):
    _fields_ = [("attrs", W.DWORD), ("tag", W.DWORD)]


class OrdinaryAccess:
    """Read owner/DACL on already-held READ_CONTROL handles. Same-token query."""
    def __init__(self):
        need(sys.platform == "win32" and C.sizeof(C.c_void_p) == 8, "PRIVATE_STORAGE_PLATFORM_UNAVAILABLE")
        k=C.WinDLL("kernel32.dll", use_last_error=True, winmode=0x800)
        a=C.WinDLL("advapi32.dll", use_last_error=True, winmode=0x800)
        p,d,h,b=C.c_void_p,W.DWORD,W.HANDLE,W.BOOL
        pp,pd,ph=C.POINTER(p),C.POINTER(d),C.POINTER(h)
        def bind(lib,name,result,*args):
            f=getattr(lib,name); f.restype=result; f.argtypes=args; return f
        self.process=bind(k,"GetCurrentProcess",h)
        self.close=bind(k,"CloseHandle",b,h)
        self.free=bind(k,"LocalFree",p,p)
        self.open_token=bind(a,"OpenProcessToken",b,h,d,ph)
        self.token_info=bind(a,"GetTokenInformation",b,h,C.c_int,p,d,pd)
        self.find_privilege=bind(a,"LookupPrivilegeValueW",b,W.LPCWSTR,W.LPCWSTR,C.POINTER(Luid))
        self.duplicate=bind(a,"DuplicateToken",b,h,C.c_int,ph)
        self.security=bind(a,"GetSecurityInfo",d,h,C.c_int,d,pp,pp,pp,pp,pp)
        self.acl_info=bind(a,"GetAclInformation",b,p,p,d,C.c_int)
        self.ace=bind(a,"GetAce",b,p,d,pp)
        self.valid_sid=bind(a,"IsValidSid",b,p)
        self.sid_len=bind(a,"GetLengthSid",d,p)
        self.equal=bind(a,"EqualSid",b,p,p)
        self.known=bind(a,"CreateWellKnownSid",b,C.c_int,p,p,pd)
        self.access_check=bind(a,"AccessCheck",b,p,h,d,C.POINTER(Mapping),p,pd,pd,C.POINTER(b))
        self.system=self.known_sid(22);self.admin=self.known_sid(26)

    def known_sid(self,n):
        size=W.DWORD(68);sid=C.create_string_buffer(size.value)
        need(self.known(n,None,sid,C.byref(size)), "PRIVATE_STORAGE_OS_SID_UNAVAILABLE")
        return sid

    def principal(self,sid,user):
        need(self.valid_sid(sid), "PRIVATE_STORAGE_SID_UNAVAILABLE")
        if self.equal(sid,user): return "current-user"
        if self.equal(sid,self.system): return "system"
        if self.equal(sid,self.admin): return "builtin-admin"
        return "other"

    def token(self,stack):
        token=W.HANDLE()
        need(self.open_token(self.process(),0x8|0x2,C.byref(token)), "PRIVATE_STORAGE_TOKEN_UNAVAILABLE")
        stack.callback(self.close,token)
        size=W.DWORD()
        self.token_info(token,1,None,0,C.byref(size))
        need(0<size.value<=8192,"PRIVATE_STORAGE_TOKEN_USER_UNAVAILABLE")
        user=C.create_string_buffer(size.value)
        need(self.token_info(token,1,user,size.value,C.byref(size)), "PRIVATE_STORAGE_TOKEN_USER_UNAVAILABLE")
        sid=C.cast(user,C.POINTER(SidAndAttributes)).contents.sid
        need(self.valid_sid(sid),"PRIVATE_STORAGE_TOKEN_USER_UNAVAILABLE")
        elevated=W.DWORD();n=W.DWORD()
        need(self.token_info(token,20,C.byref(elevated),C.sizeof(elevated),C.byref(n)), "PRIVATE_STORAGE_TOKEN_UNAVAILABLE")
        # Query the actual primary token using its documented read-only
        # TokenPrivileges information class; PrivilegeCheck is a client
        # impersonation-token API, not the appropriate primary-token query.
        size=W.DWORD()
        self.token_info(token,3,None,0,C.byref(size))
        need(TokenPrivileges.privileges.offset <= size.value <= 65536,"PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE")
        privileges=C.create_string_buffer(size.value);used=W.DWORD()
        need(self.token_info(token,3,privileges,size.value,C.byref(used)), "PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE")
        enabled=enabled_privileges(privileges,used.value)
        for name in ("SeBackupPrivilege","SeRestorePrivilege"):
            luid=Luid()
            need(self.find_privilege(None,name,C.byref(luid)), "PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE")
            need((luid.low,luid.high) not in enabled,"PRIVATE_STORAGE_BACKUP_PRIVILEGE_ENABLED")
        # Duplicate the same token at identification level solely for the
        # AccessCheck query. It is NEVER installed on a thread or used to
        # open a file, launch another process, elevate or alter privileges.
        query=W.HANDLE()
        need(self.duplicate(token,1,C.byref(query)), "PRIVATE_STORAGE_ACCESSCHECK_UNAVAILABLE")
        stack.callback(self.close,query)
        return user,sid,query,bool(elevated.value)

    def checked_acl(self,handle,user,query,directory):
        owner,group,acl,sd=(C.c_void_p() for _ in range(4))
        result=self.security(handle,1,0x1|0x2|0x4,C.byref(owner),C.byref(group),C.byref(acl),None,C.byref(sd))
        try:
            need(result==0 and owner.value and group.value and sd.value,"PRIVATE_STORAGE_OWNER_DACL_UNAVAILABLE")
            need(acl.value,"PRIVATE_STORAGE_NULL_DACL")
            owner_class=self.principal(owner,user)
            info=AclSizeInfo()
            need(self.acl_info(acl,C.byref(info),C.sizeof(info),2),"PRIVATE_STORAGE_DACL_UNAVAILABLE")
            need(info.ace_count>0,"PRIVATE_STORAGE_CURRENT_ACCESS_DENIED")
            need(info.ace_count<=512,"PRIVATE_STORAGE_DACL_UNAVAILABLE")
            rows=[]
            for i in range(info.ace_count):
                ace=C.c_void_p()
                need(self.ace(acl,i,C.byref(ace)) and ace.value,"PRIVATE_STORAGE_ACL_ENTRY_UNAVAILABLE")
                hdr=C.cast(ace,C.POINTER(AceHeader)).contents
                need(hdr.type in (0,1) and 16<=hdr.size<=1024,"PRIVATE_STORAGE_ACL_TYPE_UNSUPPORTED")
                sid=C.c_void_p(ace.value+8)
                need(self.valid_sid(sid) and 8+self.sid_len(sid)<=hdr.size,"PRIVATE_STORAGE_SID_UNAVAILABLE")
                mask=W.DWORD.from_address(ace.value+4).value
                rows.append((hdr.type,hdr.flags,mask,self.principal(sid,user)))
            mapping=Mapping(0x120089,0x120116,0x1200A0,0x1F01FF)
            # Desired rights already map generic file read/write to concrete
            # bits, not MAXIMUM_ALLOWED. Query the actual normal token.
            count=W.DWORD(4096);priv=C.create_string_buffer(count.value);rights=W.DWORD();allowed=W.BOOL()
            need(self.access_check(sd,query,READ_WRITE,C.byref(mapping),priv,C.byref(count),C.byref(rights),C.byref(allowed)),
                 "PRIVATE_STORAGE_ACCESSCHECK_UNAVAILABLE")
            ordinary_acl_policy(owner_class,rows,bool(allowed.value) and rights.value&READ_WRITE==READ_WRITE,directory)
            return owner_class
        finally:
            if sd.value:self.free(sd)
