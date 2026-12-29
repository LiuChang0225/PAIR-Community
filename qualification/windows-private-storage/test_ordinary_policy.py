"""Source-only normal ACL classifier/path tests. No Windows native claim."""
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
import unittest
import ctypes as C
import struct

spec=spec_from_file_location("private_storage",Path(__file__).resolve().parents[2]/"plugins/kb-lite/runtime/win_private_storage.py")
w=module_from_spec(spec);spec.loader.exec_module(w)


class Policy(unittest.TestCase):
    def test_current_token_access_and_standard_admin_roles(self):
        rows=[(0,0,w.READ_WRITE,"current-user"),(0,0,0x1F01FF,"system"),(0,0,0x1F01FF,"builtin-admin")]
        for owner in ("current-user","system","builtin-admin"):
            w.ordinary_acl_policy(owner,rows,True,True)
        with self.assertRaisesRegex(w.Unavailable,"PRIVATE_STORAGE_CURRENT_ACCESS_DENIED"):
            w.ordinary_acl_policy("current-user",rows,False,True)

    def test_supported_metadata_and_ordinary_deny_do_not_broaden_privacy(self):
        current=(0,0,w.READ_WRITE,"current-user")
        w.ordinary_acl_policy("current-user",[current,(1,0,0x1F01FF,"other"),(0,0,w.ALLOWED_METADATA|0x20,"other")],True,True)
        w.ordinary_acl_policy("current-user",[current,(0,8,0x1F01FF,"other")],True,False)

    def test_other_content_permission_and_unrecognized_owner_are_not_private(self):
        current=(0,0,w.READ_WRITE,"current-user")
        for mask in (1,2,0x10000,0x40000,0x80000000):
            with self.assertRaisesRegex(w.Unavailable,"PRIVATE_STORAGE_OTHER_CONTENT_ACCESS"):
                w.ordinary_acl_policy("current-user",[current,(0,0,mask,"other")],True,True)
        with self.assertRaisesRegex(w.Unavailable,"PRIVATE_STORAGE_OWNER_UNVERIFIED"):
            w.ordinary_acl_policy("other",[current],True,True)
        with self.assertRaisesRegex(w.Unavailable,"PRIVATE_STORAGE_ACL_TYPE_UNSUPPORTED"):
            w.ordinary_acl_policy("current-user",[current,(7,0,1,"other")],True,True)

    def test_token_privileges_native_abi_and_enabled_only(self):
        self.assertEqual(w.TokenPrivileges.privileges.offset,4)
        self.assertEqual(C.sizeof(w.LuidAndAttributes),12)
        rows=[(17,0,1),(18,-1,2),(99,0,3)]
        raw=struct.pack("<I",len(rows))+b"".join(struct.pack("<IiI",*row) for row in rows)
        buffer=C.create_string_buffer(raw,len(raw))
        self.assertEqual(w.enabled_privileges(buffer,len(raw)),{(18,-1),(99,0)})
        empty=C.create_string_buffer(struct.pack("<I",0),4)
        self.assertEqual(w.enabled_privileges(empty,4),set())
        for size in (0,3,len(raw)-1,len(raw)+1):
            with self.assertRaisesRegex(w.Unavailable,"PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE"):
                w.enabled_privileges(buffer,size)

    def test_fixed_current_profile_shape(self):
        profile=r"C:\Users\synthetic\AppData\Local\PAIR\data\profile"
        base=profile+r"\pair-kb-lite";root=base+r"\kc-wikiskill-activation";entry=root+r"\target_synthetic\record.json"
        pin={k:"1" for k in ("dev","ino","birth")}
        req={"profile":profile,"dataRoot":base,"transactionRoot":root,"path":entry,"kind":"file",
             "pins":{k:pin for k in ("ownedWork","profile","dataRoot","transactionRoot","entry")}}
        self.assertEqual(str(w.paths_from_request(req)[1]),entry)
        with self.assertRaisesRegex(w.Unavailable,"PRIVATE_STORAGE_SCOPE_INVALID"):
            w.paths_from_request({**req,"path":base+r"\unrelated.json"})


if __name__=="__main__": unittest.main()
