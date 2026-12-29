import http.client
import os
import selectors
import shutil
import socket
import subprocess
import sys
import threading
import unittest
from contextlib import closing, contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

import provider_sse

HERE = Path(__file__).resolve().parent
TOKEN = "synthetic-python-bearer"
PARAMS = {"platform": "opencode-go", "model": "deepseek-v4.1-flash", "session_id": "python-fixture"}
ANSWER = "你好，工程师 🧪\n完成。"


@contextmanager
def provider(*, wait_for_disconnect=False):
    with subprocess.Popen(
        [shutil.which("node") or "node", str(HERE / "fixture.mjs")],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8",
        env={"PATH": os.defpath, "PAIR_EXAMPLE_FIXTURE_TOKEN": TOKEN},
    ) as process:
        try:
            with selectors.DefaultSelector() as selector:
                selector.register(process.stdout, selectors.EVENT_READ)
                if not selector.select(timeout=10):
                    raise AssertionError("The Provider fixture did not report its listener.")
                origin = process.stdout.readline().strip()
                if not origin.startswith("http://127.0.0.1:"):
                    raise AssertionError("The Provider fixture failed to start.")
                yield origin
                if wait_for_disconnect:
                    ready = selector.select(timeout=5)
                    if not ready or process.stdout.readline().strip() != "client closed fixture stream":
                        raise AssertionError("Closing the Python iterator did not cancel the Provider stream.")
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()


def cli(origin, *, token=TOKEN, text="合成问题", model=PARAMS["model"]):
    return subprocess.run([
        sys.executable, "-B", str(HERE / "provider_sse.py"), "--origin", origin,
        "--platform", PARAMS["platform"], "--model", model,
        "--session-id", PARAMS["session_id"], text,
    ], env={"PAIR_CALLER_TOKEN": token, "PYTHONIOENCODING": "ascii"},
        capture_output=True, text=True, encoding="utf-8", timeout=10)


class ProviderSseTests(unittest.TestCase):
    def test_multibyte_utf8_across_real_one_byte_reads_and_valid_done(self):
        actual_reads = []
        read1 = http.client.HTTPResponse.read1

        def traced_read(response, size):
            data = read1(response, size)
            actual_reads.append(data)
            return data

        with provider() as origin, patch.object(provider_sse, "_READ_SIZE", 1), \
                patch.object(http.client.HTTPResponse, "read1", traced_read):
            deltas = list(provider_sse.stream_text(origin, TOKEN, text="合成问题", **PARAMS))

        self.assertEqual(deltas, ["你好，", "工程师 🧪\n", "完成。"])
        self.assertTrue(all(len(chunk) == 1 for chunk in actual_reads))
        self.assertIn("🧪".encode("utf-8"), b"".join(actual_reads))
        self.assertIn(b"event: done\n", b"".join(actual_reads))

    def test_cli_outputs_complete_utf8_only_on_success(self):
        with provider() as origin:
            result = cli(origin)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, ANSWER)
        self.assertEqual(result.stderr, "")

    def test_cli_rejects_length_with_or_without_text(self):
        with provider() as origin:
            for prompt in ("fixture-length", "fixture-empty-length"):
                with self.subTest(prompt=prompt):
                    self.assert_failed(cli(origin, text=prompt), "Provider response was truncated (length).")

    def test_stream_text_raises_after_yielding_partial_deltas(self):
        with provider() as origin, closing(provider_sse.stream_text(
            origin, TOKEN, text="fixture-length", **PARAMS,
        )) as stream:
            self.assertEqual(next(stream), "你好，")
            self.assertEqual(next(stream), "工程师 🧪\n")
            with self.assertRaisesRegex(provider_sse.ProviderError, "truncated"):
                next(stream)

    def test_result_exposes_reason_for_complete_partial_and_empty_responses(self):
        with provider() as origin:
            for prompt, text, reason in [
                ("合成问题", ANSWER, "stop"),
                ("fixture-length", "你好，工程师 🧪\n", "length"),
                ("fixture-empty-length", "", "length"),
            ]:
                with self.subTest(prompt=prompt):
                    result = provider_sse.read_text_result(origin, TOKEN, text=prompt, **PARAMS)
                    self.assertEqual(result.text, text)
                    self.assertEqual(result.reason, reason)

    def test_closing_stream_text_cancels_a_live_provider_request(self):
        with provider(wait_for_disconnect=True) as origin:
            with closing(provider_sse.stream_text(origin, TOKEN, text="fixture-hold", **PARAMS)) as stream:
                self.assertEqual(next(stream), "你好，")

    def test_service_error_is_nonzero_without_partial_output_or_details(self):
        with provider() as origin:
            self.assert_failed(cli(origin, text="fixture-error"), "Provider reported a stream error.")
            with self.assertRaisesRegex(provider_sse.ProviderError, "reported a stream error"):
                provider_sse.read_text_result(origin, TOKEN, text="fixture-error", **PARAMS)

    def test_disconnected_stream_without_done_is_nonzero(self):
        with provider() as origin:
            stream = provider_sse.stream_text(origin, TOKEN, text="fixture-disconnect", **PARAMS)
            self.assertEqual(next(stream), "你好，")
            with self.assertRaisesRegex(provider_sse.ProviderError, "ended before done"):
                next(stream)
        with provider() as origin:
            self.assert_failed(cli(origin, text="fixture-disconnect"), "Provider stream ended before done.")

    def test_rejects_bad_caller_and_ungranted_model(self):
        with provider() as origin:
            self.assert_failed(cli(origin, token="synthetic-invalid-bearer"), "Provider returned HTTP 401.")
            self.assert_failed(cli(origin, model="unauthorized-model"), "Provider returned HTTP 403.")
            self.assert_failed(cli(origin, token=""), "A valid caller Bearer token is required.")

    def test_does_not_forward_authorization_on_a_redirect(self):
        with socket.create_server(("127.0.0.1", 0)) as destination:
            observed_auth = []
            destination_port = destination.getsockname()[1]

            class Redirect(BaseHTTPRequestHandler):
                def log_message(self, *_args):
                    pass

                def do_POST(self):
                    self.rfile.read(int(self.headers["Content-Length"]))
                    observed_auth.append(self.headers.get("Authorization"))
                    self.send_response(307)
                    self.send_header("Location", f"http://localhost:{destination_port}/v1/text/stream")
                    self.end_headers()

            with HTTPServer(("127.0.0.1", 0), Redirect) as redirect:
                thread = threading.Thread(target=redirect.serve_forever, daemon=True)
                thread.start()
                try:
                    port = redirect.server_port
                    self.assert_failed(cli(f"http://127.0.0.1:{port}"), "Provider returned HTTP 307.")
                    self.assert_failed(cli(f"http://localhost:{port}"), "Use the Provider's http://127.0.0.1:<port> origin.")
                    self.assertEqual(observed_auth, ["Bearer " + TOKEN])
                    destination.settimeout(0.1)
                    with self.assertRaises(TimeoutError):
                        destination.accept()
                finally:
                    redirect.shutdown()
                    thread.join()

    def assert_failed(self, result, message):
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, "")
        self.assertEqual(result.stderr.strip(), message)


if __name__ == "__main__":
    unittest.main()
