"""Read-only normal Windows observations for the W1-a synthetic fixture.

Only called on the test harness's own fresh root and fixed synthetic entries.
No ACL/policy/privilege changes and no arbitrary tool interface. This is not
an adversarial-path containment provider.
"""
from __future__ import annotations

import ctypes as C
from ctypes import wintypes as W
import os
from pathlib import Path
import sys


class Unavailable(RuntimeError):
    """The scope was not positively observed; no fallback is allowed."""


def need(value, reason):
    if not value:
        raise Unavailable(reason)


class FileIdInfo(C.Structure):
    _fields_ = [("volume", C.c_ulonglong), ("file_id", C.c_ubyte * 16)]


class AttrInfo(C.Structure):
    _fields_ = [("attributes", W.DWORD), ("tag", W.DWORD)]


class AclSizeInfo(C.Structure):
    _fields_ = [("ace_count", W.DWORD), ("bytes_in_use", W.DWORD), ("bytes_free", W.DWORD)]


class AceHeader(C.Structure):
    _fields_ = [("type", C.c_ubyte), ("flags", C.c_ubyte), ("size", W.WORD)]


class SidAndAttributes(C.Structure):
    _fields_ = [("sid", C.c_void_p), ("attributes", W.DWORD)]


class Luid(C.Structure):
    _fields_ = [("low", W.DWORD), ("high", W.LONG)]


class LuidAndAttributes(C.Structure):
    _fields_ = [("luid", Luid), ("attributes", W.DWORD)]


class OnePrivilegeSet(C.Structure):
    _fields_ = [("count", W.DWORD), ("control", W.DWORD), ("privilege", LuidAndAttributes)]


class NativeObservation:
    # FILE_READ_ATTRIBUTES and READ_CONTROL only. No privileged access,
    # backup/restore privileges, ACL writes, or alternate account.
    READ_OBSERVATION = 0x80 | 0x20000
    UNSUPPORTED_ATTRS = 0x400 | 0x1000 | 0x40000 | 0x400000  # reparse/offline/recall
    INVALID_HANDLE = C.c_void_p(-1).value

    def __init__(self):
        need(sys.platform == "win32" and C.sizeof(C.c_void_p) == 8, "WIN64_REQUIRED")
        self.kernel = C.WinDLL("kernel32.dll", use_last_error=True)
        self.security = C.WinDLL("advapi32.dll", use_last_error=True)
        self._bind()
        self.user_buffer, self.elevated = self._token_user_and_elevation()
        self.user_sid = C.cast(self.user_buffer, C.POINTER(SidAndAttributes)).contents.sid
        need(self.security.IsValidSid(self.user_sid), "CURRENT_TOKEN_SID_UNAVAILABLE")
        # Allowed owner and the two OS-defined service/administrator SIDs.
        # The test makes no assertion of isolation from SYSTEM/Admin.
        self.system_sid = self._well_known_sid(22)
        self.admin_sid = self._well_known_sid(26)

    def _bind_fn(self, library, name, argtypes, restype):
        fn = getattr(library, name)
        fn.argtypes = argtypes
        fn.restype = restype
        return fn

    def _bind(self):
        p, d, h, b = C.c_void_p, W.DWORD, W.HANDLE, W.BOOL
        ptrd, ptrp, ptrh = C.POINTER(d), C.POINTER(p), C.POINTER(h)
        K, A = self.kernel, self.security
        bind = self._bind_fn
        bind(K, "CreateFileW", [W.LPCWSTR,d,d,p,d,d,h], h)
        bind(K, "CloseHandle", [h], b)
        bind(K, "GetFileInformationByHandleEx", [h,C.c_int,p,d], b)
        bind(K, "GetFinalPathNameByHandleW", [h,W.LPWSTR,d,d], d)
        bind(K, "GetDriveTypeW", [W.LPCWSTR], W.UINT)
        bind(K, "GetVolumeInformationByHandleW", [h,W.LPWSTR,d,ptrd,ptrd,ptrd,W.LPWSTR,d], b)
        bind(K, "GetCurrentProcess", [], h)
        bind(K, "LocalFree", [p], p)
        bind(A, "OpenProcessToken", [h,d,ptrh], b)
        bind(A, "GetTokenInformation", [h,C.c_int,p,d,ptrd], b)
        bind(A, "LookupPrivilegeValueW", [W.LPCWSTR,W.LPCWSTR,C.POINTER(Luid)], b)
        bind(A, "PrivilegeCheck", [h,C.POINTER(OnePrivilegeSet),C.POINTER(b)], b)
        bind(A, "GetSecurityInfo", [h,C.c_int,d,ptrp,ptrp,ptrp,ptrp,ptrp], d)
        bind(A, "GetAclInformation", [p,p,d,C.c_int], b)
        bind(A, "GetAce", [p,d,ptrp], b)
        bind(A, "IsValidSid", [p], b)
        bind(A, "EqualSid", [p,p], b)
        bind(A, "GetLengthSid", [p], d)
        bind(A, "CreateWellKnownSid", [C.c_int,p,p,ptrd], b)

    def _token_user_and_elevation(self):
        token = W.HANDLE()
        need(self.security.OpenProcessToken(self.kernel.GetCurrentProcess(),8,C.byref(token)), "CURRENT_TOKEN_UNAVAILABLE")
        try:
            size = W.DWORD()
            self.security.GetTokenInformation(token,1,None,0,C.byref(size))
            need(0 < size.value <= 8192, "CURRENT_TOKEN_SIZE_UNAVAILABLE")
            user = C.create_string_buffer(size.value)
            need(self.security.GetTokenInformation(token,1,user,size.value,C.byref(size)), "CURRENT_TOKEN_USER_UNAVAILABLE")
            elevated = W.DWORD()
            n = W.DWORD()
            need(self.security.GetTokenInformation(token,20,C.byref(elevated),C.sizeof(elevated),C.byref(n)), "CURRENT_TOKEN_ELEVATION_UNAVAILABLE")
            # FILE_FLAG_BACKUP_SEMANTICS is necessary for opening a
            # directory handle. Refuse an environment where the current
            # token already has enabled backup/restore privileges so this
            # test does not rely on privileged access. Read-only queries.
            for name in ("SeBackupPrivilege","SeRestorePrivilege"):
                luid=Luid()
                need(self.security.LookupPrivilegeValueW(None,name,C.byref(luid)),"ORDINARY_PRIVILEGE_OBSERVATION_UNAVAILABLE")
                requested=OnePrivilegeSet(1,1,LuidAndAttributes(luid,2))
                enabled=W.BOOL()
                need(self.security.PrivilegeCheck(token,C.byref(requested),C.byref(enabled)),"ORDINARY_PRIVILEGE_OBSERVATION_UNAVAILABLE")
                need(not enabled.value,"ORDINARY_TOKEN_HAS_ENABLED_BACKUP_OR_RESTORE")
            return user,bool(elevated.value)
        finally:
            self.kernel.CloseHandle(token)

    def _well_known_sid(self, kind):
        size = W.DWORD(68)  # SECURITY_MAX_SID_SIZE
        sid = C.create_string_buffer(size.value)
        need(self.security.CreateWellKnownSid(kind,None,sid,C.byref(size)), "KNOWN_OS_SID_UNAVAILABLE")
        return sid

    def _acl(self, handle):
        owner, acl, sd = C.c_void_p(), C.c_void_p(), C.c_void_p()
        # GetSecurityInfo retrieves owner/DACL from an already opened handle.
        result = self.security.GetSecurityInfo(handle,1,0x1|0x4,C.byref(owner),None,C.byref(acl),None,C.byref(sd))
        try:
            need(result == 0 and owner.value and acl.value and sd.value, "OWNER_OR_DACL_UNAVAILABLE")
            need(self.security.IsValidSid(owner), "OWNER_SID_UNAVAILABLE")
            need(self.security.EqualSid(owner,self.user_sid), "OWNER_NOT_CURRENT_USER")
            info = AclSizeInfo()
            need(self.security.GetAclInformation(acl,C.byref(info),C.sizeof(info),2), "DACL_INFO_UNAVAILABLE")
            need(0 < info.ace_count <= 512, "DACL_UNVERIFIED")
            current, service, inherited, denied = 0,0,0,0
            current_mask = 0
            for i in range(info.ace_count):
                ace = C.c_void_p()
                need(self.security.GetAce(acl,i,C.byref(ace)) and ace.value, "DACL_ACE_UNAVAILABLE")
                header = C.cast(ace,C.POINTER(AceHeader)).contents
                # Conservative ordinary creation ACL only. No specialized or
                # compound ACE interpretation, no access-control changes.
                need(header.type in (0,1) and 16 <= header.size <= 1024, "DACL_ACE_UNSUPPORTED")
                mask = W.DWORD.from_address(ace.value+4).value
                sid = C.c_void_p(ace.value+8)
                need(self.security.IsValidSid(sid) and 8+self.security.GetLengthSid(sid) <= header.size, "DACL_ACE_SID_UNAVAILABLE")
                if header.flags & 0x8:  # INHERIT_ONLY; observe children separately
                    inherited += 1
                    continue
                if header.type == 1:
                    denied += 1
                    continue
                if not mask:
                    continue
                if self.security.EqualSid(sid,self.user_sid):
                    current += 1
                    current_mask |= mask
                elif self.security.EqualSid(sid,self.system_sid) or self.security.EqualSid(sid,self.admin_sid):
                    service += 1
                else:
                    raise Unavailable("DACL_OTHER_PRINCIPAL_UNVERIFIED")
            # Admit only the straightforward observed current-user allow
            # pattern. A more complicated ACL (including effective deny
            # entries) remains an unqualified coverage gap, not something
            # this fixture changes or reinterprets.
            need(current > 0 and denied == 0, "DACL_CURRENT_USER_ALLOW_UNVERIFIED")
            need((current_mask & 0x10000000) or
                 (current_mask & 0x20083)==0x20083 or
                 (current_mask & 0xC0000000)==0xC0000000,
                 "DACL_CURRENT_USER_READ_WRITE_UNVERIFIED")
            return {"ownerIsCurrentUser":True,"ordinaryCurrentUserAceCount":current,
                    "ordinaryCurrentUserReadWriteObserved":True,
                    "osServiceAdminAceCount":service,"inheritOnlyAceCount":inherited,"denyAceCount":denied}
        finally:
            if sd.value:
                self.kernel.LocalFree(sd)

    def _id_and_attrs(self, handle, directory):
        attr, ident = AttrInfo(), FileIdInfo()
        # FILE_INFO_BY_HANDLE_CLASS FileAttributeTagInfo=9, FileIdInfo=18.
        need(self.kernel.GetFileInformationByHandleEx(handle,9,C.byref(attr),C.sizeof(attr)), "ATTRIBUTES_UNAVAILABLE")
        need(not attr.attributes & self.UNSUPPORTED_ATTRS and not attr.tag, "UNSUPPORTED_NATIVE_MEMBER")
        need(bool(attr.attributes & 0x10) == directory, "NATIVE_MEMBER_TYPE_MISMATCH")
        need(self.kernel.GetFileInformationByHandleEx(handle,18,C.byref(ident),C.sizeof(ident)), "FULL_FILE_ID_UNAVAILABLE")
        need(ident.volume and any(ident.file_id), "FULL_FILE_ID_UNVERIFIED")
        return {"volumeSerial":f"{ident.volume:016x}","fileId":bytes(ident.file_id).hex()}

    def _final_name(self, handle, path):
        buf = C.create_unicode_buffer(32768)
        n = self.kernel.GetFinalPathNameByHandleW(handle,buf,len(buf),0)
        need(0 < n < len(buf), "FINAL_NATIVE_PATH_UNAVAILABLE")
        final = buf.value
        # Only ordinary local DOS-drive names are admitted; no alternate
        # volume/device or UNC names. Equality is a host observation, not the
        # general path containment or authorization mechanism.
        need(final.startswith("\\\\?\\") and not final.startswith("\\\\?\\UNC\\"), "FINAL_NATIVE_PATH_UNVERIFIED")
        need(os.path.normcase(final[4:]) == os.path.normcase(str(path.absolute())), "FINAL_NATIVE_PATH_DIFFERS")

    def observe(self, path: Path, directory: bool, check_volume=False):
        # Only called by fixed-fixture harness. OPEN_REPARSE_POINT inspects
        # the ordinary object rather than assuming a displayed path.
        handle = self.kernel.CreateFileW(str(path),self.READ_OBSERVATION,1|2|4,None,3,0x02000000|0x00200000,None)
        need(handle is not None and handle != self.INVALID_HANDLE, "NATIVE_OPEN_UNAVAILABLE")
        try:
            ident = self._id_and_attrs(handle,directory)
            self._final_name(handle,path)
            acl = self._acl(handle)
            evidence = {"identity":ident,"accessObservation":acl}
            if check_volume:
                need(self.kernel.GetDriveTypeW(Path(path).anchor) == 3, "FIXED_LOCAL_DRIVE_REQUIRED")
                fs = C.create_unicode_buffer(64)
                serial, max_name, flags = W.DWORD(),W.DWORD(),W.DWORD()
                need(self.kernel.GetVolumeInformationByHandleW(handle,None,0,C.byref(serial),C.byref(max_name),C.byref(flags),fs,len(fs)), "VOLUME_FS_UNAVAILABLE")
                need(fs.value.upper() == "NTFS", "NTFS_REQUIRED")
                evidence.update({"filesystem":"NTFS","driveType":"fixed","tokenElevated":self.elevated,
                                 "backupRestorePrivilegesEnabled":False,
                                 "unelevatedDesktopQualified":False})
            return evidence
        finally:
            self.kernel.CloseHandle(handle)

    def from_open_file(self, fd):
        # Bind actual reads to the observed file via Python's own opened handle.
        import msvcrt
        handle = msvcrt.get_osfhandle(fd)
        need(handle != -1, "OPEN_FILE_HANDLE_UNAVAILABLE")
        return self._id_and_attrs(handle,False)
