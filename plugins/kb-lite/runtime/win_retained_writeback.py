"""Internal normal Windows operations for the reviewed KC retained transaction.

No standalone entry point. The existing trusted coordinator must first publish
its complete approved intent and establish the ordinary native writer capability.
All names come from that one plan; actual selected directory identities and
candidate bytes are checked. No privilege, ACL, policy, or source scope change.
This module does not publish CURRENT/outcome or claim directory/power durability.
"""
from contextlib import ExitStack, contextmanager
import ctypes as c
import ntpath
import os
import re
from pathlib import Path

class Pending(ValueError):
    pass

def require(value, code="KC_WRITEBACK_RECOVERY_REQUIRED"):
    if not value:
        raise Pending(code)

def same_digest(entry, digest):
    return entry is not None and entry.get("sha")==digest

def validate_entries(plan,changes,segments):
    # The outer coordinator additionally validates the complete original
    # operation-specific delta against its immutable before/after trees.
    require(plan.get("kind")=="pair-windows-retained-writeback/v1")
    identifier=plan.get("id","")
    require(re.fullmatch(r"txn_[0-9a-f]{32}",identifier))
    root=".pair-kc-writeback-retained-"+identifier
    require(plan.get("retainedRoot")==root)
    entries=plan.get("entries")
    require(isinstance(entries,list) and len(entries)==len(changes)>0)
    seen=set()
    added_dirs={change["path"][:-1]:n for n,change in enumerate(changes)
                if change.get("directory") is True and change.get("kind")=="added"}
    def stage_for(path,temporary):
        parts=path.split("/")
        for i in range(1,len(parts)+1):
            stem="/".join(parts[:i])
            if stem in added_dirs:
                leaf=".pair-kc-writeback-stage-"+identifier+"-"+str(added_dirs[stem])
                return "/".join(parts[:i-1]+[leaf]+parts[i:])
        require(temporary is not None)
        return "/".join(parts[:-1]+[temporary])
    for n,(entry,change) in enumerate(zip(entries,changes)):
        directory=change.get("directory") is True
        for key in ("path","kind","beforeSha","afterSha"):
            require(entry.get(key)==change.get(key))
        require((entry.get("directory") is True)==directory)
        path=entry["path"]
        segments(path,directory)
        require(path.casefold() not in seen)
        seen.add(path.casefold())
        old,new=change["beforeSha"],change["afterSha"]
        dig=lambda x:isinstance(x,str) and re.fullmatch(r"[a-f0-9]{64}",x)
        if directory:
            require(change["kind"] in ("added","deleted") and old is None and new is None)
            before=change["kind"]=="deleted";after=not before
        else:
            require((change["kind"]=="added" and old is None and dig(new)) or
                    (change["kind"]=="deleted" and dig(old) and new is None) or
                    (change["kind"]=="modified" and dig(old) and dig(new) and old!=new))
            before=old is not None;after=new is not None
        temporary=change.get("temporary")
        if directory:
            require(temporary is None)
        else:
            require(isinstance(temporary,str) and re.fullmatch(r"\.pair-kc-writeback-tmp_[a-f0-9]{32}",temporary))
        stage=stage_for(path[:-1] if directory else path,temporary) if after else None
        if stage is not None:segments(stage+("/" if directory else ""),directory)
        require(entry.get("stage")==stage)
        require(entry.get("retainedBefore")==(root+"/before-"+str(n) if before else None))
        require(entry.get("retainedAfter")==(root+"/after-"+str(n) if after else None))
    return root,entries

class RetainedData:
    """Ordinary native operations between already held selected directories."""
    def __init__(self,w,stage,api,base,retained,after,plan,segments):
        self.w=w;self.stage=stage;self.api=api;self.base=base;self.retained=retained
        self.after=after;self.plan=plan;self.segments=segments
        self.base_id=api.checked(base,True)[0];self.retain_id=api.checked(retained,True)[0] if retained is not None else None
        require(self.retain_id is None or self.base_id["volume"]==self.retain_id["volume"])
        self.new=stage.NewEntries(w,api)
        k=c.WinDLL("kernel32.dll",use_last_error=True,winmode=0x800)
        self.final=k.GetFinalPathNameByHandleW
        self.final.argtypes=[w.H,c.c_wchar_p,w.U32,w.U32];self.final.restype=w.U32
        self.move=k.MoveFileExW
        self.move.argtypes=[c.c_wchar_p,c.c_wchar_p,w.U32];self.move.restype=c.c_int
        self.replace=k.ReplaceFileW
        self.replace.argtypes=[c.c_wchar_p,c.c_wchar_p,c.c_wchar_p,w.U32,w.H,w.H];self.replace.restype=c.c_int
        self.delete=k.DeleteFileW
        self.delete.argtypes=[c.c_wchar_p];self.delete.restype=c.c_int
        self.remove_dir=k.RemoveDirectoryW
        self.remove_dir.argtypes=[c.c_wchar_p];self.remove_dir.restype=c.c_int
        self.base_name=self.name(base)
        candidate_name=self.name(after)
        try:
            both=ntpath.commonpath((ntpath.normcase(self.base_name),ntpath.normcase(candidate_name)))
        except ValueError:
            both=None  # reviewed private candidate may be on another volume
        require(both not in (ntpath.normcase(self.base_name),ntpath.normcase(candidate_name)))
        require(retained is None or self.name(retained)==ntpath.join(self.base_name,plan["retainedRoot"]))
        self.buffer=c.create_string_buffer(stage.CHUNK)
    def name(self,handle):
        # Derive the actual native path from a live directory handle, not from
        # a caller's pathname. The outer transaction holds ordinary directory
        # names with no delete sharing until each native operation finishes.
        buf=c.create_unicode_buffer(32768)
        count=self.final(handle,buf,len(buf),0)
        require(0<count<len(buf))
        result=buf.value
        require(re.match(r"^\\\\\?\\[A-Za-z]:\\",result))
        return result
    def operand(self,parent,name):
        require(isinstance(name,str) and name and "\\" not in name and "/" not in name)
        path=self.name(parent)
        require(self.api.checked(parent,True)[0]["volume"]==self.base_id["volume"])
        require(ntpath.commonpath((ntpath.normcase(path),ntpath.normcase(self.base_name)))==ntpath.normcase(self.base_name))
        require(self.api.checked(self.base,True)[0]==self.base_id)
        require(self.retained is not None and self.api.checked(self.retained,True)[0]==self.retain_id)
        require(self.name(self.base)==self.base_name)
        return ntpath.join(path,name)
    @contextmanager
    def parent(self,root,path,directory=False,allow_missing=False):
        parts=self.segments(path,directory)
        with ExitStack() as stack:
            parent=root
            for part in parts[:-1]:
                parent=stack.enter_context(self.api.child(parent,part,True,optional=allow_missing,hold_name=True))
                if parent is None:
                    yield None,parts[-1]
                    return
            yield parent,parts[-1]
    def inspect(self,parent,name,directory=False):
        api=self.api
        with api.child(parent,name,directory,listed=directory,optional=True) as h:
            if h is None:return None
            full,legacy,meta=api.checked(h,directory)
            require(full["volume"]==api.checked(parent,True)[0]["volume"])
            before=self.stage.stamp(api,h,directory)
            if directory:
                result={"id":full,"birth":legacy["birth"],"empty":next(iter(api.names(h)),None) is None}
            else:
                _,sha,_=self.stage.stream_file(self.w,api,h,meta[0],self.buffer)
                result={"id":full,"birth":legacy["birth"],"sha":sha,"size":meta[0]}
            require(before==self.stage.stamp(api,h,directory))
            return result
    def location(self,entry,key):
        value=entry[key]
        if value is None:return None
        require(value.startswith(self.plan["retainedRoot"]+"/"))
        return value.split("/")[1]

    @contextmanager
    def artifact(self,entry,key):
        if entry[key] is None:
            yield None,None
        elif key=="stage":
            directory=entry.get("directory") is True
            with self.parent(self.base,entry[key]+("/" if directory else ""),directory,allow_missing=True) as names:
                yield names
        else:
            yield self.retained,self.location(entry,key)

    def artifact_state(self,entry,key):
        with self.artifact(entry,key) as (parent,name):
            return self.inspect(parent,name,entry.get("directory") is True) if parent is not None else None

    def stage_contents(self,entries,objects):
        # A staged new subtree may contain only its own complete, recorded
        # descendants. Its parent is the actual intended destination parent.
        for entry,row in zip(entries,objects):
            if not entry["stage"] or entry.get("directory") is not True:continue
            with self.artifact(entry,"stage") as (parent,name):
                if parent is None:continue
                with self.api.child(parent,name,True,True,optional=True) as directory:
                    if directory is None:continue
                    require(self.api.checked(directory,True)[0]==row["afterId"])
                    prefix=entry["stage"]+"/"
                    allowed={e["stage"][len(prefix):] for e in entries if e["stage"] and e["stage"].startswith(prefix)
                             and "/" not in e["stage"][len(prefix):]}
                    require(all(child in allowed for child,_,_ in self.api.names(directory)),
                            "KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
    def move_exact(self,src,source,dst,dest,expected,directory=False,*,prepared_subtree=False):
        initial=self.inspect(src,source,directory)
        require(initial==expected and initial is not None)
        if directory and not prepared_subtree:require(initial["empty"])
        require(self.inspect(dst,dest,directory) is None)
        require(self.move(self.operand(src,source),self.operand(dst,dest),0x8))
        require(self.inspect(src,source,directory) is None)
        require(self.inspect(dst,dest,directory)==initial)

    def replace_exact(self,parent,leaf,staged_parent,staged_name,backup_name,old,new):
        live=self.inspect(parent,leaf);staged=self.inspect(staged_parent,staged_name)
        require(live==old and staged==new and live is not None and staged is not None)
        require(self.inspect(self.retained,backup_name) is None)
        # One normal same-volume Windows replacement with the retained exact
        # original, no ignored permission/metadata or unsupported replace flags.
        require(self.replace(self.operand(parent,leaf),self.operand(staged_parent,staged_name),
                             self.operand(self.retained,backup_name),0,None,None))
        visible=self.inspect(parent,leaf);backup=self.inspect(self.retained,backup_name)
        require(same_digest(visible,new["sha"]) and same_digest(backup,old["sha"]))
        require(visible["id"]==staged["id"] and backup["id"]==live["id"])
        require(visible["birth"]==live["birth"] and backup["birth"]==live["birth"])
        require(self.inspect(staged_parent,staged_name) is None)

    def live(self,entry,missing_parent=True):
        with self.parent(self.base,entry["path"],entry.get("directory") is True,allow_missing=missing_parent) as (p,n):
            return self.inspect(p,n,entry.get("directory") is True) if p is not None else None

    def check_retained_names(self,entries):
        if self.retained is None:return
        allowed={self.location(e,k) for e in entries for k in ("retainedBefore","retainedAfter") if e[k] is not None}
        require(all(name in allowed for name,_,_ in self.api.names(self.retained)))

    def prepare(self,entries):
        # All actual original identities are observed before staging a single
        # after image. A previous area of any name/content is never adopted.
        require(next(iter(self.api.names(self.retained)),None) is None,"KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
        objects=[]
        for entry in entries:
            directory=entry.get("directory") is True
            old=self.live(entry)
            has_old=entry["kind"]=="deleted" if directory else entry["beforeSha"] is not None
            require((old is not None)==has_old)
            if old is not None and not directory:require(old["sha"]==entry["beforeSha"])
            previous_parent=None
            if old is not None:
                with self.parent(self.base,entry["path"],directory) as (parent,_):
                    previous_parent=self.api.checked(parent,True)[0]
            objects.append({"path":entry["path"],"beforeId":old["id"] if old else None,
                            "afterId":None,"beforeParentId":previous_parent,"afterParentId":None})
        # Complete directories in order of their destination ancestry, then
        # files. Every new object is first created in its real eventual parent
        # (or inside its staged, normally inherited destination subtree).
        pairs=sorted(zip(entries,objects),key=lambda v:(v[0].get("directory") is not True,v[0]["path"].count("/"),v[0]["path"]))
        for entry,object_row in pairs:
            if entry["stage"] is None:continue
            directory=entry.get("directory") is True
            with self.artifact(entry,"stage") as (dp,name):
                require(dp is not None and self.inspect(dp,name,directory) is None)
                with self.parent(self.after,entry["path"],directory) as (sp,sn):
                    reviewed=self.inspect(sp,sn,directory);require(reviewed is not None)
                    object_row["afterParentId"]=self.api.checked(dp,True)[0]
                    if directory:
                        with self.new.directory(dp,name) as dest:
                            created=self.api.checked(dest,True)[0]
                    else:
                        require(reviewed["sha"]==entry["afterSha"])
                        with self.api.child(sp,sn,False) as source,self.new.file(dp,name) as dest:
                            stamp=self.stage.stamp(self.api,source,False)
                            require(stamp[0]==reviewed["id"])
                            created=self.api.checked(dest,False)[0]
                            _,sha,_=self.stage.stream_file(self.w,self.api,source,reviewed["size"],self.buffer,stage=self.new,output=dest)
                            require(sha==entry["afterSha"] and stamp==self.stage.stamp(self.api,source,False))
                    actual=self.inspect(dp,name,directory)
                    require(actual is not None and actual["id"]==created)
                    require(actual["empty"] if directory else actual["sha"]==entry["afterSha"])
                    object_row["afterId"]=created
        self.check_retained_names(entries)
        self.stage_contents(entries,objects)
        return {"kind":"kc-windows-retained-prepared/v1","planId":self.plan["id"],
                "retentionIdentity":self.retain_id,"objects":objects}

    def row_state(self,entry,row,final=None):
        directory=entry.get("directory") is True
        live=self.live(entry)
        locations={}
        for key in ("stage","retainedBefore","retainedAfter"):
            locations[key]=self.artifact_state(entry,key)
        bid,aid=row["beforeId"],row["afterId"]
        bcount=acount=0
        for location,value in [("live",live),*locations.items()]:
            if value is None:continue
            identity=value["id"]
            if bid is not None and identity==bid:
                require(location in ("live","retainedBefore"))
                if not directory:require(value["sha"]==entry["beforeSha"])
                bcount+=1
            elif aid is not None and identity==aid:
                require(location in ("live","stage","retainedAfter"))
                if not directory:require(value["sha"]==entry["afterSha"])
                acount+=1
            else:
                require(False,"KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
            if location=="live":
                expected_parent=row["beforeParentId"] if identity==bid else row["afterParentId"]
                with self.parent(self.base,entry["path"],directory) as (parent,name):
                    require(self.api.checked(parent,True)[0]==expected_parent and self.inspect(parent,name,directory)==value)
            elif location=="stage":
                with self.artifact(entry,"stage") as (parent,name):
                    require(parent is not None and self.api.checked(parent,True)[0]==row["afterParentId"] and self.inspect(parent,name,directory)==value)
            if directory and location not in ("live","stage"):require(value["empty"])
        # A genuine prepared object is conserved in one of its journal-named
        # locations until the verified final outcome authorizes its cleanup.
        if final is None:
            require(bcount==(1 if bid is not None else 0) and acount==(1 if aid is not None else 0))
        else:
            wanted=aid if final=="complete" else bid
            require((live is None) if wanted is None else live is not None and live["id"]==wanted)
            require(bcount<=int(bid is not None) and acount<=int(aid is not None))
        return live,locations

    def operation(self,entry,row,complete,entries,objects):
        directory=entry.get("directory") is True
        desired=row["afterId"] if complete else row["beforeId"]
        live,locations=self.row_state(entry,row)
        if (live is None and desired is None) or (live is not None and live["id"]==desired):return
        with self.parent(self.base,entry["path"],directory) as (parent,leaf):
            expected_parent=row["afterParentId"] if desired is not None and complete else row["beforeParentId"] if desired is not None else row["beforeParentId"] if live["id"]==row["beforeId"] else row["afterParentId"]
            require(self.api.checked(parent,True)[0]==expected_parent)
            if complete and not directory and live is not None and desired is not None:
                # Original and approved staged object must still match the
                # physical preparation receipt, not merely the reviewed bytes.
                which="stage" if locations["stage"] is not None else "retainedAfter"
                with self.artifact(entry,which) as (staged_parent,staged_name):
                    require(staged_parent is not None)
                    self.replace_exact(parent,leaf,staged_parent,staged_name,
                                       self.location(entry,"retainedBefore"),live,locations[which])
            else:
                if live is not None:
                    old=live["id"]==row["beforeId"]
                    key="retainedBefore" if old else "retainedAfter"
                    self.move_exact(parent,leaf,self.retained,self.location(entry,key),live,directory)
                if desired is not None:
                    which="retainedBefore" if not complete else "stage" if locations["stage"] is not None else "retainedAfter"
                    expected=locations[which];require(expected is not None and expected["id"]==desired)
                    with self.artifact(entry,which) as (source,name):
                        require(source is not None)
                        subtree=directory and which=="stage"
                        if subtree:
                            self.stage_contents(entries,objects)
                            for staged,proof in zip(entries,objects):
                                if staged["stage"] and staged["stage"].startswith(entry["stage"]+"/"):
                                    actual=self.artifact_state(staged,"stage")
                                    require(actual is not None and actual["id"]==proof["afterId"])
                                    if staged.get("directory") is not True:require(actual["sha"]==staged["afterSha"])
                        self.move_exact(source,name,parent,leaf,expected,directory,prepared_subtree=subtree)
        self.row_state(entry,row)

    def cleanup(self,entries,objects,final):
        # Only after the trusted coordinator rereads the recorded final
        # authoritative state and the actual whole selected tree. Even then,
        # exact per-object identity/hash/type and emptiness are mandatory.
        self.check_retained_names(entries)
        for entry,row in zip(entries,objects):self.row_state(entry,row,final)
        self.stage_contents(entries,objects)
        # Remove a known stage subtree bottom-up, only exact prepared objects;
        # never recursively remove an unknown directory or guess ownership.
        pairs=sorted(zip(entries,objects),key=lambda v:(v[0].get("directory") is True,-v[0]["path"].count("/"),v[0]["path"]))
        for entry,row in pairs:
            _,locations=self.row_state(entry,row,final)
            directory=entry.get("directory") is True
            for key,value in locations.items():
                if value is None:continue
                with self.artifact(entry,key) as (parent,name):
                    require(parent is not None and self.inspect(parent,name,directory)==value)
                    if directory:require(value["empty"])
                    target=self.operand(parent,name)
                    require(self.remove_dir(target) if directory else self.delete(target))
                    require(self.inspect(parent,name,directory) is None)
        if self.retained is not None:require(next(iter(self.api.names(self.retained)),None) is None)

def valid_identity(identity,volume):
    return (isinstance(identity,dict) and identity.get("volume")==volume and
            isinstance(identity.get("id"),str) and re.fullmatch(r"[a-f0-9]{32}",identity["id"]) and
            set(identity)=={"volume","id"})

def check_receipt(receipt,plan,entries,volume,actual_retention):
    require(isinstance(receipt,dict) and receipt.get("kind")=="kc-windows-retained-prepared/v1" and receipt.get("planId")==plan["id"],
            "KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
    retention=receipt.get("retentionIdentity")
    require(valid_identity(retention,volume) and (actual_retention is None or actual_retention==retention),
            "KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
    objects=receipt.get("objects");require(isinstance(objects,list) and len(objects)==len(entries))
    used={retention["id"]}
    for entry,row in zip(entries,objects):
        require(row.get("path")==entry["path"] and set(row)=={"path","beforeId","afterId","beforeParentId","afterParentId"})
        for field,artifact in (("beforeId","retainedBefore"),("afterId","retainedAfter")):
            identity=row[field]
            if entry[artifact] is None:require(identity is None)
            else:
                require(valid_identity(identity,volume) and identity["id"] not in used)
                used.add(identity["id"])
            parent=row["beforeParentId" if field=="beforeId" else "afterParentId"]
            require(parent is None if identity is None else valid_identity(parent,volume))
    return objects

def run(request,w,stage,segments):
    """Invoked by the existing coordinator only after actual intent/authority.

    Preparation records actual identities before changing any original leaf.
    No path/prefix alone gives permission to adopt a pre-existing artifact.
    """
    require(os.name=="nt")
    binding=request["binding"];candidate=request["afterTarget"]
    plan=request["windowsPlan"];root,entries=validate_entries(plan,request["changes"],segments)
    choice=request["choice"];require(choice in ("complete","rollback"))
    phase=request["phase"];require(phase in ("prepare","apply","observe","cleanup"))
    selection=binding.get("kcBoundSelection") if request["purpose"]=="open-vault" else binding.get("kcShareInputSelection")
    require(request["purpose"] in ("open-vault","share-input") and selection is not None)
    with ExitStack() as stack:
        if request["purpose"]=="open-vault":
            api,base,_,_=stack.enter_context(w.anchors(Path(binding["path"]),selection,selection["windows"],hold_name=True))
        else:
            api,base,_=stack.enter_context(w.selected_directory(Path(binding["path"]),selection,selection["windows"],listed=True,hold_name=True))
        base_full,legacy,_=api.checked(base,True);require(binding["identity"]==[legacy["dev"],legacy["ino"]])
        _,_,after=stack.enter_context(w.directory_handles(Path(candidate["path"]),hold_name=True))
        _,legacy,_=api.checked(after,True);require(candidate["identity"]==[legacy["dev"],legacy["ino"]])
        with api.child(base,root,True,optional=True) as held:had_area=held is not None
        if phase=="prepare":
            require(not had_area,"KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
            with stage.NewEntries(w,api).directory(base,root) as new:
                created=api.checked(new,True)[0]
        else:created=None
        resolved=choice if phase=="cleanup" or phase=="observe" and request.get("resolved") is True else None
        with ExitStack() as area:
            retain=area.enter_context(api.child(base,root,True,True,hold_name=True,optional=True))
            actual_retention=api.checked(retain,True)[0] if retain is not None else None
            if created is not None:require(created==actual_retention)
            ops=RetainedData(w,stage,api,base,retain,after,plan,segments)
            if phase=="prepare":
                require(retain is not None)
                return {"ok":True,"prepared":ops.prepare(entries),"warnings":["DIRECTORY_SYNC_UNCONFIRMED"]}
            objects=check_receipt(request.get("prepared"),plan,entries,base_full["volume"],actual_retention)
            if resolved is None:require(retain is not None,"KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED")
            ops.check_retained_names(entries)
            for entry,row in zip(entries,objects):ops.row_state(entry,row,resolved)
            ops.stage_contents(entries,objects)
            if phase=="apply":
                def order(pair):
                    entry,_=pair
                    if entry.get("directory") is not True:return (1,0,entry["path"])
                    creating=(entry["kind"]=="added")==int(choice=="complete")
                    return (0 if creating else 2,entry["path"].count("/")*(1 if creating else -1),entry["path"])
                for entry,row in sorted(zip(entries,objects),key=order):
                    ops.operation(entry,row,choice=="complete",entries,objects)
                for entry,row in zip(entries,objects):ops.row_state(entry,row,choice)
            if phase=="cleanup":
                ops.cleanup(entries,objects,choice)
                root_path=ntpath.join(ops.base_name,root)
            else:
                return {"ok":True,"observedOperations":len(entries),"warnings":["DIRECTORY_SYNC_UNCONFIRMED"]}
        if had_area:
            # Close the retained directory's name-hold before removing that
            # exact now-empty actual directory, keeping its selected parent held.
            with api.child(base,root,True,True) as named:
                require(api.checked(named,True)[0]==actual_retention)
                require(next(iter(api.names(named)),None) is None)
            require(ops.name(base)==ops.base_name and api.checked(base,True)[0]==base_full)
            require(ops.remove_dir(root_path))
            with api.child(base,root,True,optional=True) as named:require(named is None)
        return {"ok":True,"cleaned":True,"warnings":["DIRECTORY_SYNC_UNCONFIRMED"]}
