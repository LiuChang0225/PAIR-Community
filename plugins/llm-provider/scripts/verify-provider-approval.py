#!/usr/bin/env python3
"""Verify a reviewed Provider candidate against existing, local packaging inputs."""

import argparse
import base64
import hashlib
import io
import json
import re
import stat
import tarfile
from pathlib import Path, PurePosixPath


def check(condition, message):
    if not condition:
        raise ValueError(message)


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        check(key not in result, f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def parse(data):
    return json.loads(data, object_pairs_hook=unique_keys)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_file(root, relative):
    parts = PurePosixPath(relative).parts
    check(bool(parts) and parts[0] != "/" and ".." not in parts, "Unsafe input path")
    path = root.joinpath(*parts)
    check(path.resolve(strict=True) == path, f"Indirect input path: {relative}")
    check(stat.S_ISREG(path.lstat().st_mode), f"Expected a file: {relative}")
    return path.read_bytes()


def check_archive(data, expected_files):
    seen = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        for member in archive:
            check(member.isfile() and member.name.startswith("package/"), "Unexpected archive member")
            path = member.name.removeprefix("package/")
            check(path in expected_files and path not in seen, f"Unexpected archive path: {path}")
            expected = expected_files[path]
            check(member.size == expected["bytes"], f"Archive size mismatch: {path}")
            with archive.extractfile(member) as file:
                content = file.read()
            check(digest(content) == expected["sha256"], f"Archive content mismatch: {path}")
            seen[path] = content
    check(seen.keys() == expected_files.keys(), "Archive file list mismatch")
    return seen


def verify(manifest, artifacts, stage):
    check(manifest["schema"] == "pair.provider.approval-input.v1", "Unsupported approval-input schema")
    check(manifest["kind"] == "candidate", "Expected a candidate approval input")
    package = manifest["package"]
    artifacts = artifacts.resolve(strict=True)
    stage = stage.resolve(strict=True)
    files = {}
    for name, expected in manifest["artifacts"].items():
        check(re.fullmatch(r"[a-f0-9]{64}", expected), f"Invalid expected checksum: {name}")
        files[name] = read_file(artifacts, name)
        check(digest(files[name]) == expected, f"Artifact checksum mismatch: {name}")

    archive = files[package["archive"]]
    archived = check_archive(archive, parse(files["archive-files.json"])["files"])
    check(digest(archived["package.json"]) == package["manifestSha256"], "Package manifest mismatch")
    npm_manifest = parse(archived["package.json"])
    check(npm_manifest["name"] == package["name"] and npm_manifest["version"] == package["version"] and
          npm_manifest["private"] is True, "Package identity mismatch")
    check(npm_manifest["exports"].keys() == package["exports"].keys(), "Export list mismatch")

    source_lock = parse(files["source-package-lock.json"])
    check(source_lock["name"] == package["name"] and source_lock["version"] == package["version"] and
          source_lock["packages"][""]["version"] == package["version"], "Source lock identity mismatch")
    install_lock = parse(files["install-package-lock.json"])
    prefix = "node_modules/" + package["name"] + "/"
    installed = install_lock["packages"][prefix.rstrip("/")]
    expected_sri = "sha512-" + base64.b64encode(hashlib.sha512(archive).digest()).decode("ascii")
    check(installed["version"] == package["version"] and installed["resolved"] == "file:provider.tgz" and
          installed["integrity"] == expected_sri, "Install lock does not bind the expected archive")

    receipt = {
        "kind": manifest["kind"], "name": package["name"], "version": package["version"],
        "sourceCommit": package["sourceCommit"], "archiveSha256": digest(archive),
        "lockSha256": digest(files["install-package-lock.json"]),
    }
    check(parse(files["candidate-receipt.json"]) == receipt, "Candidate receipt mismatch")
    inventory = parse(files["installation-inventory.json"])
    rows = {entry["path"]: entry for entry in inventory["entries"]}
    check(inventory["schema"] == 1 and len(rows) == len(inventory["entries"]) == manifest["installation"]["entries"],
          "Installation inventory mismatch")

    def check_stage(path, expected):
        entry = rows.get(path, {})
        check(entry.get("kind") == "file" and entry.get("sha256") == expected, f"Inventory entry mismatch: {path}")
        data = read_file(stage, path)
        check(len(data) == entry["size"] and digest(data) == expected, f"Installed file mismatch: {path}")
        return data

    check_stage("package-lock.json", receipt["lockSha256"])
    check_stage("receipt.json", digest(files["candidate-receipt.json"]))
    check_stage(prefix + "package.json", package["manifestSha256"])
    for key, entry in package["exports"].items():
        value = npm_manifest["exports"][key]
        path = value if isinstance(value, str) else value["node"]
        check(path == entry["path"] and path.startswith("./"), f"Export path mismatch: {key}")
        relative = path.removeprefix("./")
        check(digest(archived[relative]) == entry["sha256"], f"Archived export mismatch: {key}")
        check_stage(prefix + relative, entry["sha256"])

    pi = manifest["installation"]["piAi"]
    pi_prefix = "node_modules/@earendil-works/pi-ai/"
    pi_manifest = parse(check_stage(pi_prefix + "package.json", pi["manifestSha256"]))
    check(install_lock["packages"][pi_prefix.rstrip("/")]["version"] == pi["version"] and
          pi_manifest["version"] == pi["version"] and pi_manifest["exports"]["."]["import"] == pi["entry"],
          "Pi-AI lock or export mismatch")
    check_stage(pi_prefix + pi["entry"].removeprefix("./"), pi["entrySha256"])
    print(json.dumps({"result": "candidate-inputs-match", "receiptKind": manifest["kind"], "package": package["name"],
                      "version": package["version"], "sourceCommit": package["sourceCommit"],
                      "archiveSha256": receipt["archiveSha256"],
                      "lockSha256": receipt["lockSha256"], "exportsChecked": len(package["exports"]),
                      "inventoryEntries": len(rows)}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("artifacts", type=Path)
    parser.add_argument("stage", type=Path)
    args = parser.parse_args()
    try:
        verify(parse(args.manifest.read_bytes()), args.artifacts, args.stage)
    except (OSError, ValueError, KeyError, TypeError, tarfile.TarError) as error:
        parser.exit(1, f"Provider approval input check failed: {error}\n")
