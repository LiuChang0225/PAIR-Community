#!/usr/bin/env python3
"""Restore the 25 local connector marks to the reviewed native Mac Web carrier."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import tempfile

HERE = Path(__file__).resolve().parent
_compose = runpy.run_path(str(HERE / "compose.py"))
LOCK, identity, inventory, sha = (_compose[k] for k in ("LOCK", "identity", "inventory", "sha"))

BRAND = "packages/0804-dsh-pair-brand"
HOST = f"{BRAND}/lib/index.js"
MARKS = f"{BRAND}/assets/connectors"
SOURCES = HERE.parents[3] / "integration/paired-native-web-030/source-dev/plugins/brand/assets/connectors"
MANIFEST_SHA = "ae9bf93ce665a4ef463b5dcf8c0524db38cc7755283395592de01d79da050ad1"
OFFICE_BRAND_SHA = "4a71720b535d9bf34977bc1cfca4505ab9a7ce5a5dab7e13585c053bd3c21fe1"
OFFICE_TREE_SHA = "c2b5ff501193c20c5d49092ecc046573e88a9ccdf2f16280ece96c9a7e566162"
MIME = {".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/vnd.microsoft.icon"}


def reviewed_assets() -> dict[str, str]:
    manifest = SOURCES / "sources.json"
    if manifest.is_symlink() or sha(manifest) != MANIFEST_SHA:
        raise ValueError("connector provenance changed")
    rows = json.loads(manifest.read_text(encoding="utf-8"))["assets"]
    assets = {}
    for item in rows:
        name, digest = item["file"], item["sha256"]
        if not re.fullmatch(r"[a-z0-9-]+\.(svg|png|ico)", name) or name in assets:
            raise ValueError(f"unexpected connector mark: {name}")
        source = SOURCES / name
        if source.is_symlink() or not source.is_file() or sha(source) != digest:
            raise ValueError(f"connector mark does not match the review: {name}")
        assets[name] = digest
    if len(assets) != 25:
        raise ValueError("expected exactly 25 reviewed connector marks")
    return dict(sorted(assets.items()))


def patch_brand(data: bytes, assets: dict[str, str]) -> bytes:
    anchor = b"const FILES = {\n"
    if data.count(anchor) != 1:
        raise ValueError("brand's fixed asset roster not found")
    # This adds exact filenames only. The original HTTP handler, authentication,
    # caching, and every other PAIR asset entry remain byte-for-byte unchanged.
    roster = "".join(f'\t"connectors/{name}": "{MIME[Path(name).suffix]}",\n' for name in assets)
    return data.replace(anchor, anchor + roster.encode("ascii"), 1)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", required=True, type=Path, help="reviewed 18:05 Mac Office carrier")
    parser.add_argument("--output", required=True, type=Path, help="new carrier directory")
    args = parser.parse_args()
    baseline, output = args.baseline.absolute(), args.output.absolute()
    if not output.parent.is_dir() or output.parent != output.parent.resolve():
        raise ValueError("output requires an existing physical parent")
    if os.path.lexists(output) or output.is_relative_to(baseline) or baseline.is_relative_to(output):
        raise ValueError("output must be new and outside the baseline")
    before = inventory(baseline)
    office = json.loads(LOCK.read_text(encoding="utf-8"))["final"]
    if office["treeSha256"] != OFFICE_TREE_SHA or identity(before) != office:
        raise ValueError("wrong baseline: use the reviewed, already assembled Mac Office carrier")
    if before[HOST][2] != OFFICE_BRAND_SHA or any(
        key == MARKS or key.startswith(MARKS + "/") for key in before
    ):
        raise ValueError("unexpected existing PAIR brand asset layout")
    assets = reviewed_assets()
    with tempfile.TemporaryDirectory(prefix=".pair-connector-icons-", dir=output.parent) as temporary:
        stage = Path(temporary) / "product"
        shutil.copytree(baseline, stage, symlinks=True)
        host = stage / HOST
        host.write_bytes(patch_brand(host.read_bytes(), assets))
        mark_dir = stage / MARKS
        mark_dir.mkdir(mode=0o700)
        mark_dir.chmod(0o700)
        for name in assets:
            file = mark_dir / name
            shutil.copyfile(SOURCES / name, file)
            file.chmod(0o644)
        after = inventory(stage)
        expected = {**before, HOST: ["file", before[HOST][1], sha(host)], MARKS: ["dir", 0o700]}
        expected.update({f"{MARKS}/{name}": ["file", 0o644, digest] for name, digest in assets.items()})
        if after != expected:
            raise ValueError("composition changed content outside the connector asset delta")
        if os.path.lexists(output):
            raise FileExistsError(output)
        stage.rename(output)
    print(json.dumps({"result": "verified-ordinary-mac-connector-marks", **identity(after),
                      "brandBefore": OFFICE_BRAND_SHA, "brandAfter": after[HOST][2],
                      "filesAdded": len(assets), "directoriesAdded": 1,
                      "bytesAdded": sum((output / MARKS / name).stat().st_size for name in assets),
                      "modelCalls": 0, "launched": False, "signed": False}, sort_keys=True))


if __name__ == "__main__":
    main()
