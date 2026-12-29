#!/usr/bin/env python3
"""Assemble reviewed ordinary PAIR Win64 Web inputs without launching them."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import tempfile
from types import ModuleType
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

WEB = (176008046, "63f4cb1460e1f5cedd1101800c4c95833fcff930709d7706c4dee3928adb2604")
NODE = (37762649, "e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f")
EXE = (3287552, "ef89bd74c2709f59d9fc5c812e126cfcc4f1115dddca0346e446486196986ece")
NODE_EXE = (93944648, "86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6")
GO_LICENSE = "911f8f5782931320f5b8d1160a76365b83aea6447ee6c04fa6d5591467db9dad"
MAC_PROJECTION = "10a060d793c721702934274430a8864c51ff08cd7b17706293df6460707280b3"
NAV = {
    "node_modules/@deepseek-ai/dsh-pair-skill-center/lib/client.js":
        "product/packages/pair-rd-skill-center/lib/client.js",
    "node_modules/@deepseek-ai/dsh-pair-meeting-notes/lib/client.js":
        "product/packages/pair-meeting-notes/lib/client.js",
}


def sha(body):
    return hashlib.sha256(body).hexdigest()


def file_sha(stream):
    digest = hashlib.sha256()
    while chunk := stream.read(1024 * 1024):
        digest.update(chunk)
    return digest.hexdigest()


def need(ok, label):
    if not ok:
        raise ValueError(label)


def opened_pinned(path, pin):
    need(path.is_absolute() and path.resolve(strict=True) == path and path.is_file(),
         "expected a physical absolute input")
    stream = path.open("rb")
    try:
        need(os.fstat(stream.fileno()).st_size == pin[0] and
             file_sha(stream) == pin[1],
             "reviewed input differs: " + path.name)
        stream.seek(0)
        return stream
    except BaseException:
        stream.close()
        raise


def original_navigation():
    path = Path(__file__).resolve().parents[2] / "composition/mac/assemble-native-mac-input.py"
    body = path.read_bytes()
    need(sha(body) == MAC_PROJECTION, "reviewed navigation projection changed")
    module = ModuleType("_pair_reviewed_nav")
    module.__file__ = str(path)
    exec(compile(body, str(path), "exec"), module.__dict__)
    return module


def output_member(zf, name, executable=False):
    member = ZipInfo(name)
    member.create_system = 3
    member.external_attr = (0o100755 if executable else 0o100644) << 16
    member.compress_type = ZIP_DEFLATED
    return zf.open(member, "w")


def write_file(zf, name, body, executable=False):
    with output_member(zf, name, executable) as out:
        out.write(body)


def stage(args):
    path = args.out
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent
         and not os.path.lexists(path), "output must be a new physical path")
    projection = original_navigation()
    license_body = args.go_license.read_bytes()
    need(sha(license_body) == GO_LICENSE, "not the reviewed Go 1.26.0 license")
    root = "node-v24.22.3-win-x64/"
    with opened_pinned(args.web, WEB) as web, opened_pinned(args.node, NODE) as node, \
         opened_pinned(args.launcher, EXE) as launcher, ZipFile(web) as wz, ZipFile(node) as nz, \
         tempfile.TemporaryDirectory(prefix=".pair-ordinary-web-", dir=path.parent) as tmp:
        members = wz.infolist()
        need(len(members) == 32062 and all(not f.is_dir() for f in members)
             and not any(n.filename.startswith(("pair-kb/", "native-knowledge/", "runtime/")) for n in members)
             and {f.filename for f in members if f.filename.startswith("pair-overlays/")} ==
             {"pair-overlays/10-engineering.patch.yml", "pair-overlays/20-meeting.patch.yml"},
             "unexpected Web-only member scope")
        projected = {}
        for name, alias in NAV.items():
            rule = projection.APPROVED_NAV[alias]
            original = wz.read(name)
            need(sha(original) == rule["before"], "navigation donor bytes differ")
            candidate = projection.rewrite_nav_slots(original, rule["slots"])
            need(sha(candidate) == rule["after"], "navigation projection differs")
            projected[name] = candidate
        temp = Path(tmp) / "portable.zip"
        with ZipFile(temp, "x") as out:
            for f in sorted(members, key=lambda info: info.filename):
                n = f.filename
                posix = PurePosixPath(n)
                need(posix.as_posix() == n and not posix.is_absolute() and ".." not in posix.parts
                     and "\\" not in n and not f.flag_bits & 1
                     and stat.S_IFMT(f.external_attr >> 16) in (0, stat.S_IFREG),
                     "unexpected member kind")
                if n in projected:
                    write_file(out, "product/" + n, projected[n])
                else:
                    with wz.open(f) as src, output_member(out, "product/" + n) as dst:
                        shutil.copyfileobj(src, dst)
            binary = nz.getinfo(root + "node.exe")
            h = hashlib.sha256()
            need(binary.file_size == NODE_EXE[0], "official Node.exe size differs")
            with nz.open(binary) as src, output_member(out, "runtime/node.exe", True) as dst:
                while chunk := src.read(1024 * 1024):
                    h.update(chunk)
                    dst.write(chunk)
            need(h.hexdigest() == NODE_EXE[1], "official Node.exe hash differs")
            write_file(out, "runtime/LICENSE", nz.read(root + "LICENSE"))
            write_file(out, "licenses/Go-LICENSE", license_body)
            write_file(out, "PAIR-Web.exe", launcher.read(), True)
        result = {"kind": "pair-native030-win64-ordinary-web-unsigned",
                  "webInputSha256": WEB[1], "nodeArchiveSha256": NODE[1],
                  "nodeExecutableSha256": NODE_EXE[1], "launcherSha256": EXE[1],
                  "productPaths": len(members), "archivePaths": len(members) + 4,
                  "projectedNavFiles": {name: sha(body) for name, body in projected.items()},
                  "signed": False, "win11RuntimeTested": False, "standardIncluded": False}
        with temp.open("rb") as file:
            result.update(zipBytes=os.fstat(file.fileno()).st_size,
                          zipSha256=file_sha(file))
        os.link(temp, path)  # Rename without overwriting is not portable across build hosts.
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("web", "node", "launcher", "go-license", "out"):
        parser.add_argument("--" + option, type=Path, required=True)
    try:
        print(json.dumps(stage(parser.parse_args()), sort_keys=True))
    except (OSError, ValueError, KeyError) as err:
        parser.exit(1, "ordinary PAIR Web assembly rejected: " + str(err) + "\n")
