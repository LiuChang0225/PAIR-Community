#!/usr/bin/env python3
"""Compose exactly the three verified browser payload files into a fresh Mac product."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
HELPER = HERE / "compose.py"
BASE = {"pathCount": 77059, "treeSha256": "af485897034bce50152c823ee76440e2013bb34791a993b53df3d88a5f67c134"}
CATALOG = "packages/pair-rd-skill-center/lib/client.js"
MINUTES = "packages/pair-meeting-notes/lib/client.js"
LOCK = {
    CATALOG: [
        "806d49c6db10c180d8906aaea0445ef41ec296a16fe125d794bdd6e278ad655c",
        "27ec227f03150915f5ef8e1ed951a0c62318f1584672bf04e4b06a87eeb15f00",
    ],
    MINUTES: [
        "b56bb88c90f40113ca1269a44209d6a4bae85d5d204e4ed4f69c10ea68e7b161",
        "3369fc9a79b4737c5e8c05ea20eb7b3827422019adb249be3a92f97e897adf78",
    ],
    MINUTES + ".map": [
        "7d766099c857de88863d93b15c9e9972a4f72a3adae0e10ccdfec5bf9e524335",
        "34e389bb72fb5b250609c61de435e92a1538c3a9c310c08f2561ffd69983a5f6",
    ],
}


def digest(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("baseline", "catalog-client", "meeting-client", "meeting-map", "output"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    baseline, output = (path.absolute() for path in (args.baseline, args.output))
    if (not output.parent.is_dir() or output.parent.resolve() != output.parent or os.path.lexists(output)
        or output.is_relative_to(baseline) or baseline.is_relative_to(output)):
        raise ValueError("use a new physical output directory outside the baseline")
    if digest(HELPER) != "1a35723257873b9fe04e6462087037930dd89ea8bbb3f1cf716ff7aecbcc4967":
        raise ValueError("wrong verified inventory helper")
    api = runpy.run_path(str(HELPER))
    identity, inventory = api["identity"], api["inventory"]
    before = inventory(baseline)
    if identity(before) != BASE:
        raise ValueError("wrong complete baseline: expected the icon-corrected 28e9c1b Mac carrier")
    inputs = {CATALOG: args.catalog_client, MINUTES: args.meeting_client, MINUTES + ".map": args.meeting_map}
    for path, source in inputs.items():
        old, replacement = LOCK[path]
        if before[path][0] != "file" or before[path][2] != old:
            raise ValueError(f"baseline file identity drift at {path}")
        if source.is_symlink() or not source.is_file() or digest(source) != replacement:
            raise ValueError(f"unverified replacement at {path}")
    with tempfile.TemporaryDirectory(prefix=".pair-three-panels-", dir=output.parent) as tmp:
        stage = Path(tmp)
        product = stage / "product"
        # Same-volume APFS clone keeps the frozen original byte-for-byte intact.
        subprocess.run(["/bin/cp", "-cRp", str(baseline), str(product)], check=True)
        for path, source in inputs.items():
            target = product / path
            temp_file = target.with_suffix(target.suffix + ".compose")
            with temp_file.open("xb") as f:
                with source.open("rb") as src:
                    shutil.copyfileobj(src, f)
            temp_file.chmod(before[path][1])
            temp_file.replace(target)

        after = inventory(product)
        expected = {**before, **{path: ["file", before[path][1], pair[1]] for path, pair in LOCK.items()}}
        if after != expected:
            raise ValueError("output is not exactly the three review-approved browser file replacements")
        written = identity(after)
        if written["treeSha256"] != "4b28b335debcbba926a9dfcd0636f90e20f772f23a782067d2003e432bc6e1c0":
            raise ValueError("assembled carrier does not match the accepted three-panel inventory")
        (stage / "inventory.json").write_text(json.dumps(after, ensure_ascii=False, sort_keys=True, separators=(",", ":")))
        manifest = {"result": "exact-three-browser-file-compose", "base": BASE, "candidate": written,
                    "replaced": LOCK, "fullInventoryFile": "inventory.json",
                    "fullInventorySha256": digest(stage / "inventory.json"), "noProfile": True,
                    "networkCalls": 0, "signed": False, "switched": False}
        if manifest["fullInventorySha256"] != written["treeSha256"]:
            raise ValueError("inventory digest is not canonical")
        (stage / "compose-receipt.json").write_text(json.dumps(manifest, sort_keys=True, indent=2) + "\n")
        if os.path.lexists(output):
            raise FileExistsError(output)
        stage.rename(output)
    print(json.dumps(manifest))


if __name__ == "__main__":
    main()
