"""Bounded, read-only projection/scratch owner+DACL/reparse observer; no edits, elevation or user file reads."""
from contextlib import ExitStack
from importlib.util import module_from_spec,spec_from_file_location
import ctypes as C
import json, os, re, sys
from pathlib import Path,PureWindowsPath

def load(fixed):
    spec=spec_from_file_location(fixed,Path(__file__).with_name(fixed+'.py'))
    module=module_from_spec(spec);spec.loader.exec_module(module);return module

def observe(req):
    if sys.platform!='win32' or set(req)!={'profile','area','entries'}:raise ValueError()
    ac=load('win_profile_acl');h=load('win_profile_handles')
    acl=ac.OrdinaryAccess();api=h.Api()
    # The historic observer checks effective permissions on every actual child.
    # For fresh scratch/output there must also be no inherited right that
    # would expose future descendants before they can be observed.
    creator=acl.known_sid(3); principal=acl.principal; old_policy=ac.ordinary_acl_policy
    acl.principal=lambda sid,user: 'creator-owner' if acl.equal(sid,creator) else principal(sid,user)
    def new_policy(owner,aces,current,directory):
        old_policy(owner,aces,current,directory)
        if not directory:return
        for kind,flags,mask,who in aces:
            if kind!=0 or not flags&3 or who in ('current-user','system','builtin-admin') or (who=='creator-owner' and flags&8):continue
            if mask & ~ac.ALLOWED_METADATA:raise ValueError()
    ac.ordinary_acl_policy=new_policy
    profile=PureWindowsPath(req['profile'])
    if not re.fullmatch(r'[A-Za-z]:\\',profile.anchor) or profile.name!='profile' or len(profile.parts)<3 or str(profile)!=req['profile']:raise ValueError()
    if req['area'] not in ('pair-document-processing','pair-kb-lite'):raise ValueError()
    if not 1<=len(req['entries'])<=384:raise ValueError()
    base=profile/req['area']; seen=set()
    with ExitStack() as common:
        token,user,query,elevated=acl.token(common)
        for row in req['entries']:
            if not isinstance(row,list) or len(row)!=5:raise ValueError()
            raw,kind,dev,ino,birth=row; target=PureWindowsPath(raw)
            if kind not in ('file','directory') or raw in seen or raw!=str(target) or not all(isinstance(x,str) and re.fullmatch(r'[0-9]{1,32}',x) for x in (dev,ino,birth)):raise ValueError()
            seen.add(raw)
            if target!=profile and target!=base and base not in target.parents:raise ValueError()
            if req['area']=='pair-kb-lite' and target not in (base,profile) and (target!=base/'.pair-kc-code' and base/'.pair-kc-code' not in target.parents):raise ValueError()
            if any(x in ('.','..') or ':' in x or '\x00' in x for x in target.parts[1:]) or len(target.parts)>100:raise ValueError()
            with ExitStack() as stack:
                parent=stack.enter_context(api.drive_root(profile.anchor)); path=PureWindowsPath(profile.anchor)
                for part in target.parts[1:]:
                    path=path/part
                    private=path==profile.parent or profile.parent in path.parents
                    directory=path!=target or kind=='directory'
                    parent=stack.enter_context(api.child(parent,part,directory,private_metadata=private))
                    attr=ac.AttrInfo()
                    if not api.extra(parent,9,C.byref(attr),C.sizeof(attr)) or attr.tag or attr.attrs&ac.UNSUPPORTED_ATTRS:raise ValueError()
                    if private:acl.checked_acl(parent,user,query,directory)
                full,legacy,_=api.checked(parent,kind=='directory')
                if int(full['volume'],16)==0 or legacy!={'dev':dev,'ino':ino,'birth':birth}:raise ValueError()
    return {'ok':True,'checked':len(seen),'tokenElevated':elevated}

if __name__=='__main__':
    try:
        b=sys.stdin.buffer.read(524289)
        if len(b)>524288:raise ValueError()
        result=observe(json.loads(b))
    except Exception:
        result={'ok':False}
    print(json.dumps(result,separators=(',',':')))
