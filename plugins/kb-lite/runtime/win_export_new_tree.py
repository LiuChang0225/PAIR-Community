"""Explicit local export only: create one new named child of the selected directory.

Never opens an existing data file for writes. The only deletable object is the
fixed PAIR incomplete marker created in phase 1, matched by its native identity
and content after a second complete read of the exported tree.
"""
from contextlib import contextmanager
import ctypes as c
import re


def complete_inventory(actual_files, actual_dirs, expected_files, expected_dirs):
    def rows(files):
        return sorted((x["path"], x["size"], x["sha"]) for x in files)
    return rows(actual_files) == rows(expected_files) and sorted(actual_dirs) == sorted(expected_dirs)


def marker_bytes(export_id):
    if not isinstance(export_id, str) or not re.fullmatch(r"export_[0-9a-f]{32}", export_id):
        raise ValueError("invalid export id")
    return ("PAIR export incomplete; do not open as a finished vault.\n" + export_id + "\n").encode("ascii")


@contextmanager
def owned_marker(w, api, parent, fixed_name, full_id, payload, need):
    need(fixed_name == "PAIR-EXPORT-INCOMPLETE.txt", "KC_EXPORT_MARKER_CHANGED")
    encoded = fixed_name.encode("utf-16le")
    buf = c.create_unicode_buffer(fixed_name)
    name = w.UnicodeString(len(encoded), len(encoded)+2, c.cast(buf, w.H))
    obj = w.Attributes(c.sizeof(w.Attributes),parent,c.pointer(name),0x40,None,None)
    handle, ios = w.H(), w.IoStatus()
    # DELETE is requested only for the exact transaction's own marker; never use delete-on-open.
    access = w.ATTR | w.SYNCHRONIZE | 1 | 0x10000
    need(api.open(c.byref(handle),access,c.byref(obj),c.byref(ios),1,0x00200000|0x20|0x40)==0 and handle.value,
         "KC_EXPORT_MARKER_CHANGED")
    try:
        observed, _, meta = api.checked(handle.value,False)
        need(observed == full_id and meta[0] == len(payload), "KC_EXPORT_MARKER_CHANGED")
        got, content = w.U32(), c.create_string_buffer(len(payload))
        need(api.read(handle.value,content,len(payload),c.byref(got),None) and got.value == len(payload)
             and content.raw == payload, "KC_EXPORT_MARKER_CHANGED")
        yield handle.value
    finally:
        api.close(handle)


def run(req, w, stage, valid, incomplete):
    need = stage.require
    expected_keys={"source","destination","newName","exportId","windowsNewExport"}
    final=req.get("finalize") is True
    if final:
        expected_keys |= {"finalize","exportChildIdentity","expectedFiles","expectedDirectories","markerIdentity","sourceIdentity"}
    kinds={"export-vault":"kcExportSelection", "share-output":"kcShareOutputSelection"}
    need(set(req)==expected_keys and set(req["windowsNewExport"])=={"sourceBirth","purpose"}
         and req["windowsNewExport"]["purpose"] in kinds, "KC_DIRECTORY_GRANT_REQUIRED")
    src, dst, name = req["source"], req["destination"], req["newName"]
    sel=dst.get(kinds[req["windowsNewExport"]["purpose"]])
    need(isinstance(sel,dict), "KC_DIRECTORY_GRANT_REQUIRED")
    need(set(sel)=={"parent","base","windows"} and set(sel["windows"])=={"parent","base"}
         and dst["identity"]==[sel["base"]["dev"],sel["base"]["ino"]], "KC_DIRECTORY_GRANT_REQUIRED")
    valid(name)
    need(not name.startswith("."), "KC_PATH_INVALID")
    payload=marker_bytes(req["exportId"])
    birth=req["windowsNewExport"]["sourceBirth"]
    def check_source(api, handle):
        file_id, legacy, _ = api.checked(handle, True)
        need(src["identity"]==[legacy["dev"],legacy["ino"]] and birth==legacy["birth"], "KC_DIRECTORY_CHANGED")
        return file_id
    def check_target(api, ancestor, base):
        for key, h in (("parent",ancestor),("base",base)):
            physical,legacy,_=api.checked(h,True)
            need(legacy==sel[key] and physical==sel["windows"][key], "KC_DIRECTORY_CHANGED")
    def named_roots(source_id):
        need(w.capture_destination(dst["path"],sel)==sel["windows"], "KC_DIRECTORY_CHANGED")
        with w.directory_handles(src["path"]) as (api,_,h):
            need(check_source(api,h)==source_id,"KC_DIRECTORY_CHANGED")

    with w.directory_handles(src["path"],listed=True) as (api, _, source), w.directory_handles(dst["path"]) as (other,ancestor,target):
        # Windows handles are process local; all Api instances call the same documented system libraries.
        source_id=check_source(api,source);check_target(other,ancestor,target)
        need(source_id!=sel["windows"]["base"],"KC_DIRECTORY_CHANGED")
        writer=stage.NewEntries(w,api)
        if not final:
            # FILE_CREATE refuses an existing file or folder. No overwrite/cleanup of user data.
            with writer.directory(target,name) as child:
                child_id=api.checked(child,True)[0]
                with writer.file(child,incomplete) as marker:
                    marker_id=api.checked(marker,False)[0]
                    put=w.U32()
                    need(writer.write(marker,payload,len(payload),c.byref(put),None) and put.value==len(payload)
                         and writer.flush(marker), "KC_EXPORT_INCOMPLETE")
                files,dirs,_=stage.stream_tree(w,api,source,valid,incomplete,stage=writer,destination=child)
                with api.child(target,name,True) as h:
                    need(api.checked(h,True)[0]==child_id,"KC_DIRECTORY_CHANGED")
                named_roots(source_id)
                return {"ok":True,"files":files,"directories":dirs,"excluded":[],"sourceIdentity":source_id,
                        "exportChildIdentity":child_id,"markerIdentity":marker_id}
        need(source_id==req["sourceIdentity"],"KC_DIRECTORY_CHANGED")
        with api.child(target,name,True,True) as child:
            need(api.checked(child,True)[0]==req["exportChildIdentity"],"KC_DIRECTORY_CHANGED")
            with owned_marker(w,api,child,incomplete,req["markerIdentity"],payload,need) as marker:
                files,dirs,_=stage.stream_tree(w,api,child,valid,incomplete,skip_marker=True)
                need(complete_inventory(files,dirs,req["expectedFiles"],req["expectedDirectories"]),"KC_EXPORT_DIGEST_CHANGED")
                named_roots(source_id)
                with api.child(target,name,True) as h:
                    need(api.checked(h,True)[0]==req["exportChildIdentity"],"KC_DIRECTORY_CHANGED")
                kernel=c.WinDLL("kernel32.dll",use_last_error=True,winmode=0x800)
                disposition=kernel.SetFileInformationByHandle
                disposition.argtypes=[w.H,c.c_int,w.H,w.U32]
                disposition.restype=c.c_int
                value=c.c_ubyte(1)  # FILE_DISPOSITION_INFO.DeleteFile = TRUE (BOOLEAN)
                need(disposition(marker,4,c.byref(value),c.sizeof(value)),"KC_EXPORT_INCOMPLETE")
            # Report completion only after the verified marker was closed and is absent.
            need(not any(n==incomplete for n,_,_ in api.names(child)),"KC_EXPORT_INCOMPLETE")
            return {"ok":True,"published":True,"warnings":["DIRECTORY_SYNC_UNCONFIRMED"]}
