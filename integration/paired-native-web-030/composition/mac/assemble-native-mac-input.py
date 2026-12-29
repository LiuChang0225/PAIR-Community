#!/usr/bin/env python3
"""Combine exact reviewed Mac PAIR inputs into unsigned Resources (never an app)."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import types

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
BASE = "84d3cecc03a87d43786df7d3ac22ec5d8dd539cd"
WEB = {
    "manifest.json":"8b45aec8c1637d20903bf6e03077fac58e2adb148813fef38263c835b832a897",
    "verified.json":"2dd0a662f318a38de609b12d3d70e378649e84d830103738b8f23a9dba242773",
    "closure.json":"72bd1174e442dc3c246bcba2e77b949792aa9e911dffee2b1c3c0aeda5a3f776",
    "inventory.json":"01e7d379c586096dca294f2c7077a612aea98a960419e2ee675d9a5d2f925a94",
}
OWN = {
    "inventory.json":"359feb13f02eb7f7e4f50bfe5ba0e528492294001d41877ca79546e66296f1ae",
    "verified.json":"3f32c62c502692d20d1bd9e7546b9bf9f4b83de752465dd627bdc304b072646f",
}
PRESEAL = "d1038382ecce8260eed1f009706600a3ced8d16865dae16e4ce36ca982c85f1b"
NODE = "ba7073582822078d8c90bca3facacc46690bc5366fab4b815aeef9148cd6e854"
OWNER = "native-standard-owner-host"
ENTRY = OWNER + "/dist/host/host/standard-091-production-native-profile.js"
LAUNCH = "launch-native-web.sh"
ORDINARY = ["product.patch.yml","product/pair-overlays/10-engineering.patch.yml",
            "product/pair-overlays/20-meeting.patch.yml"]


# Only the three glyphs observed and approved in c058bf5. Keep the existing
# Brand client, theme, tool controls, meeting capture mic and routing unchanged.
APPROVED_NAV = {
    "product/packages/pair-rd-skill-center/lib/client.js": {
        "before":"984d0d2df75d8063356094d41c89c135797df245c41d6f67e542fda54fc7be59",
        "after":"44cdb8315cf8ea7af4474e71b1f90e363d93a65c8b249a40c899fb2620c96575",
        "slots":(
            ("ConnectorIcon()","IconApiOutlineRegular","IconLinkOutlineRegular","{size:18}",False),
            ("SkillCenterIcon({size})","IconSkillOutlineRegular","IconLayersOutlineRegular","{size}",False),
        ),
        "classes":["dsw-icon-link-outline-regular","dsw-icon-layers-outline-regular"],
    },
    "product/packages/pair-meeting-notes/lib/client.js": {
        "before":"b56bb88c90f40113ca1269a44209d6a4bae85d5d204e4ed4f69c10ea68e7b161",
        "after":"d6194a984677e2f4f4ec258b886cca149a44ce0c738a1a2926c148933fd01ba3",
        "slots":(("MeetingPanelIcon()","IconMicrophoneOutlineRegular","IconListPenOutlineRegular","{size:18}",True),),
        "classes":["dsw-icon-list-pen-outline-regular"],
    },
}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def pinned_module(name, pin):
    path = HERE/name
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW),"rb") as file:
        body=file.read(256*1024)
    need(hashlib.sha256(body).hexdigest()==pin,"reviewed assembly helper changed")
    module=types.ModuleType("_pair_"+name.replace("-","_").replace(".py",""))
    module.__file__=str(path)
    sys.modules[module.__name__]=module
    exec(compile(body,str(path),"exec"),module.__dict__)
    return module


def read(p,path,digest,size=256*1024):
    return p.decode(p.read_file(path,size,digest,retain=True)[0])


def clone(a,source,dest):
    a.physical(source,directory=True)
    a.physical(dest.parent,directory=True)
    need(not os.path.lexists(dest) and source.stat().st_dev==dest.parent.stat().st_dev,
         "clone only to a fresh path on the same Mac SSD")
    subprocess.run(["/bin/cp","-cRpP",source,dest],check=True,stdin=subprocess.DEVNULL,
                   env={"PATH":"/usr/bin:/bin","LC_ALL":"C"})


def copy_standard(p,a,b,payload,plan):
    s=plan["standard"]
    receipt=read(p,b.preseal_receipt,PRESEAL)
    need(receipt["status"]=="resource-overlay-prepared"
         and all(receipt[k] is False for k in ("assemblyReady","releaseAdmission","hostCompiled"))
         and receipt["descriptorSha256"]==s["descriptor"] and receipt["engineSha256"]==s["engine"]
         and receipt["sidecarMapSha256"]==s["sidecarMap"]
         and receipt["graphInventorySha256"]==s["reviewedGraphProjectionSource"],
         "source is not the checked Standard preseal")
    clone(a,b.standard_preseal,payload)
    expected=p.scoped_standard_paths(plan,read(p,payload/p.DATA,s["descriptor"],p.BLOCK))
    expected.update(p.reader_paths(plan,read(p,payload/p.INDEX,s["readerIndex"],6*p.BLOCK)))
    checked=p.scan_preseal(payload,expected)
    p.verify_existing_inner_signature(payload)
    p.recheck_preseal(payload,checked)  # stat identities only; don't rehash the Reader
    need(len(expected)==19851,"unexpected Standard resource count")
    return {**{path:["file",mode,digest] for path,(digest,mode,_,_) in expected.items()},
            **{path:["directory",0o500] for path in checked.keys()-expected.keys() if path}}


def copy_web(p,a,d,b,payload):
    src=b.dormant_web
    data={k:read(p,src/k,v,32*p.BLOCK if k=="inventory.json" else 256*1024) for k,v in WEB.items()}
    entries,modes=(data["inventory.json"][k] for k in ("entries","modes"))
    m,v=(data[k] for k in ("manifest.json","verified.json"))
    need(v["manifestSha256"]==WEB["manifest.json"] and m["productInventorySha256"]==WEB["inventory.json"]
         and m["closureSha256"]==WEB["closure.json"] and m["nativeOwnerEntry"]==ENTRY
         and m["productTreeSha256"]==v["productTreeSha256"]==a.sha(a.canonical_json(entries))
         and m["productPathCount"]==v["productPathCount"]==len(entries)==77013
         and m["effectiveFeatureOverlayFiles"]==list(d.DEFAULT_PATCHES) and m["dormantKnowledgeOverlay"]==d.PATCH
         and data["closure.json"]=={**a.CLOSURE,"inventory":820,"internalRelativeLinks":3554}
         and all(v[k] is False for k in ("launched","switched","signed","releaseAdmission")),
         "the reviewed Web product lineage differs")
    entries.pop("preview-policy.patch.yml")
    modes.pop("preview-policy.patch.yml")
    a.clone_product(src/"product",payload)
    shutil.copy2(a.physical(src/"product.patch.yml"),payload/"product.patch.yml",follow_symlinks=False)
    # Adapt only this isolated reference helper call: never even copy the preview sidecar.
    original=a.PATCHES
    try:
        a.PATCHES=("product.patch.yml",)
        need(a.product_map(payload)==(entries,modes),"Web clone differs from its full byte/mode inventory")
    finally:
        a.PATCHES=original
    result={"product":["directory",modes["product"]]}
    for key,row in entries.items():
        if row[0]=="dir":
            result[key]=["directory",modes[key]]
        elif row[0]=="link":
            result[key]=["link",modes[key],row[1]]
        else:
            need(row[0] in ("patch","file"),"unrecognized product entry")
            result[key]=["file",modes[key],row[-1]]
    return result


def rewrite_nav_slots(body, slots):
    for name, old, new, props, preserve_width in slots:
        prefix = f"function {name}{{return(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives."
        original = f"{prefix}{old},{props})".encode("ascii")
        if preserve_width:
            # Keep the minified Meeting line's generated columns intact so its
            # original sourcemap offsets outside this replaced name still work.
            need(len(new) <= len(old), "approved mapped glyph cannot be wider")
            new = new.ljust(len(old))
        updated = f"{prefix}{new},{props})".encode("ascii")
        need(body.count(original)==1, "approved navigation glyph slot is absent or ambiguous")
        body = body.replace(original,updated,1)
    return body


def apply_approved_nav(a,d,payload,web_rows):
    changes = {}
    for relative, rule in APPROVED_NAV.items():
        path = a.physical(payload/relative)
        sha, info, body = a.regular(path,data=True)
        mode = stat.S_IMODE(info.st_mode)
        need(sha==rule["before"] and web_rows[relative]==["file",mode,sha] and info.st_nlink==1,
             "approved icon donor bytes differ")
        updated = rewrite_nav_slots(body,rule["slots"])
        need(a.sha(updated)==rule["after"],"approved icon projection bytes differ")
        temp = path.with_name(".pair-approved-nav-client.new")
        d.write_file(a,temp,updated,mode)
        need(a.file_id(path.lstat())==a.file_id(info),"icon destination changed during assembly")
        temp.replace(path)
        need(a.regular(path)[0]==rule["after"],"written icon projection bytes differ")
        web_rows[relative] = ["file",mode,rule["after"]]
        changes[relative] = {"beforeSha256":sha,"afterSha256":rule["after"],"classes":rule["classes"]}
    return {"sourceRevision":"c058bf5ced27d2e1606c330edb168caa6a2323e7","changed":changes}


def copy_owner(p,a,d,b,payload):
    src=b.rebuilt_owner
    v=read(p,src/"verified.json",OWN["verified.json"])
    for name in ("src/host/standard-091-fresh-owner.ts",
                 "src/host/standard-091-production-native-profile.ts",
                 "integration/paired-native-web-030/composition/mac/build-standard-owner-host.py"):
        need(v["sourceFiles"][name]==a.regular(a.physical(REPO/name))[0],
             "owner did not come from the reviewed lifecycle and native startup source")
    need(v["kind"]=="pair-standard-owner-host-assembly-input" and v["compiled"] is True
         and v["nativeOwnerEntryVerifiedInert"] is True and v["userDataTouched"] is False
         and v["inventorySha256"]==OWN["inventory.json"] and v["nodeSha256"]==NODE,
         "owner receipt differs")
    clone(a,src/"payload",payload/OWNER)
    rows=d.owner_tree(a,payload/OWNER)
    need(a.sha(a.receipt_bytes(rows))==OWN["inventory.json"]
         and a.regular(a.physical(src/"inventory.json"))[0]==OWN["inventory.json"]
         and (payload/ENTRY).is_file(),"copied owner payload differs")
    return {OWNER:["directory",0o555], **{
        OWNER+"/"+key:(["file",row[1],row[3]] if row[0]=="file" else row) for key,row in rows.items()}}


def build(p,a,d,b,plan):
    for root in (b.dormant_web,b.rebuilt_owner,b.standard_preseal):
        p.approved_path(root)
    need(b.standard_preseal.name=="PAIRNEW","expected the standalone PAIRNEW preseal")
    a.physical(b.out.parent,directory=True)
    need(b.out.is_absolute() and not os.path.lexists(b.out) and d.no_app(b.out),
         "stage into a new absolute directory outside all apps")
    pointer=a.pointer_state(b.active_pointer)
    sources=(b.dormant_web,b.rebuilt_owner,b.standard_preseal)
    for path in (*sources,b.active_pointer.parent,pointer[2]):
        need(a.disjoint(b.out,path) and not a.inside_physical(b.out.parent,path),
             "output overlaps an approved input or the current entry")
    for path in sources:
        need(a.disjoint(path,pointer[2]) and not a.inside_physical(path,pointer[2])
             and not a.inside_physical(pointer[2],path),"refusing a live build input")
    a.physical(b.preseal_receipt)
    a.physical(b.node)
    need(a.regular(b.node)[0]==NODE and b.node.lstat().st_mode&0o111,"wrong Node image")
    with tempfile.TemporaryDirectory(prefix=".pair-mac-native-input-",dir=b.out.parent) as work:
        stage=Path(work)
        resources=stage/"Resources"
        resources.mkdir()
        payload=resources/"PAIRNEW"
        entries=copy_standard(p,a,b,payload,plan)
        payload.chmod(0o700)
        web_rows=copy_web(p,a,d,b,payload)
        navigation=apply_approved_nav(a,d,payload,web_rows)
        for part in (web_rows,copy_owner(p,a,d,b,payload)):
            need(not entries.keys()&part.keys(),"assembly components overlap")
            entries.update(part)
        runtime=payload/"runtime"
        runtime.mkdir()
        shutil.copy2(b.node,runtime/"node",follow_symlinks=False)
        (runtime/"node").chmod(0o555)
        need(a.regular(runtime/"node")[0]==NODE,"copied Node differs")
        h,_,body=a.regular(a.physical(HERE/LAUNCH),data=True)
        d.write_file(a,payload/LAUNCH,body,0o555)
        entries.update({"runtime":["directory",stat.S_IMODE(runtime.lstat().st_mode)],
                        "runtime/node":["file",0o555,NODE],LAUNCH:["file",0o555,h],".":["directory",0o555]})
        need({p.name for p in payload.iterdir()}=={
            "native-knowledge","dist","pairkb-standard-091-production.json","product","product.patch.yml",
            OWNER,"runtime",LAUNCH},"unexpected payload root or leaked development sidecar")
        payload.chmod(0o555)
        resources.chmod(0o555)
        inv=a.write_receipt(stage,"resources-inventory.json",
                            {"schemaVersion":1,"resourceRoot":"Resources/PAIRNEW","entries":entries})
        manifest=a.write_receipt(stage,"assembly-input.json",{
            "schemaVersion":1,"inputSourceRevision":BASE,"resourceRoot":"Resources/PAIRNEW",
            "webInputReceipts":WEB,"ownerInputReceipts":OWN,"standardPresealSha256":PRESEAL,
            "standardDescriptorSha256":plan["standard"]["descriptor"],"standardResourceFiles":19851,
            "ordinarySupervisor":LAUNCH,"ordinaryWebPatchFiles":ORDINARY,"nativeOwnerEntry":ENTRY,
            "approvedNavigationGlyphs":navigation,
            "nativeKnowledgeOverlay":"product/"+d.PATCH,"resourcesInventorySha256":inv,"nodeExecutableSha256":NODE,
            "innerEngineSignatureChecked":True,"outerLauncherPresent":False,"releaseAdmission":False})
        need(a.pointer_state(b.active_pointer)==pointer and
             all(a.regular(root/"verified.json")[0]==pin for root,pin in
                 ((b.dormant_web,WEB["verified.json"]),(b.rebuilt_owner,OWN["verified.json"]))),
             "reference receipt or current entry changed while composing")
        result={"schemaVersion":1,"kind":"pair-mac-native-unsigned-resources-assembly-input",
                "manifestSha256":manifest,"resourcesInventorySha256":inv,"webProductPaths":77013,
                "standardResourceFiles":19851,"resourcePaths":len(entries),"activePointerUnchanged":True,
                "launched":False,"signed":False,"releaseAdmission":False}
        a.marker(stage,result)
        d.publish(stage,b.out)
        return result


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    for flag in ("dormant-web","rebuilt-owner","standard-preseal","preseal-receipt","node","active-pointer","out"):
        cli.add_argument("--"+flag,type=Path,required=True)
    args=cli.parse_args()
    if sys.platform!="darwin":
        cli.exit(1,"Assemble these resources on their actual Mac.\n")
    os.umask(0o022)
    try:
        p=pinned_module("preflight-standard.py","1dbe69de639ac66b2d3de2ec6c4ad9db5f5536be872417b801869399f83c682f")
        d=pinned_module("stage-dormant-standard-carrier.py","6c0f8c4f5a154e34a4bdcdbfacf7797e51501e64bd3b1f5de7599f29d9750fb4")
        a=p.load_web_reference()
        plan,_=p.pinned_metadata()
        result=build(p,a,d,args,plan)
    except (OSError,ValueError,RuntimeError,KeyError,subprocess.SubprocessError) as error:
        cli.exit(1,"PAIR Mac unsigned Resources assembly rejected: "+str(error)+"\n")
    print(a.canonical_json(result).decode())


if __name__=="__main__":
    main()
