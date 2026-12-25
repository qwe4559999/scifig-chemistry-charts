"""End-to-End Automated Test Suite for SciFigStudio v2.2.0 (100% Synthetic Public Fixtures).

Covers:
1. CLI regression (`doctor`, `validate` on `examples/demo_uvvis_spec.json`).
2. `scifig.powder` unified common-scale stacking & window-normalized overlay.
3. `scifig.desktop` optional addon discovery & graceful degradation.
4. Live HTTP Workbench API (`/api/health`, `/api/catalog`, `/api/spec`, `/api/render`,
   `/api/drag`, `/api/auto-fix`, `/api/ai-command`, `/api/export`, `/api/blind`,
   modular static UI assets, and same-origin / path-traversal security checks).
"""
from __future__ import annotations

import copy
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

STUDIO_ROOT = Path(__file__).resolve().parent.parent
if str(STUDIO_ROOT) not in sys.path:
    sys.path.insert(0, str(STUDIO_ROOT))

from scifig import __version__, desktop, powder, workbench_server  # noqa: E402


class TestSciFigCoreAndPowder(unittest.TestCase):
    """CLI, powder plotting defaults, and addon router graceful degradation."""

    def test_cli_doctor(self) -> None:
        proc = subprocess.run(
            [sys.executable, "-X", "utf8", "-m", "scifig", "doctor"],
            cwd=str(STUDIO_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )
        self.assertEqual(proc.returncode, 0, msg=f"doctor failed: {proc.stderr}")
        info = json.loads(proc.stdout)
        self.assertTrue(info.get("assets_ok"))
        self.assertIn("origin-times-bold", info.get("themes", []))
        self.assertIn("journal-nature-arial", info.get("themes", []))

    def test_cli_validate_examples(self) -> None:
        for rel in (
            "examples/demo_uvvis_spec.json",
            "examples/demo_spec.json",
            "examples/demo_drifts_spec.json",
        ):
            spec_path = STUDIO_ROOT / rel
            self.assertTrue(spec_path.exists(), f"Missing {spec_path}")
            proc = subprocess.run(
                [sys.executable, "-X", "utf8", "-m", "scifig", "validate", str(spec_path)],
                cwd=str(STUDIO_ROOT),
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=30,
            )
            self.assertEqual(
                proc.returncode,
                0,
                msg=f"validate failed for {rel}: stdout={proc.stdout} stderr={proc.stderr}",
            )

    def test_powder_common_scale_stack_and_overlay(self) -> None:
        prof = powder.profile()
        self.assertEqual(prof["theme"], "origin-times-bold")
        self.assertEqual(prof["palette"], "publication-pastel")

        series = {"p0.20": [10.0, 50.0, 20.0], "p0.80": [20.0, 100.0, 40.0]}
        spec = powder.stack("synthetic.csv", series, (5.0, 40.0))
        self.assertEqual(spec["chart"], "02_stacked-spectra")
        self.assertAlmostEqual(spec["powder"]["common_scale"], 0.01, places=10)
        line_plots = [pl for pl in spec["panels"][0]["plots"] if pl["type"] == "line"]
        self.assertEqual(len(line_plots), 2)
        # Both curves share the exact same scale factor (preserving relative intensities)
        self.assertAlmostEqual(line_plots[0]["scale"], line_plots[1]["scale"], places=12)
        self.assertAlmostEqual(line_plots[1]["offset"] - line_plots[0]["offset"], prof["step_fraction"], places=6)

        sim_xy = [(6.0, 10.0), (7.0, 200.0), (9.5, 100.0), (10.5, 10.0)]
        exp_xy = [(6.0, 5.0), (7.1, 40.0), (9.8, 50.0), (10.5, 5.0)]
        ov = powder.overlay("sim.csv", "exp.csv", "demo-exp", "p0.35", sim_xy, exp_xy, (6.0, 10.5))
        self.assertEqual(ov["chart"], "06_single-multi-spectrum")
        self.assertEqual(ov["powder"]["kind"], "comparison")
        self.assertAlmostEqual(ov["powder"]["maxima"]["xrd"], 200.0)
        self.assertAlmostEqual(ov["powder"]["maxima"]["experiment"], 50.0)

    def test_desktop_capabilities_graceful(self) -> None:
        caps = desktop.capabilities()
        self.assertEqual(set(caps.keys()), {"diffax", "chem", "cages"})
        for val in caps.values():
            self.assertIsInstance(val, bool)


class TestWorkbenchHTTPAPI(unittest.TestCase):
    """Full HTTP E2E tests against a live local SciFigStudio v2.2.0 Workbench server."""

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

    def _request(
        self,
        method: str,
        path: str,
        payload: dict | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, bytes, str]:
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        req_headers = dict(headers or {})
        if data is not None:
            req_headers.setdefault("Content-Type", "application/json")
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.status, resp.read(), resp.headers.get("Content-Type", "")
        except urllib.error.HTTPError as err:
            return err.code, err.read(), err.headers.get("Content-Type", "")

    def _get_json(self, path: str) -> tuple[int, dict]:
        code, raw, _ = self._request("GET", path)
        return code, json.loads(raw.decode("utf-8"))

    def _post_json(self, path: str, payload: dict) -> tuple[int, dict]:
        code, raw, _ = self._request("POST", path, payload=payload)
        return code, json.loads(raw.decode("utf-8"))

    def test_01_health_and_modular_static_ui(self) -> None:
        code, data = self._get_json("/api/health")
        self.assertEqual(code, 200)
        self.assertTrue(data["ok"])
        self.assertEqual(data["version"], __version__)

        for asset in (
            "/",
            "/studio.css",
            "/studio.js",
            "/fields.js",
            "/properties.js",
            "/pick.js",
            "/tools.js",
            "/calc.js",
        ):
            acode, raw, _ = self._request("GET", asset)
            self.assertEqual(acode, 200, f"Static asset {asset} returned {acode}")
            self.assertGreater(len(raw), 200)

    def test_02_security_same_origin_and_traversal(self) -> None:
        code, _, _ = self._request("GET", "/api/health", headers={"Origin": "http://evil.example"})
        self.assertEqual(code, 403)

        tcode, _, _ = self._request("GET", "/../../pyproject.toml")
        self.assertIn(tcode, (403, 404))

    def test_03_catalog_and_v220_metadata(self) -> None:
        code, cat = self._get_json("/api/catalog")
        self.assertEqual(code, 200)
        self.assertEqual(cat["default_spec_id"], "examples/demo_uvvis_spec")
        self.assertGreaterEqual(len(cat["specs"].get("examples", [])), 3)
        self.assertIn("modules", cat)
        self.assertEqual(set(cat["modules"].keys()), {"diffax", "chem", "cages"})
        self.assertIn("powder_style", cat)
        self.assertEqual(cat["powder_style"]["palette"], "publication-pastel")
        self.assertIn("defaults", cat)
        theme_ids = {t["id"] for t in cat["themes"]}
        self.assertTrue({"origin-times-bold", "journal-nature-arial", "journal-acs-serif"}.issubset(theme_ids))

    def test_04_load_all_synthetic_specs(self) -> None:
        for spec_id in ("examples/demo_uvvis_spec", "examples/demo_spec", "examples/demo_drifts_spec"):
            q = urllib.parse.urlencode({"id": spec_id})
            code, bundle = self._get_json(f"/api/spec?{q}")
            self.assertEqual(code, 200, f"/api/spec?id={spec_id} failed")
            self.assertTrue(bundle["ok"])
            self.assertTrue(bundle["image_data_url"].startswith("data:image/png;base64,"))
            self.assertIn("scene", bundle)
            self.assertIn("appearance", bundle)
            self.assertIn("palette_values", bundle)
            self.assertIn("strict_pass", bundle["qa"])
            self.assertGreaterEqual(len(bundle["datasets"]), 1)
            for ds in bundle["datasets"]:
                self.assertTrue(ds["exists"])
                self.assertEqual(len(ds["sha256_16"]), 16)

    def test_05_render_visibility_and_theme_hotswitch(self) -> None:
        _, bundle = self._get_json("/api/spec?id=examples/demo_uvvis_spec")
        spec = copy.deepcopy(bundle["spec"])
        spec["theme"] = "journal-nature-arial"
        spec["panels"][0]["plots"][0]["visible"] = False

        code, res = self._post_json("/api/render", {"spec_id": bundle["spec_id"], "spec": spec})
        self.assertEqual(code, 200)
        self.assertTrue(res["ok"])
        self.assertEqual(res["spec"]["theme"], "journal-nature-arial")
        self.assertFalse(res["spec"]["panels"][0]["plots"][0]["visible"])
        self.assertNotEqual(res["image_data_url"], bundle["image_data_url"])

    def test_06_drag_and_autofix(self) -> None:
        _, bundle = self._get_json("/api/spec?id=examples/demo_uvvis_spec")
        text_items = [it for it in bundle["handles"]["items"] if it["kind"] == "text"]
        self.assertGreaterEqual(len(text_items), 2)
        t0, t1 = text_items[0], text_items[1]
        c0x = 0.5 * (t0["bbox_norm"][0] + t0["bbox_norm"][2])
        c0y = 0.5 * (t0["bbox_norm"][1] + t0["bbox_norm"][3])
        c1x = 0.5 * (t1["bbox_norm"][0] + t1["bbox_norm"][2])
        c1y = 0.5 * (t1["bbox_norm"][1] + t1["bbox_norm"][3])

        code, col_state = self._post_json(
            "/api/drag",
            {
                "spec_id": bundle["spec_id"],
                "spec": bundle["spec"],
                "handle_id": t1["id"],
                "dx_norm": c0x - c1x,
                "dy_norm": c0y - c1y,
            },
        )
        self.assertEqual(code, 200)
        self.assertFalse(col_state["qa"]["pass"])

        fcode, fix_state = self._post_json(
            "/api/auto-fix",
            {"spec_id": bundle["spec_id"], "spec": col_state["spec"]},
        )
        self.assertEqual(fcode, 200)
        self.assertTrue(fix_state["ok"])
        self.assertTrue(fix_state["qa"]["pass"])

    def test_07_ai_commands(self) -> None:
        _, bundle = self._get_json("/api/spec?id=examples/demo_uvvis_spec")
        code, s1 = self._post_json(
            "/api/ai-command",
            {"spec_id": bundle["spec_id"], "spec": bundle["spec"], "instruction": "切换 Nature Arial 主题"},
        )
        self.assertEqual(code, 200)
        self.assertTrue(s1["ok"])
        self.assertEqual(s1["spec"]["theme"], "journal-nature-arial")

        code2, s2 = self._post_json(
            "/api/ai-command",
            {"spec_id": bundle["spec_id"], "spec": s1["spec"], "instruction": "图例移至左上角"},
        )
        self.assertEqual(code2, 200)
        self.assertTrue(s2["ok"])
        self.assertEqual(s2["spec"]["panels"][0]["legend"]["loc"], "upper left")

    def test_08_export_svg_pdf_png_and_provenance(self) -> None:
        _, bundle = self._get_json("/api/spec?id=examples/demo_uvvis_spec")
        spec = bundle["spec"]

        c_svg, raw_svg, _ = self._request("POST", "/api/export", {"spec_id": bundle["spec_id"], "spec": spec, "format": "svg"})
        self.assertEqual(c_svg, 200)
        self.assertIn(b"<svg", raw_svg[:1024])

        c_pdf, raw_pdf, _ = self._request("POST", "/api/export", {"spec_id": bundle["spec_id"], "spec": spec, "format": "pdf"})
        self.assertEqual(c_pdf, 200)
        self.assertTrue(raw_pdf.startswith(b"%PDF-"))

        c_png, raw_png, _ = self._request(
            "POST", "/api/export", {"spec_id": bundle["spec_id"], "spec": spec, "format": "png", "dpi": 600}
        )
        self.assertEqual(c_png, 200)
        self.assertTrue(raw_png.startswith(b"\x89PNG\r\n\x1a\n"))

        c_prov, raw_prov, _ = self._request(
            "POST", "/api/export", {"spec_id": bundle["spec_id"], "spec": spec, "format": "provenance"}
        )
        self.assertEqual(c_prov, 200)
        prov = json.loads(raw_prov.decode("utf-8"))
        self.assertEqual(prov["palette"], "publication-pastel")
        self.assertIn("display_transforms", prov)
        self.assertIn("powder", prov)

    def test_09_live_blind_endpoint(self) -> None:
        _, cat = self._get_json("/api/catalog")
        sample = cat["sample_datasets"][0]
        code, res = self._post_json(
            "/api/blind",
            {
                "data_path": sample["path"],
                "chart_id": sample["chart_id"],
                "theme": "origin-times-bold",
                "title": sample.get("title", ""),
            },
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["ok"])
        self.assertTrue(res["image_data_url"].startswith("data:image/png;base64,"))

    def test_10_external_data_dir_mount(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "custom_demo.json"
            src_spec = json.loads((STUDIO_ROOT / "examples" / "demo_spec.json").read_text(encoding="utf-8"))
            src_spec["data"]["eval"]["source"] = str((STUDIO_ROOT / "examples" / "demo_eval.csv").resolve())
            p.write_text(json.dumps(src_spec, ensure_ascii=False), encoding="utf-8")
            old = os.environ.get("SCIFIG_DATA_DIR")
            os.environ["SCIFIG_DATA_DIR"] = tmp
            try:
                code, cat = self._get_json("/api/catalog")
                self.assertEqual(code, 200)
                ids = [e["id"] for e in cat["specs"].get("custom", [])]
                self.assertIn("custom/custom_demo", ids)
            finally:
                if old is None:
                    os.environ.pop("SCIFIG_DATA_DIR", None)
                else:
                    os.environ["SCIFIG_DATA_DIR"] = old


if __name__ == "__main__":
    unittest.main(verbosity=2)
