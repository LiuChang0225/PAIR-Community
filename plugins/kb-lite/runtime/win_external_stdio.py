"""Private native launcher; public command contract is bundled python.exe, this file, one descriptor."""
import sys

# The pinned embeddable Python ignores PYTHONDONTWRITEBYTECODE.  The
# external client contract is exactly two arguments, so unlike our internal
# helper it cannot supply -B.  Do not write compiled import caches next to
# the fixed, inventory-checked source, including its NTFS helper.
sys.dont_write_bytecode = True
import os
import io
import json
import re
import secrets
import time
import threading
from pathlib import Path
import importlib.util
import ctypes as C


def api_module():
    # The signed embeddable W0 runtime's exact ._pth contains no "import site",
    # user script path or environment. Only load this fixed packaged sibling.
    if os.name != "nt" or not sys.flags.isolated or not sys.flags.ignore_environment or not sys.flags.no_site:
        raise ValueError()
    spec = importlib.util.spec_from_file_location("pair_kb_private_pipe", Path(__file__).with_name("win_external_pipe.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


NOW = lambda: int(time.time() * 1000)
REQ, RES = 3*1024*1024, 12*1024*1024


def gate(x):
    if not x:
        raise ValueError()


def control(state, **fields):
    # No secret, request, route, user data, or raw error on the control channel.
    print(json.dumps(dict(stage=state, **fields), ensure_ascii=True), file=sys.stderr, flush=True)


def copy_frames(source, write, limit, *, requests):
    while True:
        line = source.readline(limit + 2)
        if not line:
            return
        gate(line.endswith(b"\n") and len(line) <= limit + 1)
        obj = json.loads(line.decode("utf-8", errors="strict"))
        gate(isinstance(obj, dict) and obj.get("jsonrpc") == "2.0")
        if requests:
            gate(isinstance(obj.get("method"), str))
        else:
            gate(("result" in obj or "error" in obj) and "id" in obj)
        write(line)  # never translate tools/fields, execute commands, or log payload


class PipeInput(io.RawIOBase):
    def __init__(self, api, handle):
        self.api, self.handle = api, handle

    def readable(self):
        return True

    def readinto(self, buf):
        if not buf:
            return 0
        tmp = (C.c_char * len(buf)).from_buffer(buf)
        return self.api.transfer(self.handle, tmp, len(buf), writing=False)


def pump_input(api, h, ready, *, server):
    def put(line):
        if not ready.is_set():
            raise RuntimeError()
        api.put_pipe(h, line)

    def main():
        try:
            copy_frames(sys.stdin.buffer, put, RES if server else REQ, requests=not server)
        except Exception:
            os._exit(2)
        # The initiating host/external client closed its private inherited
        # input. Closing the OS process closes even a pending ConnectNamedPipe,
        # and kernel delete-on-close releases only our brand-new descriptor.
        os._exit(0)
    threading.Thread(target=main, daemon=True).start()


def output(api, h, *, server):
    def write(line):
        sys.stdout.buffer.write(line)
        sys.stdout.buffer.flush()
    with io.BufferedReader(PipeInput(api, h), 65536) as src:
        copy_frames(src, write, REQ if server else RES, requests=server)


def unpack(value):
    gate(isinstance(value, dict) and set(value) == {"version","expiresAt","token","pid"}
         and value["version"] == 1 and type(value["expiresAt"]) is int
         and NOW() < value["expiresAt"] <= NOW()+60000 and type(value["pid"]) is int
         and 0 < value["pid"] <= 0xffffffff and isinstance(value["token"], str)
         and re.fullmatch("[0-9a-f]{64}", value["token"]))
    return value


def serve(api):
    raw = sys.stdin.buffer.readline(4097)
    gate(len(raw) <= 4096 and raw.endswith(b"\n"))
    request = json.loads(raw)
    gate(set(request) == {"root","expiresAt"} and isinstance(request["root"], str))
    expiry = request["expiresAt"]
    gate(type(expiry) is int and NOW() < expiry <= NOW()+60000)
    path = str(Path(request["root"]) / ("pair-kb-invite-"+secrets.token_hex(16)+".json"))
    key = secrets.token_hex(32)
    # The descriptor never holds a grant, KB path, model credential or content.
    encoded = json.dumps(dict(version=1, expiresAt=expiry, token=key, pid=os.getpid()),
                         separators=(",", ":")).encode("ascii")
    with api.server(path) as pipe:
        ready = threading.Event()
        with api.invite_file(path,new=True) as (f, _):
            api.put(f, encoded)
            pump_input(api, pipe, ready, server=True)
            # A bounded invitation still expires if the Node owner is paused.
            timer = threading.Timer(max(.001, (expiry-NOW())/1000), lambda: os._exit(0))
            timer.daemon = True
            timer.start()
            control("offered", descriptorPath=path)
            api.accept(pipe)
            claim = bytearray()
            while len(claim) < 65:
                claim.extend(api.take_pipe(pipe, 65-len(claim)))
            gate(NOW() < expiry and secrets.compare_digest(claim, key.encode("ascii")+b"\n"))
            # Close the actual delete-on-close file BEFORE making tools reachable.
            del key, encoded, claim
        timer.cancel()
        ready.set()
        control("claimed")
        output(api, pipe, server=True)


def consume(api, path):
    with api.invite_file(path,new=False) as (f, size):
        raw = api.get(f, size)
        gate(len(raw) == size)
        value = unpack(json.loads(raw.decode("ascii")))
    with api.client(path, value["pid"]) as pipe:
        gate(NOW() < value["expiresAt"])
        api.put_pipe(pipe, value["token"].encode("ascii")+b"\n")
        del raw, value
        ready = threading.Event()
        ready.set()
        pump_input(api, pipe, ready, server=False)
        output(api, pipe, server=False)


def main():
    try:
        gate(len(sys.argv) == 2)
        api = api_module().Api()
        if sys.argv[1] == "--host-offer":
            serve(api)
        else:
            consume(api, sys.argv[1])
        return 0
    except Exception:
        # Never echo an OS error containing the invocation or receipt.
        print("PAIR KB Lite: local invitation unavailable; request a new invitation in PAIR.",
              file=sys.stderr, flush=True)
        return 2


if __name__ == "__main__":
    sys.exit(main())
