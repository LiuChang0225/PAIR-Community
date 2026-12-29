"""Fixed-file custody archive and local inspection; no network, no printing raw audit data."""
import hashlib
import json
import os
import pathlib
import stat
import sys
import zipfile

CHUNK = 1024 * 1024
MAX_MEMBER = 2**31 - 1
MAX_ARCHIVE = 2**31 - 1

def ordinary(root, rel):
    parts = rel.split("/")
    if not parts or any(not p or p in (".", "..") or "\\" in p or ":" in p for p in parts):
        raise ValueError("invalid member")
    current = root
    for i, part in enumerate(parts):
        current = current / part
        st = current.lstat()
        if stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & 0x400:
            raise ValueError("aliased member")
        if i == len(parts)-1:
            if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                raise ValueError("nonordinary member")
        elif not stat.S_ISDIR(st.st_mode):
            raise ValueError("nonordinary parent")
    if current.resolve(strict=True) != current:
        raise ValueError("nonphysical member")
    return current

def facts(stream, sink=None):
    h = hashlib.sha256()
    total = 0
    while chunk := stream.read(CHUNK):
        total += len(chunk)
        if total > MAX_MEMBER:
            raise ValueError("member too large")
        h.update(chunk)
        if sink is not None:
            sink.write(chunk)
    return {"bytes": total, "sha256": h.hexdigest()}

def pack(root, plan, out):
    root = pathlib.Path(root).resolve(strict=True)
    manifest = json.loads(pathlib.Path(plan).read_bytes())
    rows = manifest["members"]
    if not isinstance(rows, dict) or not rows or len(rows) > 100 or "custody-manifest.json" in rows:
        raise ValueError("invalid member set")
    with zipfile.ZipFile(out, "x", compression=zipfile.ZIP_STORED, allowZip64=False) as z:
        for rel, expected in rows.items():
            path = ordinary(root, rel)
            info = zipfile.ZipInfo(rel, date_time=(1980,1,1,0,0,0))
            info.compress_type = zipfile.ZIP_STORED
            info.external_attr = 0o100600 << 16
            info.file_size = expected["bytes"]
            with path.open("rb") as f, z.open(info,"w") as member:
                if facts(f,member) != expected:
                    raise ValueError("input changed")
        z.writestr("custody-manifest.json", json.dumps(manifest, sort_keys=True, separators=(",",":"))+"\n")
    if pathlib.Path(out).stat().st_size >= MAX_ARCHIVE:
        raise ValueError("custody payload too large")
    inspect(out)

def inspect(archive):
    with zipfile.ZipFile(archive,"r") as z:
        entries = z.infolist()
        names = [i.filename for i in entries]
        if len(names) != len(set(names)) or len(names) > 101:
            raise ValueError("duplicate members")
        meta_info = z.getinfo("custody-manifest.json")
        if not 0 < meta_info.file_size <= 1024 * 1024:
            raise ValueError("invalid custody manifest size")
        manifest = json.loads(z.read(meta_info))
        rows = manifest["members"]
        if set(names) != set(rows) | {"custody-manifest.json"}:
            raise ValueError("invalid member set")
        for rel, expected in rows.items():
            item = z.getinfo(rel)
            if item.compress_type != zipfile.ZIP_STORED or not 0 < item.file_size < MAX_MEMBER:
                raise ValueError("invalid custody member")
            if any(not p or p in (".","..") or "\\" in p or ":" in p for p in rel.split("/")):
                raise ValueError("invalid name")
            with z.open(rel) as f:
                if facts(f) != expected:
                    raise ValueError("changed member")
        return manifest

if __name__ == "__main__":
    try:
        if sys.argv[1] == "pack" and len(sys.argv)==5:
            pack(*sys.argv[2:])
        elif sys.argv[1] == "inspect" and len(sys.argv)==3:
            inspect(sys.argv[2])
        else:
            raise ValueError("invalid arguments")
        print("Encrypted custody archive member digests verified.")
    except Exception:
        print("Custody archive validation failed.", file=sys.stderr)
        sys.exit(1)
