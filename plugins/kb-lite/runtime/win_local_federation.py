"""Read only the selected original KC local/shared projections on Windows.

Uses the same physical NTFS observations and streaming reader as ordinary KC
import. New files are created exclusively inside the Host's fresh private stage;
never under the shared library or personal source. This is not linked writeback.
"""
from contextlib import ExitStack, contextmanager, nullcontext
import base64
import ctypes as c
import unicodedata


class FederationRefused(ValueError):
    pass


def require(ok, code="KC_FEDERATION_SOURCE_CHANGED"):
    if not ok:
        raise FederationRefused(code)


def note_allowed(kind, path, sections, local_top, policies):
    parts=path.split("/")
    if not parts or not path.endswith(".md") or any(not x or x.startswith(".") for x in parts):
        return False
    if kind=="shared":
        return len(parts)>=3 and parts[0]=="wiki" and parts[1] in sections
    return kind=="local" and ((len(parts)>1 and parts[0]=="wiki") or path in local_top or
                               any(parts==[folder,name] for folder,name in policies))


def run(req,w,io,part_ok,sections,local_top,policies):
    source=req["source"];pins=source.get("kcFederationSelection")
    require(isinstance(pins,dict) and set(pins)=={"base","parent","wiki","windows"} and
            set(pins["windows"])=={"base","parent","wiki"} and
            source["identity"]==[pins["base"]["dev"],pins["base"]["ino"]], "KC_FEDERATION_GRANT_REQUIRED")
    kind=req["kind"]
    require(kind in ("local","shared"),"KC_FEDERATION_GRANT_REQUIRED")
    buf=c.create_string_buffer(io.CHUNK)
    with w.anchors(source["path"],pins,pins["windows"]) as (api,base,wiki,ids):
        def physical(h,isdir):
            return io.stamp(api,h,isdir)

        @contextmanager
        def entry(parent,name,isdir,*,optional=False,listed=False,expected=None):
            part_ok(name)
            with api.child(parent,name,isdir,listed,optional=optional) as h:
                if h is None:
                    yield None
                    with api.child(parent,name,isdir,optional=True) as later:
                        require(later is None)
                    return
                before=physical(h,isdir)
                require(before[0]["volume"]==ids["base"]["volume"] and
                        (expected is None or expected==before[0]["id"]))
                yield h
                require(physical(h,isdir)==before)
                with api.child(parent,name,isdir) as later:
                    require(physical(later,isdir)==before)

        if req["command"]=="read":
            # Only read by a verified result ref into an exact private projection.
            path,offset,count=req["path"],req["offset"],req["maxBytes"]
            require(source.get("kcFederationStage") and note_allowed(kind,path,sections,local_top,policies),
                    "KC_FEDERATION_NOTE_NOT_FOUND")
            require(type(offset) is int and type(count) is int and 0<=offset and 1<=count<=65536,
                    "KC_FEDERATION_RANGE_INVALID")
            parts=path.split("/")
            with ExitStack() as stack:
                parent=base
                if parts[0]=="wiki": parent,parts=wiki,parts[1:]
                for name in parts[:-1]: parent=stack.enter_context(entry(parent,name,True))
                file=stack.enter_context(entry(parent,parts[-1],False))
                size,sha,data=io.stream_file(w,api,file,physical(file,False)[1][0],buf,page=(offset,count))
                result={"path":path,"bytes":size,"sha256":sha,"offset":offset,
                        "data":base64.b64encode(data).decode("ascii"),
                        "nextOffset":offset+count if offset+count<size else None}
        else:
            require(req["command"]=="capture","KC_FEDERATION_GRANT_REQUIRED")
            dest=req.get("destination"); target_pin=dest.get("kcFederationStage") if dest else None
            if dest:
                require(isinstance(target_pin,dict) and set(target_pin)=={"parent","base","windows"} and
                        set(target_pin["windows"])=={"parent","base"} and
                        dest["identity"]==[target_pin["base"]["dev"],target_pin["base"]["ino"]] and
                        w.capture_destination(dest["path"],target_pin)==target_pin["windows"] and
                        target_pin["windows"]["base"]!=ids["base"],"KC_FEDERATION_GRANT_REQUIRED")
            writer=io.PrivateStage(w,api) if dest else None
            with (writer.root(dest,target_pin["base"]["birth"]) if dest else nullcontext((None,None))) as (target,target_id):
                if dest: require(target_id==target_pin["windows"]["base"])
                files,dirs,seen=[],[],set()

                def record(rel):
                    key=unicodedata.normalize("NFC",rel).casefold()
                    require(key not in seen,"KC_PATH_COLLISION")
                    seen.add(key)

                def copy_file(h,out,name,rel):
                    record(rel)
                    with (writer.file(out,name) if writer else nullcontext(None)) as copy:
                        size,sha,_=io.stream_file(w,api,h,physical(h,False)[1][0],buf,stage=writer,output=copy)
                    files.append({"path":rel,"sha256":sha,"bytes":size})

                @contextmanager
                def new_dir(out,name,rel):
                    record(rel);dirs.append(rel)
                    with (writer.directory(out,name) if writer else nullcontext(None)) as new:
                        yield new

                def walk(parent,out,prefix):
                    before=physical(parent,True);names=sorted(api.names(parent))
                    for name,attrs,identifier in names:
                        if name.startswith("."): continue
                        part_ok(name);rel=prefix+"/"+name
                        require(not attrs&w.REPARSE,"KC_FEDERATION_FILE_NOT_ALLOWED")
                        if attrs&w.DIR:
                            with entry(parent,name,True,listed=True,expected=identifier) as child,new_dir(out,name,rel) as new:
                                walk(child,new,rel)
                        elif name.endswith(".md"):
                            with entry(parent,name,False,expected=identifier) as child:
                                copy_file(child,out,name,rel)
                    require(physical(parent,True)==before and sorted(api.names(parent))==names)

                with new_dir(target,"wiki","wiki") as wiki_out:
                    if kind=="local":
                        walk(wiki,wiki_out,"wiki")
                    else:
                        found=False
                        for name in sections:
                            with entry(wiki,name,True,listed=True,optional=True) as folder:
                                if folder is None: continue
                                found=True;rel="wiki/"+name
                                with new_dir(wiki_out,name,rel) as new:
                                    walk(folder,new,rel)
                        require(found,"KC_FEDERATION_SHARED_LAYOUT_REQUIRED")

                if kind=="local":
                    for name in local_top:
                        with entry(base,name,False,optional=True) as h:
                            if h is not None: copy_file(h,target,name,name)
                    for folder,name in policies:
                        with entry(base,folder,True,optional=True) as h:
                            if h is None: continue
                            with entry(h,name,False,optional=True) as file:
                                if file is None: continue
                                with new_dir(target,folder,folder) as out:
                                    copy_file(file,out,name,folder+"/"+name)

                if req.get("strictStage") is True:
                    # Inventory only the private tree. Reject an unexpected entry from
                    # its name/metadata without opening or reading its contents.
                    set_files={f["path"] for f in files};set_dirs=set(dirs);found=set()
                    def inventory(parent,prefix):
                        before=physical(parent,True);names=sorted(api.names(parent))
                        for name,attrs,identifier in names:
                            part_ok(name);rel=prefix+"/"+name if prefix else name
                            require(not attrs&w.REPARSE and rel not in found)
                            found.add(rel)
                            if rel in set_dirs:
                                require(attrs&w.DIR)
                                with entry(parent,name,True,listed=True,expected=identifier) as h:
                                    inventory(h,rel)
                            else:
                                require(rel in set_files and not attrs&w.DIR)
                                with entry(parent,name,False,expected=identifier): pass
                        require(physical(parent,True)==before and sorted(api.names(parent))==names)
                    inventory(base,"")
                    require(found==(set_dirs|set_files))
                result={"files":sorted(files,key=lambda x:x["path"]), "directories":sorted(dirs)}
            if dest: require(w.capture_destination(dest["path"],target_pin)==target_pin["windows"])
    require(w.capture(source["path"],pins)==pins["windows"])
    return result
