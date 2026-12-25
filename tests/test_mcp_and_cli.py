"""Tests for SciFigStudio v2.3.0 zero-dependency MCP server, CLI parity, powder CLI, and Agent HTTP API."""
from __future__ import annotations

import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

STUDIO_ROOT = Path(__file__).resolve().parent.parent
if str(STUDIO_ROOT) not in sys.path:
    sys.path.insert(0, str(STUDIO_ROOT))

from scifig import __version__, mcp_server, workbench_server  # noqa: E402


class TestMCPStdioServer(unittest.TestCase):
    """Test zero-dependency JSON-RPC 2.0 MCP server in both line and Content-Length framing."""

    def _run_stdio_lines(self, messages: list[dict]) -> list[dict]:
        raw_in = ("\n".join(json.dumps(m, ensure_ascii=False) for m in messages) + "\n").encode("utf-8")
        inp = io.BytesIO(raw_in)
        out = io.BytesIO()
        rc = mcp_server.serve_stdio(inp, out)
        self.assertEqual(rc, 0)
        return [json.loads(line) for line in out.getvalue().decode("utf-8").splitlines() if line.strip()]

    def _run_stdio_framed(self, messages: list[dict]) -> list[dict]:
        chunks = []
        for m in messages:
            b = json.dumps(m, ensure_ascii=False).encode("utf-8")
            chunks.append(f"Content-Length: {len(b)}\r\n\r\n".encode("ascii") + b)
        inp = io.BytesIO(b"".join(chunks))
        out = io.BytesIO()
        rc = mcp_server.serve_stdio(inp, out)
        self.assertEqual(rc, 0)
        res = []
        reader = io.BytesIO(out.getvalue())
        while True:
            msg, framing = mcp_server._read_message(reader)
            if msg is None:
                break
            self.assertEqual(framing, "header")
            res.append(msg)
        return res

    def test_mcp_initialize_ping_and_tools_list_both_framings(self) -> None:
        reqs = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "ping"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/list"},
        ]
        for runner in (self._run_stdio_lines, self._run_stdio_framed):
            resps = runner(reqs)
            self.assertEqual(len(resps), 3)
            self.assertEqual(resps[0]["id"], 1)
            self.assertEqual(resps[0]["result"]["serverInfo"], {"name": "scifig", "version": __version__})
            self.assertEqual(resps[0]["result"]["protocolVersion"], "2024-11-05")
            self.assertEqual(resps[1]["result"], {})
            tools = resps[2]["result"]["tools"]
            names = [t["name"] for t in tools]
            self.assertEqual(
                names,
                [
                    "scifig_doctor",
                    "scifig_list_templates",
                    "scifig_probe_data",
                    "scifig_blind_plot",
                    "scifig_render_spec",
                    "scifig_qa_check",
                    "scifig_micro_edit",
                    "scifig_analyze_cages",
                    "scifig_diffax_status",
                ],
            )

    def test_mcp_tool_calls_core_and_addons(self) -> None:
        uv_spec = str((STUDIO_ROOT / "examples" / "demo_uvvis_spec.json").resolve())
        eval_csv = str((STUDIO_ROOT / "examples" / "demo_eval.csv").resolve())
        reqs = [
            {"jsonrpc": "2.0", "id": 10, "method": "tools/call", "params": {"name": "scifig_doctor", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 11, "method": "tools/call", "params": {"name": "scifig_list_templates", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 12, "method": "tools/call", "params": {"name": "scifig_probe_data", "arguments": {"path": eval_csv, "max_rows": 3}}},
            {"jsonrpc": "2.0", "id": 13, "method": "tools/call", "params": {"name": "scifig_qa_check", "arguments": {"spec_path": uv_spec}}},
            {"jsonrpc": "2.0", "id": 14, "method": "tools/call", "params": {"name": "scifig_diffax_status", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 15, "method": "tools/call", "params": {"name": "scifig_micro_edit", "arguments": {"spec_path": uv_spec, "instruction": "图例移至左上角"}}},
        ]
        resps = self._run_stdio_lines(reqs)
        self.assertEqual(len(resps), 6)

        by_id = {r["id"]: json.loads(r["result"]["content"][0]["text"]) for r in resps}
        self.assertTrue(by_id[10]["ok"])
        self.assertEqual(by_id[10]["version"], __version__)
        self.assertTrue(by_id[10]["assets_ok"])

        self.assertGreaterEqual(len(by_id[11]["charts"]), 9)
        self.assertIn("origin-times-bold", by_id[11]["themes"])

        self.assertEqual(by_id[12]["kind"], "file")
        self.assertEqual(len(by_id[12]["preview"]), 3)

        self.assertTrue(by_id[13]["ok"])
        self.assertIn("strict_pass", by_id[13])

        self.assertTrue(by_id[14]["ok"])
        self.assertIn("available", by_id[14])

        self.assertTrue(by_id[15]["ok"])
        self.assertNotIn("image_data_url", by_id[15])

    def test_mcp_json_root_file_valid(self) -> None:
        cfg = json.loads((STUDIO_ROOT / ".mcp.json").read_text(encoding="utf-8"))
        self.assertEqual(cfg["mcpServers"]["scifig"]["command"], "scifig-mcp")
        self.assertEqual(cfg["mcpServers"]["scifig"]["args"], [])


class TestCLIParityAndPowderCLI(unittest.TestCase):
    """Test newly added scifig CLI commands and scifig.powder CLI."""

    def _run(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, "-X", "utf8", *args],
            cwd=str(STUDIO_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )

    def test_cli_blind_and_workbench_start_help(self) -> None:
        r_blind = self._run("-m", "scifig", "blind", "--help")
        self.assertEqual(r_blind.returncode, 0, msg=r_blind.stderr)
        self.assertIn("--chart", r_blind.stdout)

        r_wb = self._run("-m", "scifig", "workbench", "--help")
        self.assertEqual(r_wb.returncode, 0, msg=r_wb.stderr)
        self.assertIn("--start", r_wb.stdout)

        r_mcp = self._run("-m", "scifig", "mcp", "--help")
        self.assertEqual(r_mcp.returncode, 0, msg=r_mcp.stderr)
        self.assertIn("scifig-mcp", r_mcp.stdout)

    def test_cli_agent_setup_print_and_write_merge(self) -> None:
        r_print = self._run("-m", "scifig", "agent-setup", "--target", "print")
        self.assertEqual(r_print.returncode, 0, msg=r_print.stderr)
        self.assertIn("claude mcp add scifig -- scifig-mcp", r_print.stdout)
        self.assertIn("scifig-mcp", r_print.stdout)

        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / ".mcp.json"
            cfg.write_text(json.dumps({"mcpServers": {"other": {"command": "echo", "args": []}}}), encoding="utf-8")
            r_wr = self._run("-m", "scifig", "agent-setup", "--target", "claude", "--write", "--out", str(cfg))
            self.assertEqual(r_wr.returncode, 0, msg=r_wr.stderr)
            merged = json.loads(cfg.read_text(encoding="utf-8"))
            self.assertIn("other", merged["mcpServers"])
            self.assertEqual(merged["mcpServers"]["scifig"]["command"], "scifig-mcp")

    def test_powder_cli_stack_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_p = Path(tmp) / "patterns.csv"
            csv_p.write_text("Angle,p0.20,p0.80\n5.0,10,20\n10.0,50,100\n20.0,15,30\n", encoding="utf-8")
            out_p = Path(tmp) / "stack.json"
            proc = self._run("-m", "scifig.powder", "stack", str(csv_p), "-o", str(out_p), "--json")
            self.assertEqual(proc.returncode, 0, msg=proc.stderr)
            info = json.loads(proc.stdout)
            self.assertTrue(info["ok"])
            self.assertAlmostEqual(info["common_scale"], 0.01, places=10)
            self.assertTrue(out_p.is_file())


class TestAgentFriendlyHTTPAPI(unittest.TestCase):
    """Test /openapi.json, /api/diffax/jobs, include_image=false, and SCIFIG_TRUSTED_HOSTS."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.server = workbench_server.create_server(host="127.0.0.1", port=0, verbose=False)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def _req(self, method: str, path: str, payload: dict | None = None, headers: dict[str, str] | None = None) -> tuple[int, dict]:
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        h = dict(headers or {})
        if data is not None:
            h.setdefault("Content-Type", "application/json")
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=h, method=method)
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8", errors="ignore")
            try:
                return err.code, json.loads(raw)
            except Exception:
                return err.code, {"raw": raw}

    def test_openapi_and_diffax_jobs_list(self) -> None:
        code, schema = self._req("GET", "/openapi.json")
        self.assertEqual(code, 200)
        self.assertEqual(schema["openapi"], "3.1.0")
        self.assertEqual(schema["info"]["version"], __version__)
        self.assertIn("/api/render", schema["paths"])
        self.assertIn("/api/diffax/jobs", schema["paths"])

        jcode, jobs = self._req("GET", "/api/diffax/jobs")
        self.assertEqual(jcode, 200)
        self.assertTrue(jobs["ok"])
        self.assertIsInstance(jobs["jobs"], list)

    def test_render_include_image_false(self) -> None:
        _, bundle = self._req("GET", "/api/spec?id=examples/demo_uvvis_spec")
        code, res = self._req(
            "POST",
            "/api/render",
            {"spec_id": bundle["spec_id"], "spec": bundle["spec"], "include_image": False},
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["ok"])
        self.assertNotIn("image_data_url", res)
        self.assertIn("qa", res)

    def test_trusted_hosts_env(self) -> None:
        old = os.environ.get("SCIFIG_TRUSTED_HOSTS")
        os.environ["SCIFIG_TRUSTED_HOSTS"] = "host.docker.internal"
        try:
            code, data = self._req("GET", "/api/health", headers={"Host": f"host.docker.internal:{self.port}"})
            self.assertEqual(code, 200)
            self.assertTrue(data["ok"])
        finally:
            if old is None:
                os.environ.pop("SCIFIG_TRUSTED_HOSTS", None)
            else:
                os.environ["SCIFIG_TRUSTED_HOSTS"] = old


if __name__ == "__main__":
    unittest.main(verbosity=2)
