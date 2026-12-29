"""Dispatch only the checked-in upstream entry point selected by the trusted Node adapter.

Not a general purpose Python sandbox. No uploaded code is imported. Known, reviewed local
CLI operations run on private projections only. In addition to that host boundary, a Python
audit hook rejects unapproved file I/O, egress and child-process creation by the stock code.
"""
from __future__ import annotations
import importlib
import io
import json
import os
from pathlib import Path
import sys
import sysconfig
import tomllib


def main() -> int:
    p = json.load(sys.stdin)
    kc = Path(p["kcRoot"]).resolve(strict=True)
    vault = Path(p["stageRoot"]).resolve(strict=True)
    job = Path(p["operationRoot"]).resolve(strict=True)
    shared = Path(p["sharedStageRoot"]).resolve(strict=True) if p.get("sharedStageRoot") else None
    command = p["command"]
    scripts = tomllib.loads((kc / "pyproject.toml").read_text("utf-8"))["project"]["scripts"]
    expected = "scripts.mcp_stdio" if command == "mcp" else scripts.get(command, "").removesuffix(":main")
    if not expected or expected != p["module"]:
        raise ValueError("Unknown pinned KC entry point")
    if not sys.flags.isolated or not sys.dont_write_bytecode:
        raise RuntimeError("Original KC must run in isolated, no-bytecode mode")

    # Explicitly enrolled Python runtime and standard timezone/locale data, never the user's HOME.
    modules = []
    for path in tuple(sys.path) + tuple(sysconfig.get_path(k) for k in ("stdlib", "platstdlib", "purelib", "platlib")):
        if path and os.path.isabs(path):
            resolved = Path(path).resolve()
            if resolved.parent != resolved and resolved not in modules:
                modules.append(resolved)
    # These are real OS data paths on POSIX only. On Windows, "/etc/…" would
    # instead refer to an unrelated directory on the current drive. No extra
    # Windows filesystem roots or registry access are granted by this adapter.
    system = () if os.name != "posix" else tuple(Path(v).resolve() for v in (
        "/usr/share/zoneinfo", "/usr/share/locale", "/usr/share/icu",
        "/etc/localtime", "/etc/mime.types", "/dev/null", "/dev/urandom", "/dev/random"))
    reads = (kc, vault, job, *((shared,) if shared else ()), *modules, *system)
    writes = (job, *((vault,) if p["writeStage"] else ()), *((shared,) if shared and p["writeSharedStage"] else ()))
    denied = "Operation outside the selected local KC scope."
    def inside(path, roots):
        return any(path == root or path.is_relative_to(root) for root in roots)
    def allow(path, roots):
        if isinstance(path, int) or path is None:
            return  # already-enrolled FD or CWD
        if not isinstance(path, (str, bytes, os.PathLike)):
            raise PermissionError(denied)
        resolved = Path(os.fsdecode(path)).resolve(strict=False)
        if not inside(resolved, roots):
            raise PermissionError(denied)
    def guard(event, args):
        if event in {"socket.connect", "socket.bind", "socket.getaddrinfo", "socket.sendto", "socket.sendmsg",
                     "subprocess.Popen", "os.exec", "os.posix_spawn", "os.spawn", "os.system", "os.fork", "os.forkpty",
                     "os.link", "os.symlink"}:
            raise PermissionError("Network, child processes and links are not enabled for local KC operations.")
        if event == "open":
            file, mode, flags = args
            mutating = ((isinstance(mode, str) and any(c in mode for c in "wax+"))
                        or (isinstance(flags, int) and bool(flags & (os.O_CREAT | os.O_TRUNC | os.O_APPEND | os.O_WRONLY | os.O_RDWR))))
            allow(file, writes if mutating else reads)
        elif event in {"os.listdir","os.scandir","os.chdir"}:
            allow(args[0] if args else None, reads)
        elif event in {"os.mkdir","os.remove","os.rmdir","os.chmod","os.chown","os.utime","os.truncate",
                       "os.setxattr","os.removexattr"}:
            allow(args[0], writes)
        elif event == "os.rename":
            allow(args[0], writes)
            allow(args[1], writes)
    sys.addaudithook(guard)
    sys.path.insert(0, str(kc))
    sys.argv = [command, *p["argv"]]
    if command == "mcp":
        # Same original stdio server / initialize capability / resources/read wire. No version rewriting.
        sys.stdin = io.StringIO(json.dumps(p["wire"], ensure_ascii=False) + "\n")
    cli = importlib.import_module(expected)
    if not Path(cli.__file__).resolve().is_relative_to(kc):
        raise PermissionError("Original KC source origin mismatch")
    # The stock share/pull CLI only prints a human summary. The original
    # functions return structured receipts; expose those unchanged for private
    # native review, with the CLI's all-clean selection/skip semantics.
    exchange = p.get("structuredExchange")
    if exchange is not None:
        if command != "vault-sync-patterns" or shared is None:
            raise PermissionError("Structured exchange requires the scoped original pattern engine.")
        operation = exchange["operation"]
        dry = exchange["dryRun"]
        if operation == "pull":
            if not dry and not p["writeStage"]:
                raise PermissionError("A private writable stage is required.")
            result = cli.pull_patterns(shared, vault_root=vault, dry_run=dry,
                                       overwrite=exchange["overwrite"])
        elif operation == "share":
            if not dry and not p["writeSharedStage"]:
                raise PermissionError("A private writable shared stage is required.")
            all_clean = exchange["allClean"]
            picked = ([item["file"] for item in cli.audit_vault(vault)["clean"]]
                      if all_clean else [exchange["file"]])
            results, skipped = [], []
            for relative in picked:
                try:
                    results.append(cli.share_pattern(vault / relative, shared,
                                                     vault_root=vault, dry_run=dry))
                except cli.SecurityException as exc:
                    if not all_clean:
                        # Keep the source-owner diagnostic on the private host side.
                        # It must not be sent to a shared recipient.
                        print(json.dumps({"success": False, "error": "KC_SHARE_BLOCKED",
                                          "diagnostic": str(exc)}))
                        return 1
                    skipped.append({"source": relative, "reason": "KC_SHARE_BLOCKED", "diagnostic": str(exc)})
            result = {"success": True, "dry_run": dry, "shared": results,
                      "shared_count": len(results), "skipped": skipped,
                      "requested_count": len(picked)}
        else:
            raise PermissionError("Unknown structured exchange operation.")
        print(json.dumps(result, ensure_ascii=False))
        return 0
    result = cli.main()
    return int(result) if isinstance(result, int) else 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except PermissionError as exc:
        # Do not provide a local path/shell dump to diagnostics.
        print(f"KC_LOCAL_SCOPE: {exc}", file=sys.stderr)
        raise SystemExit(77)
