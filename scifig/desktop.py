"""Optional addon router for chemical structure editor, zeolite cage viewer, and DIFFaX runner.

Core SciFigStudio charts work completely independently with zero addons installed.
Discovery priority:
  1. Environment variables: SCIFIG_CHEM_DIST, SCIFIG_DIFFAX_DIR, SCIFIG_CAGES_HTML, SCIFIG_DATA_DIR
  2. In-repo addons/ directories relative to repository root:
     - addons/chem-editor/dist
     - addons/diffax-runner
     - addons/zeolite-cages/dist/sod-viewer.html (or addons/zeolite-cages/sod-viewer.html)
"""
from __future__ import annotations

import importlib.util
import mimetypes
import os
import re
import sys
import types
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

_jobs_cache: dict[str, object | None] = {"path": None, "module": None}


def _env_path(var: str) -> Path | None:
    raw = os.environ.get(var, "").strip()
    if not raw:
        return None
    try:
        return Path(raw).expanduser().resolve()
    except Exception:
        return None


def chem_dist_dir() -> Path | None:
    for cand in (_env_path("SCIFIG_CHEM_DIST"), REPO_ROOT / "addons" / "chem-editor" / "dist"):
        if cand and (cand / "index.html").is_file():
            return cand.resolve()
    return None


def cages_html_path() -> Path | None:
    for cand in (
        _env_path("SCIFIG_CAGES_HTML"),
        REPO_ROOT / "addons" / "zeolite-cages" / "dist" / "sod-viewer.html",
        REPO_ROOT / "addons" / "zeolite-cages" / "sod-viewer.html",
    ):
        if cand and cand.is_file():
            return cand.resolve()
    return None


def diffax_dir() -> Path | None:
    for cand in (_env_path("SCIFIG_DIFFAX_DIR"), REPO_ROOT / "addons" / "diffax-runner"):
        if cand and (cand / "jobs.py").is_file():
            return cand.resolve()
    return None


def data_dir() -> Path | None:
    cand = _env_path("SCIFIG_DATA_DIR")
    if cand and cand.is_dir():
        return cand
    return None


def _load_jobs_module(folder: Path):
    pkg_name = "_scifig_diffax_addon"
    jobs_file = (folder / "jobs.py").resolve()
    if str(folder) not in sys.path:
        sys.path.append(str(folder))
    pkg = types.ModuleType(pkg_name)
    pkg.__path__ = [str(folder)]  # type: ignore[attr-defined]
    pkg.__file__ = str(folder / "__init__.py")
    sys.modules[pkg_name] = pkg
    spec = importlib.util.spec_from_file_location(f"{pkg_name}.jobs", jobs_file)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def get_jobs():
    folder = diffax_dir()
    if folder is None:
        _jobs_cache["path"] = None
        _jobs_cache["module"] = None
        return None
    key = str(folder)
    if _jobs_cache["path"] == key:
        return _jobs_cache["module"]
    try:
        mod = _load_jobs_module(folder)
    except Exception:
        mod = None
    _jobs_cache["path"] = key
    _jobs_cache["module"] = mod
    return mod


# Backwards-compatible attribute evaluated at import time (use get_jobs() for dynamic discovery)
jobs = get_jobs()


def capabilities() -> dict[str, bool]:
    return {
        "diffax": get_jobs() is not None,
        "chem": chem_dist_dir() is not None,
        "cages": cages_html_path() is not None,
    }


def route_get(handler, path: str) -> bool:
    j = get_jobs()
    if path == "/api/diffax/options":
        handler._send_json(j.options() if j else {"available": False})
        return True
    if path == "/cages":
        cages = cages_html_path()
        if cages and cages.is_file():
            handler._send_bytes(cages.read_bytes(), "text/html; charset=utf-8")
            return True
        return False
    if path == "/chem" or path.startswith("/chem/"):
        app_dir = chem_dist_dir()
        if app_dir is None:
            return False
        rel = path[6:] if path.startswith("/chem/") else ""
        target = (app_dir / (rel or "index.html")).resolve()
        if not target.is_relative_to(app_dir) or not target.is_file():
            handler.send_error(404)
        else:
            ct = (
                {
                    ".js": "application/javascript",
                    ".css": "text/css",
                    ".html": "text/html; charset=utf-8",
                    ".wasm": "application/wasm",
                }.get(target.suffix.lower())
                or mimetypes.guess_type(target.name)[0]
                or "application/octet-stream"
            )
            handler._send_bytes(target.read_bytes(), ct)
        return True
    if j and (m := re.fullmatch(r"/api/diffax/jobs/([0-9_a-f]+)(/download)?", path)):
        if m[2]:
            handler._send_bytes(
                j.download(m[1]).read_bytes(),
                "application/zip",
                "DIFFaX-" + m[1] + ".zip",
            )
        else:
            handler._send_json({"ok": True, **j.status(m[1])})
        return True
    return False


def route_post(handler, path: str, body: dict) -> bool:
    j = get_jobs()
    if j and path == "/api/diffax/jobs":
        handler._send_json({"ok": True, **j.start(body)}, status=202)
        return True
    if j and (m := re.fullmatch(r"/api/diffax/jobs/([0-9_a-f]+)/cancel", path)):
        handler._send_json({"ok": True, **j.cancel(m[1])})
        return True
    return False
