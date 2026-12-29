"""Consume the authorized Pair-LLM-Provider loopback SSE endpoint."""

from __future__ import annotations

import argparse
import codecs
import http.client
import json
import os
import re
import sys
from collections.abc import Generator, Iterator
from contextlib import closing
from dataclasses import dataclass
from typing import Literal

_READ_SIZE = 4096
_LOOPBACK = re.compile(r"http://127\.0\.0\.1:([1-9][0-9]{0,4})/?")
_BEARER = re.compile(r"[A-Za-z0-9._~+/-]+=*")


class ProviderError(RuntimeError):
    """A client-safe error from the local Provider call."""


FinishReason = Literal["stop", "length"]


@dataclass(frozen=True)
class TextResult:
    """Text received before the Provider's terminal reason."""

    text: str
    reason: FinishReason


def _events(response: http.client.HTTPResponse) -> Iterator[tuple[str, str]]:
    decoder = codecs.getincrementaldecoder("utf-8")()
    pending = ""
    event = "message"
    data: list[str] = []
    while chunk := response.read1(_READ_SIZE):
        *lines, pending = (pending + decoder.decode(chunk)).split("\n")
        for raw in lines:
            line = raw.removesuffix("\r")
            if not line:
                if data:
                    yield event, "\n".join(data)
                event, data = "message", []
                continue
            field, _, value = line.partition(":")
            value = value.removeprefix(" ")
            if field == "event":
                event = value
            elif field == "data":
                data.append(value)
    decoder.decode(b"", final=True)


def _stream_text(
    origin: str, token: str, *, platform: str, model: str, text: str,
    session_id: str | None = None, timeout: float = 90,
) -> Generator[str, None, FinishReason]:
    address = _LOOPBACK.fullmatch(origin)
    if not address or int(address[1]) > 65535:
        raise ProviderError("Use the Provider's http://127.0.0.1:<port> origin.")
    if not token or not _BEARER.fullmatch(token):
        raise ProviderError("A valid caller Bearer token is required.")

    request = {"platform": platform, "model": model, "text": text}
    if session_id is not None:
        request["sessionId"] = session_id
    # Connect directly to this loopback address. HTTPConnection does not
    # consult proxy settings or replay this request on a redirect.
    connection = http.client.HTTPConnection("127.0.0.1", int(address[1]), timeout=timeout)
    started_stream = False
    try:
        connection.request("POST", "/v1/text/stream",
                           json.dumps(request, ensure_ascii=False).encode("utf-8"),
                           {"Authorization": "Bearer " + token,
                            "Content-Type": "application/json", "Accept": "text/event-stream"})
        with connection.getresponse() as response:
            if response.status != 200:
                raise ProviderError(f"Provider returned HTTP {response.status}.")
            media_type = response.getheader("Content-Type", "").split(";", 1)[0].strip().lower()
            if media_type != "text/event-stream":
                raise ProviderError("Provider response is not an SSE stream.")
            started_stream = True

            for event, data in _events(response):
                if event == "error":
                    raise ProviderError("Provider reported a stream error.")
                if event not in ("text-delta", "done"):
                    continue
                value = json.loads(data)
                if not isinstance(value, dict) or value.get("type") != event:
                    raise ProviderError("Invalid Provider SSE event.")
                if event == "done":
                    reason = value.get("reason")
                    if reason not in ("stop", "length"):
                        raise ProviderError("Invalid Provider done event.")
                    return reason
                if not isinstance(value.get("text"), str):
                    raise ProviderError("Invalid Provider text delta.")
                yield value["text"]
            raise ProviderError("Provider stream ended before done.")
    except (UnicodeError, json.JSONDecodeError):
        raise ProviderError("Invalid Provider SSE data.") from None
    except (OSError, http.client.HTTPException):
        if started_stream:
            raise ProviderError("Provider stream ended before done.") from None
        raise ProviderError("Provider connection failed.") from None
    finally:
        connection.close()


def stream_text(
    origin: str, token: str, *, platform: str, model: str, text: str,
    session_id: str | None = None, timeout: float = 90,
) -> Generator[str, None, None]:
    """Yield text deltas. Exhaustion guarantees a valid stop."""

    reason = yield from _stream_text(
        origin, token, platform=platform, model=model, text=text,
        session_id=session_id, timeout=timeout,
    )
    if reason == "length":
        raise ProviderError("Provider response was truncated (length).")


def read_text_result(
    origin: str, token: str, *, platform: str, model: str, text: str,
    session_id: str | None = None, timeout: float = 90,
) -> TextResult:
    """Collect text and its terminal reason, including a length-limited reply."""

    chunks: list[str] = []
    with closing(_stream_text(
        origin, token, platform=platform, model=model, text=text,
        session_id=session_id, timeout=timeout,
    )) as stream:
        while True:
            try:
                chunks.append(next(stream))
            except StopIteration as done:
                return TextResult("".join(chunks), done.value)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--platform", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--session-id")
    parser.add_argument("text")
    args = parser.parse_args()

    try:
        output = "".join(stream_text(
            args.origin, os.environ.get("PAIR_CALLER_TOKEN", ""), platform=args.platform,
            model=args.model, text=args.text, session_id=args.session_id,
        ))
    except ProviderError as error:
        print(error, file=sys.stderr)
        return 1
    sys.stdout.buffer.write(output.encode("utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
