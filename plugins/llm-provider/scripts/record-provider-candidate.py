#!/usr/bin/env python3
"""Record audited bytes for an offline Provider candidate."""

import hashlib
import json
import platform
import re
import stat
import sys
import tarfile
from pathlib import Path, PurePosixPath

NAME = "@pair/llm-provider"
VERSION = "0.1.1"
PACKAGE_FILES = {
    "src", "README.md", "examples/node-host/host.mjs", "examples/node-host/README.md",
    "examples/python/provider_sse.py", "examples/python/README.md",
}
CREDENTIAL = re.compile(
    rb"-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|"
    rb"(?<![A-Za-z0-9])(?:sk-[A-Za-z0-9]{24,}|gh[pousr]_[A-Za-z0-9]{30,}|"
    rb"github_pat_[A-Za-z0-9_]{25,}|eyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,})"
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def emit(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def archive_files(archive, source, pkg):
    require(set(pkg["files"]) == PACKAGE_FILES, "Unexpected package file allowlist")
    expected = PACKAGE_FILES - {"src"} | {"package.json"}
    expected |= {path.relative_to(source).as_posix() for path in (source / "src").rglob("*.mjs")}
    rows = {}
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            path = member.name.removeprefix("package/")
            require(member.isfile() and member.name.startswith("package/") and
                    path in expected and path not in rows, "Unexpected archive member: " + member.name)
            require(not any(part.startswith(".") for part in PurePosixPath(path).parts),
                    "Hidden file in package: " + path)
            with tar.extractfile(member) as file:
                contents = file.read()
            require(contents == (source / path).read_bytes(), "Archive differs from exact source: " + path)
            require(not CREDENTIAL.search(contents), "Credential pattern in package: " + path)
            rows[path] = {"bytes": len(contents), "sha256": sha256(contents)}
    require(set(rows) == expected, "Packaged file list is incomplete")
    return dict(sorted(rows.items()))


def installation_inventory(root):
    rows = []

    def walk(directory, prefix):
        for child in sorted(directory.iterdir(), key=lambda path: path.name):
            if not prefix and child.name == "installation-inventory.json":
                continue
            path = prefix + child.name
            info = child.lstat()
            if stat.S_ISDIR(info.st_mode):
                rows.append({"path": path, "kind": "directory"})
                walk(child, path + "/")
            else:
                require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, "Unsafe installed file: " + path)
                data = child.read_bytes()
                require(len(data) == info.st_size, "Installed file changed: " + path)
                rows.append({"path": path, "kind": "file", "size": info.st_size,
                             "executable": info.st_mode & 0o111, "sha256": sha256(data)})

    walk(root, "")
    return {"schema": 1, "entries": rows}


def record(source, output, archive, commit, tree, source_sha, node, npm, recipe_sha):
    stage = output / "stage"
    source_manifest = (source / "package.json").read_bytes()
    pkg = json.loads(source_manifest)
    require((pkg["name"], pkg["version"], pkg["private"]) == (NAME, VERSION, True), "Unexpected package identity")
    require(archive.name == "pair-llm-provider-0.1.1.tgz", "Unexpected archive filename")
    files = archive_files(archive, source, pkg)
    emit(output / "archive-files.json", {"schema": 1, "files": files})
    lock = (stage / "package-lock.json").read_bytes()
    (output / "install-package-lock.json").write_bytes(lock)
    (output / "source-package-lock.json").write_bytes((source / "package-lock.json").read_bytes())
    receipt = {"kind": "candidate", "name": NAME, "version": VERSION, "sourceCommit": commit,
               "archiveSha256": sha256(archive.read_bytes()), "lockSha256": sha256(lock)}
    emit(output / "candidate-receipt.json", receipt)
    (stage / "receipt.json").write_bytes((output / "candidate-receipt.json").read_bytes())

    inventory = installation_inventory(stage)
    emit(output / "installation-inventory.json", inventory)
    (stage / "installation-inventory.json").write_bytes((output / "installation-inventory.json").read_bytes())
    exports = {}
    for key, value in pkg["exports"].items():
        path = value if isinstance(value, str) else value["node"]
        exports[key] = {"path": path, "sha256": files[path.removeprefix("./")]["sha256"]}
    pi_root = stage / "node_modules/@earendil-works/pi-ai"
    pi_bytes = (pi_root / "package.json").read_bytes()
    pi = json.loads(pi_bytes)
    entry = pi["exports"]["."]["import"]
    pi_facts = {"version": pi["version"], "entry": entry, "manifestSha256": sha256(pi_bytes),
                "entrySha256": sha256((pi_root / entry).read_bytes())}
    package = {"name": NAME, "version": VERSION, "sourceCommit": commit, "archive": archive.name,
               "manifestSha256": sha256(source_manifest), "exports": exports}
    emit(output / "fingerprints.json", {"package": package, "piAi": pi_facts})
    artifacts = ["archive-files.json", "candidate-receipt.json", "fingerprints.json", "install-package-lock.json",
                 "installation-inventory.json", archive.name, "source-package-lock.json"]
    manifest = {
        "schema": "pair.provider.approval-input.v1", "kind": "candidate", "package": package,
        "source": {"tree": tree, "archiveSha256": source_sha},
        "toolchain": {"node": node, "npm": npm, "system": platform.system(), "machine": platform.machine(),
                      "recipeSha256": recipe_sha},
        "artifacts": {name: sha256((output / name).read_bytes()) for name in artifacts},
        "installation": {"entries": len(inventory["entries"]), "piAi": pi_facts},
    }
    name = "provider-0.1.1-inputs.json"
    emit(output / name, manifest)
    (output / (name + ".sha256")).write_text(sha256((output / name).read_bytes()) + "  " + name + "\n",
                                           encoding="utf-8")
    print(json.dumps({"packagedFiles": len(files), "archiveSha256": receipt["archiveSha256"],
                      "sourceArchiveSha256": source_sha, "manifestSha256": sha256((output / name).read_bytes())}))


if __name__ == "__main__":
    record(*map(Path, sys.argv[1:4]), *sys.argv[4:])
