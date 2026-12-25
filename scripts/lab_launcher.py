#!/usr/bin/env python3
"""Group One-Click Launcher for SciFigStudio & Research Workbench.

Zero third-party dependencies (Python 3.9+ standard library only).
Supports:
- Auto-finding or auto-cloning scifig-chemistry-charts (and optional lab-paper-reproduction)
- GitHub mirror prefix (--mirror) and safe fast-forward update (--update)
- Automatic Python 3.12 virtual environment setup (uv / venv) with hash-cached install marker
- Automatic discovery of optional addons (Zeolite Cages, Chem Editor, DIFFaX Runner)
- Safe external private data mounting (--data-dir) kept strictly outside git repos
- Diagnostic check mode (--check) and direct module launch (--start)
"""
from __future__ import annotations

import argparse
import hashlib
import os
import platform
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

SCIFIG_REPO_URL = "https://github.com/qwe4559999/scifig-chemistry-charts.git"
SKILLS_REPO_URL = "https://github.com/qwe4559999/lab-paper-reproduction.git"
DEFAULT_TOOLS_DIR = Path.home() / "LabTools"
MARKER_FILENAME = ".scifig_installed"

START_ROUTES = {
    "chart": "/",
    "structure": "/chem/",
    "diffax": "/?tool=diffax",
    "cages": "/cages",
}


_LOG_STREAM = sys.stdout


def _log(msg: str = "") -> None:
    print(msg, file=_LOG_STREAM, flush=True)


def _configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def _is_windows() -> bool:
    return os.name == "nt"


def _is_scifig_repo(path: Path) -> bool:
    return (
        path.is_dir()
        and (path / "pyproject.toml").is_file()
        and (path / "scifig").is_dir()
    )


def _apply_mirror(url: str, mirror: Optional[str]) -> str:
    if not mirror:
        return url
    prefix = mirror.strip()
    if not prefix:
        return url
    if not prefix.endswith("/"):
        prefix += "/"
    return f"{prefix}{url}"


def _run_cmd(
    cmd: Sequence[str],
    cwd: Optional[Path] = None,
    capture: bool = True,
    env: Optional[Dict[str, str]] = None,
) -> subprocess.CompletedProcess:
    if capture:
        return subprocess.run(
            list(cmd),
            cwd=str(cwd) if cwd else None,
            env=env,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            check=False,
        )
    stdout_target = sys.stderr if _LOG_STREAM is sys.stderr else None
    return subprocess.run(
        list(cmd),
        cwd=str(cwd) if cwd else None,
        env=env,
        text=True,
        encoding="utf-8",
        errors="replace",
        stdout=stdout_target,
        check=False,
    )


def _probe_version(cmd: Sequence[str]) -> Optional[str]:
    try:
        res = _run_cmd(cmd, capture=True)
        if res.returncode == 0:
            out = (res.stdout or res.stderr or "").strip()
            return out.splitlines()[0].strip() if out else "available"
    except OSError:
        pass
    return None


def _detect_tools() -> Dict[str, Optional[str]]:
    tools: Dict[str, Optional[str]] = {}
    git_bin = shutil.which("git")
    uv_bin = shutil.which("uv")
    node_bin = shutil.which("node")
    npm_bin = shutil.which("npm")
    gfortran_bin = shutil.which("gfortran")
    blender_bin = os.environ.get("BLENDER_BIN") or shutil.which("blender")

    tools["git"] = _probe_version([git_bin, "--version"]) if git_bin else None
    tools["uv"] = _probe_version([uv_bin, "--version"]) if uv_bin else None
    tools["node"] = _probe_version([node_bin, "--version"]) if node_bin else None
    tools["npm"] = _probe_version([npm_bin, "--version"]) if npm_bin else None
    tools["gfortran"] = _probe_version([gfortran_bin, "--version"]) if gfortran_bin else None
    tools["blender"] = (
        _probe_version([blender_bin, "--version"])
        if blender_bin and Path(blender_bin).exists()
        else (_probe_version([blender_bin, "--version"]) if blender_bin else None)
    )
    return tools


def _probe_python_cmd(cmd: Sequence[str]) -> Optional[Tuple[List[str], Tuple[int, int, int], str]]:
    try:
        res = _run_cmd(
            list(cmd)
            + [
                "-c",
                "import sys; print(sys.version_info[0], sys.version_info[1], sys.version_info[2]); print(sys.executable)",
            ],
            capture=True,
        )
        if res.returncode != 0:
            return None
        lines = [line.strip() for line in res.stdout.splitlines() if line.strip()]
        if len(lines) < 2:
            return None
        parts = tuple(int(x) for x in lines[0].split()[:3])
        return (list(cmd), parts, lines[1])
    except (OSError, ValueError):
        return None


def _find_best_python() -> Tuple[List[str], Tuple[int, int, int], str]:
    candidates: List[List[str]] = []
    if _is_windows():
        if shutil.which("py"):
            candidates.extend([["py", "-3.12"], ["py", "-3.11"], ["py", "-3.13"], ["py", "-3.10"], ["py", "-3"]])
    else:
        for name in ("python3.12", "python3.11", "python3.13", "python3.10", "python3"):
            if shutil.which(name):
                candidates.append([name])
    if shutil.which("python"):
        candidates.append(["python"])
    candidates.append([sys.executable])

    found: List[Tuple[List[str], Tuple[int, int, int], str]] = []
    seen_exec = set()
    for cand in candidates:
        info = _probe_python_cmd(cand)
        if info and info[2] not in seen_exec:
            seen_exec.add(info[2])
            found.append(info)

    # Prefer Python 3.12, then any Python >= 3.10, then current executable
    for info in found:
        if info[1][:2] == (3, 12):
            return info
    for info in found:
        if info[1] >= (3, 10):
            return info
    if found:
        return found[0]
    return ([sys.executable], sys.version_info[:3], sys.executable)


def _find_repo(explicit_dir: Optional[str]) -> Tuple[Optional[Path], str]:
    script_dir = Path(__file__).resolve().parent
    cwd = Path.cwd().resolve()

    candidates: List[Tuple[Path, str]] = []
    if explicit_dir:
        candidates.append((Path(explicit_dir).expanduser().resolve(), "--repo-dir"))
    env_dir = os.environ.get("LAB_SCIFIG_DIR")
    if env_dir:
        candidates.append((Path(env_dir).expanduser().resolve(), "LAB_SCIFIG_DIR"))

    candidates.extend(
        [
            (script_dir, "script dir"),
            (script_dir.parent, "script parent"),
            (cwd, "current directory"),
            (cwd / "scifig-chemistry-charts", "./scifig-chemistry-charts"),
            (script_dir / "scifig-chemistry-charts", "script/scifig-chemistry-charts"),
            (DEFAULT_TOOLS_DIR / "scifig-chemistry-charts", "~/LabTools/scifig-chemistry-charts"),
        ]
    )

    seen = set()
    for cand, source in candidates:
        key = str(cand).lower() if _is_windows() else str(cand)
        if key in seen:
            continue
        seen.add(key)
        if _is_scifig_repo(cand):
            return cand, source
    return None, "not found"


def _clone_repo(url: str, target_dir: Path, mirror: Optional[str]) -> bool:
    git_bin = shutil.which("git")
    if not git_bin:
        _log("[ERROR] git is not installed; cannot auto-clone repository.")
        _log(f"        Please install Git or clone manually: {url}")
        return False

    clone_url = _apply_mirror(url, mirror)
    target_dir.parent.mkdir(parents=True, exist_ok=True)
    _log(f"[CLONE] Cloning {clone_url} -> {target_dir}")
    res = _run_cmd([git_bin, "clone", "--depth", "1", clone_url, str(target_dir)], capture=False)
    if res.returncode != 0:
        _log(f"[ERROR] git clone failed (exit {res.returncode}).")
        if not mirror:
            _log("        Tip: If GitHub is slow/unreachable, retry with --mirror <github-mirror-prefix>")
        return False
    return True


def _update_repo_if_clean(repo_dir: Path, label: str = "scifig-chemistry-charts") -> None:
    git_bin = shutil.which("git")
    if not git_bin or not (repo_dir / ".git").exists():
        _log(f"[UPDATE] Skipping {label}: not a git checkout or git unavailable.")
        return

    status = _run_cmd([git_bin, "status", "--porcelain"], cwd=repo_dir, capture=True)
    if status.returncode != 0:
        _log(f"[UPDATE] Skipping {label}: unable to inspect git status.")
        return
    if status.stdout.strip():
        _log(f"[UPDATE] Skipping {label}: working tree has local changes (kept safe).")
        return

    _log(f"[UPDATE] Pulling latest {label} (git pull --ff-only)...")
    pull = _run_cmd([git_bin, "pull", "--ff-only"], cwd=repo_dir, capture=False)
    if pull.returncode != 0:
        _log(f"[WARN] git pull --ff-only returned {pull.returncode} for {label}; continuing with local copy.")


def _venv_python_path(repo_dir: Path) -> Path:
    if _is_windows():
        return repo_dir / ".venv" / "Scripts" / "python.exe"
    return repo_dir / ".venv" / "bin" / "python"


def _pyproject_fingerprint(repo_dir: Path, py_exe: Path) -> str:
    pyproj = repo_dir / "pyproject.toml"
    h = hashlib.sha256()
    if pyproj.is_file():
        h.update(pyproj.read_bytes())
    h.update(str(py_exe).encode("utf-8", errors="ignore"))
    return h.hexdigest()


def _venv_is_ready(repo_dir: Path) -> Tuple[bool, str]:
    venv_py = _venv_python_path(repo_dir)
    if not venv_py.is_file():
        return False, "not created yet (will auto-create on launch)"
    marker = repo_dir / ".venv" / MARKER_FILENAME
    expected = _pyproject_fingerprint(repo_dir, venv_py)
    if marker.is_file() and marker.read_text(encoding="utf-8", errors="ignore").strip() == expected:
        return True, f"ready ({venv_py})"
    return False, f"exists at {venv_py}, needs editable install sync"


def _ensure_venv(repo_dir: Path, best_py: Tuple[List[str], Tuple[int, int, int], str], use_uv: bool) -> Path:
    venv_dir = repo_dir / ".venv"
    venv_py = _venv_python_path(repo_dir)
    marker = venv_dir / MARKER_FILENAME
    expected = _pyproject_fingerprint(repo_dir, venv_py)

    if venv_py.is_file() and marker.is_file():
        if marker.read_text(encoding="utf-8", errors="ignore").strip() == expected:
            probe = _run_cmd([str(venv_py), "-c", "import scifig"], capture=True)
            if probe.returncode == 0:
                return venv_py

    uv_bin = shutil.which("uv") if use_uv else None
    if not venv_py.is_file():
        _log(f"[VENV] Creating virtual environment at {venv_dir} ...")
        created = False
        if uv_bin:
            for uv_cmd in (
                [uv_bin, "venv", "--python", best_py[2], str(venv_dir)],
                [uv_bin, "venv", str(venv_dir)],
            ):
                res = _run_cmd(uv_cmd, cwd=repo_dir, capture=False)
                if res.returncode == 0 and venv_py.is_file():
                    created = True
                    break
        if not created:
            if best_py[1] < (3, 10):
                _log(
                    f"[WARN] Python {best_py[1][0]}.{best_py[1][1]} detected; "
                    "scifig-chemistry-charts recommends Python 3.12 (requires >=3.10)."
                )
            res = _run_cmd(best_py[0] + ["-m", "venv", str(venv_dir)], cwd=repo_dir, capture=False)
            if res.returncode != 0 or not venv_py.is_file():
                raise RuntimeError(f"Failed to create virtual environment at {venv_dir}")

    _log("[VENV] Installing scifig-chemistry-charts (-e .) ...")
    installed = False
    if uv_bin:
        res = _run_cmd(
            [uv_bin, "pip", "install", "--python", str(venv_py), "-e", str(repo_dir)],
            cwd=repo_dir,
            capture=False,
        )
        installed = res.returncode == 0
    if not installed:
        res = _run_cmd(
            [str(venv_py), "-m", "pip", "install", "-e", str(repo_dir)],
            cwd=repo_dir,
            capture=False,
        )
        if res.returncode != 0:
            raise RuntimeError("pip install -e . failed. Check network or pip mirror configuration.")

    marker.write_text(_pyproject_fingerprint(repo_dir, venv_py), encoding="utf-8")
    return venv_py


def _discover_addons(
    repo_dir: Optional[Path],
    tools: Dict[str, Optional[str]],
    check_only: bool,
    build_chem: bool,
) -> Tuple[Dict[str, Dict[str, str]], Dict[str, str]]:
    """Inspect addons and return (status_map, env_overrides)."""
    env_overrides: Dict[str, str] = {}
    status: Dict[str, Dict[str, str]] = {}

    # 1. Zeolite Cages (/cages)
    cages_env = os.environ.get("SCIFIG_CAGES_HTML")
    cages_html: Optional[Path] = None
    if cages_env and Path(cages_env).is_file():
        cages_html = Path(cages_env).resolve()
    elif repo_dir:
        cages_dir = repo_dir / "addons" / "zeolite-cages"
        for cand in (cages_dir / "dist" / "sod-viewer.html", cages_dir / "sod-viewer.html"):
            if cand.is_file():
                cages_html = cand.resolve()
                break
        if cages_html is None and (cages_dir / "build.cjs").is_file():
            if tools.get("node"):
                if check_only:
                    status["Zeolite Cages"] = {
                        "state": "AUTO-BUILD",
                        "detail": "build.cjs found; will auto-build dist/sod-viewer.html with Node on launch",
                    }
                else:
                    _log("[ADDON] Building Zeolite Cages viewer (node build.cjs)...")
                    res = _run_cmd(["node", "build.cjs"], cwd=cages_dir, capture=True)
                    if res.returncode == 0:
                        for cand in (cages_dir / "dist" / "sod-viewer.html", cages_dir / "sod-viewer.html"):
                            if cand.is_file():
                                cages_html = cand.resolve()
                                break
                    else:
                        msg = (res.stderr or res.stdout or "").strip().splitlines()
                        hint = msg[-1] if msg else "build.cjs failed"
                        status["Zeolite Cages"] = {"state": "OPTIONAL", "detail": f"Auto-build failed: {hint}"}
            else:
                status["Zeolite Cages"] = {
                    "state": "OPTIONAL",
                    "detail": "Install Node.js 20+ to auto-build addons/zeolite-cages/dist/sod-viewer.html",
                }

    if cages_html is not None:
        env_overrides["SCIFIG_CAGES_HTML"] = str(cages_html)
        status["Zeolite Cages"] = {"state": "READY", "detail": str(cages_html)}
    elif "Zeolite Cages" not in status:
        status["Zeolite Cages"] = {
            "state": "OPTIONAL",
            "detail": "Not present (set SCIFIG_CAGES_HTML or add addons/zeolite-cages)",
        }

    # 2. Chem Editor (/chem/)
    chem_env = os.environ.get("SCIFIG_CHEM_DIST")
    chem_dist: Optional[Path] = None
    if chem_env and (Path(chem_env) / "index.html").is_file():
        chem_dist = Path(chem_env).resolve()
    elif repo_dir:
        chem_dir = repo_dir / "addons" / "chem-editor"
        dist_dir = chem_dir / "dist"
        if (dist_dir / "index.html").is_file():
            chem_dist = dist_dir.resolve()
        elif (chem_dir / "package.json").is_file():
            if build_chem and not check_only:
                if tools.get("npm"):
                    npm_bin = shutil.which("npm") or "npm"
                    install_cmd = (
                        [npm_bin, "ci", "--legacy-peer-deps"]
                        if (chem_dir / "package-lock.json").is_file()
                        else [npm_bin, "install", "--legacy-peer-deps"]
                    )
                    _log("[ADDON] Building Chem Editor frontend (npm install + npm run build)...")
                    r1 = _run_cmd(install_cmd, cwd=chem_dir, capture=False)
                    r2 = _run_cmd([npm_bin, "run", "build"], cwd=chem_dir, capture=False) if r1.returncode == 0 else r1
                    if r2.returncode == 0 and (dist_dir / "index.html").is_file():
                        chem_dist = dist_dir.resolve()
                    else:
                        status["Chem Editor"] = {
                            "state": "OPTIONAL",
                            "detail": "Build failed; check npm output and retry --build-chem",
                        }
                else:
                    status["Chem Editor"] = {
                        "state": "OPTIONAL",
                        "detail": "npm not found; install Node.js 20+ then re-run with --build-chem",
                    }
            else:
                status["Chem Editor"] = {
                    "state": "OPTIONAL",
                    "detail": "Source found; run once with --build-chem (requires Node/npm) to enable /chem/",
                }

    if chem_dist is not None:
        env_overrides["SCIFIG_CHEM_DIST"] = str(chem_dist)
        status["Chem Editor"] = {"state": "READY", "detail": str(chem_dist)}
    elif "Chem Editor" not in status:
        status["Chem Editor"] = {
            "state": "OPTIONAL",
            "detail": "Not built (pass --build-chem or set SCIFIG_CHEM_DIST)",
        }

    # 3. DIFFaX Runner (/api/diffax/*)
    diffax_env = os.environ.get("SCIFIG_DIFFAX_DIR")
    diffax_dir: Optional[Path] = None
    if diffax_env and Path(diffax_env).is_dir():
        diffax_dir = Path(diffax_env).resolve()
    elif repo_dir and (repo_dir / "addons" / "diffax-runner").is_dir():
        diffax_dir = (repo_dir / "addons" / "diffax-runner").resolve()

    if diffax_dir is not None:
        has_jobs = (diffax_dir / "jobs.py").is_file()
        src_dir = diffax_dir / "source"
        required_src = ["DIFFaX.f", "DIFFaX.inc", "DIFFaX.par", "data.sfc"]
        missing_src = [f for f in required_src if not (src_dir / f).is_file()]
        has_gfortran = bool(tools.get("gfortran"))

        if has_jobs and has_gfortran and not missing_src:
            env_overrides["SCIFIG_DIFFAX_DIR"] = str(diffax_dir)
            status["DIFFaX Runner"] = {"state": "READY", "detail": str(diffax_dir)}
        else:
            reasons: List[str] = []
            if not has_jobs:
                reasons.append("jobs.py missing")
            if not has_gfortran:
                reasons.append("gfortran not in PATH")
            if missing_src:
                reasons.append(f"place upstream DIFFaX 1.812 ({', '.join(missing_src)}) in {src_dir}")
            status["DIFFaX Runner"] = {"state": "OPTIONAL", "detail": "; ".join(reasons)}
    else:
        status["DIFFaX Runner"] = {
            "state": "OPTIONAL",
            "detail": "Not present (set SCIFIG_DIFFAX_DIR or add addons/diffax-runner)",
        }

    return status, env_overrides


def _is_subpath(child: Path, parent: Path) -> bool:
    try:
        child.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def _find_free_port(host: str, preferred_port: int, max_tries: int = 40) -> int:
    for port in range(preferred_port, preferred_port + max_tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind((host, port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return int(sock.getsockname()[1])


def _print_status_table(
    repo_dir: Optional[Path],
    repo_source: str,
    venv_status: Tuple[bool, str],
    addon_status: Dict[str, Dict[str, str]],
    tools: Dict[str, Optional[str]],
    best_py: Tuple[List[str], Tuple[int, int, int], str],
    data_dir: Optional[Path],
) -> None:
    rows: List[Tuple[str, str, str]] = []
    if repo_dir:
        rows.append(("SciFigStudio", "READY", f"{repo_dir} ({repo_source})"))
        rows.append(("Python Venv", "READY" if venv_status[0] else "SETUP", venv_status[1]))
        if (repo_dir / "scifig" / "mcp_server.py").is_file():
            rows.append(("Agent MCP", "READY", "Zero-dep stdio MCP (scifig-mcp / --mcp / --agent-setup)"))
        else:
            rows.append(("Agent MCP", "OPTIONAL", "Upgrade to scifig-chemistry-charts v2.3.0+ for zero-dep scifig-mcp"))
    else:
        rows.append(("SciFigStudio", "MISSING", f"Will auto-clone to {DEFAULT_TOOLS_DIR / 'scifig-chemistry-charts'}"))
        rows.append(("Agent MCP", "OPTIONAL", "Available after cloning scifig-chemistry-charts v2.3.0+"))

    for name in ("Zeolite Cages", "Chem Editor", "DIFFaX Runner"):
        item = addon_status.get(name, {"state": "OPTIONAL", "detail": "Not configured"})
        rows.append((name, item["state"], item["detail"]))

    if data_dir:
        rows.append(("Private Data", "MOUNTED" if data_dir.is_dir() else "WARN", str(data_dir)))
    else:
        rows.append(("Private Data", "DEFAULT", "Synthetic examples only (use --data-dir <path> for local data)"))

    py_ver = f"{best_py[1][0]}.{best_py[1][1]}.{best_py[1][2]}"
    rows.append(("Python", "READY" if best_py[1] >= (3, 10) else "WARN", f"{py_ver} ({best_py[2]})"))
    rows.append(("uv", "READY" if tools.get("uv") else "OPTIONAL", tools.get("uv") or "Not found (using stdlib venv)"))
    rows.append(("Git", "READY" if tools.get("git") else "OPTIONAL", tools.get("git") or "Not found"))
    rows.append(("Node / npm", "READY" if tools.get("node") else "OPTIONAL", f"{tools.get('node') or 'missing'} / {tools.get('npm') or 'missing'}"))
    rows.append(("gfortran", "READY" if tools.get("gfortran") else "OPTIONAL", tools.get("gfortran") or "Not found (needed only for DIFFaX)"))

    c1 = max(len(r[0]) for r in rows)
    c2 = max(len(r[1]) for r in rows)
    c1 = max(c1, 14)
    c2 = max(c2, 10)

    sep = "+" + "-" * (c1 + 2) + "+" + "-" * (c2 + 2) + "+" + "-" * 62 + "+"
    print("")
    print("========================================================================================")
    print("  Group Research Workbench Launcher (SciFigStudio v2.3+ & Zero-Dep Agent MCP)")
    print("========================================================================================")
    print(sep)
    print(f"| {'Component':<{c1}} | {'Status':<{c2}} | {'Details'}")
    print(sep)
    for comp, st, detail in rows:
        print(f"| {comp:<{c1}} | {st:<{c2}} | {detail}")
    print(sep)
    print("")


def _open_browser_when_ready(base_url: str, target_url: str, timeout_s: float = 15.0) -> None:
    health_url = f"{base_url.rstrip('/')}/api/health"
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=0.8) as resp:
                if resp.status == 200:
                    webbrowser.open(target_url)
                    return
        except (urllib.error.URLError, OSError):
            time.sleep(0.25)
    webbrowser.open(target_url)


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="lab_launcher.py",
        description="One-click auto-find/auto-pull launcher for SciFigStudio & Group Research Workbench.",
    )
    ap.add_argument("--repo-dir", help="Path to local scifig-chemistry-charts clone (overrides auto-discovery)")
    ap.add_argument(
        "--data-dir",
        help="External local private data folder (CSV/CIF/XRD) mounted via SCIFIG_DATA_DIR & SCIFIG_WORKSPACE",
    )
    ap.add_argument(
        "--start",
        choices=("chart", "structure", "diffax", "cages"),
        default="chart",
        help="Initial workbench module tab to open (default: chart)",
    )
    ap.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    ap.add_argument("--port", type=int, default=8765, help="Preferred port; auto-picks free port if busy")
    ap.add_argument("--no-browser", action="store_true", help="Start server without opening a browser window")
    ap.add_argument("--check", action="store_true", help="Run full diagnostic check and exit 0 without starting server")
    ap.add_argument("--update", action="store_true", help="Run git pull --ff-only if repository working tree is clean")
    ap.add_argument(
        "--mirror",
        default=os.environ.get("LAB_GITHUB_MIRROR"),
        help="GitHub mirror URL prefix for cloning (e.g. https://ghproxy.net/)",
    )
    ap.add_argument(
        "--also-skills",
        action="store_true",
        help="Also clone/update lab-paper-reproduction alongside scifig-chemistry-charts",
    )
    ap.add_argument(
        "--build-chem",
        action="store_true",
        help="Build addons/chem-editor frontend with npm if dist/index.html is missing",
    )
    ap.add_argument(
        "--agent-setup",
        action="store_true",
        help="Ensure repo + .venv are ready, then run `scifig agent-setup` for one-click AI Agent registration",
    )
    ap.add_argument(
        "--agent-target",
        choices=("print", "claude", "codex", "cursor", "antigravity"),
        default="print",
        help="Target framework for --agent-setup (default: print)",
    )
    ap.add_argument(
        "--agent-write",
        action="store_true",
        help="Pass --write to `scifig agent-setup` to merge MCP entry into target config JSON",
    )
    ap.add_argument(
        "--mcp",
        action="store_true",
        help="Ensure repo + .venv are ready (logs to stderr only), then run zero-dep stdio MCP server",
    )
    ap.add_argument("--no-venv", action="store_true", help="Skip .venv creation and use detected Python directly")
    ap.add_argument("--verbose", action="store_true", help="Pass --verbose to scifig-workbench")
    return ap


def main(argv: Optional[Sequence[str]] = None) -> int:
    global _LOG_STREAM
    _configure_stdio()
    args = build_parser().parse_args(argv)
    if args.mcp:
        _LOG_STREAM = sys.stderr

    tools = _detect_tools()
    best_py = _find_best_python()
    repo_dir, repo_source = _find_repo(args.repo_dir)

    data_dir: Optional[Path] = None
    raw_data_dir = args.data_dir or os.environ.get("SCIFIG_DATA_DIR")
    if raw_data_dir:
        data_dir = Path(raw_data_dir).expanduser().resolve()

    if not args.check:
        # Auto-clone scifig-chemistry-charts if not found locally
        if repo_dir is None:
            target = (
                Path(args.repo_dir).expanduser().resolve()
                if args.repo_dir
                else (DEFAULT_TOOLS_DIR / "scifig-chemistry-charts")
            )
            if not _clone_repo(SCIFIG_REPO_URL, target, args.mirror):
                return 1
            repo_dir = target
            repo_source = "auto-cloned"
        elif args.update:
            _update_repo_if_clean(repo_dir, "scifig-chemistry-charts")

        # Optionally clone/update lab-paper-reproduction hub
        if args.also_skills:
            skills_dir = repo_dir.parent / "lab-paper-reproduction"
            if not skills_dir.exists():
                _clone_repo(SKILLS_REPO_URL, skills_dir, args.mirror)
            elif args.update:
                _update_repo_if_clean(skills_dir, "lab-paper-reproduction")

    addon_status, env_overrides = _discover_addons(
        repo_dir=repo_dir,
        tools=tools,
        check_only=args.check,
        build_chem=args.build_chem,
    )
    venv_status = _venv_is_ready(repo_dir) if repo_dir else (False, "repo not yet cloned")

    if not args.mcp:
        _print_status_table(
            repo_dir=repo_dir,
            repo_source=repo_source,
            venv_status=venv_status,
            addon_status=addon_status,
            tools=tools,
            best_py=best_py,
            data_dir=data_dir,
        )

    if data_dir and repo_dir and _is_subpath(data_dir, repo_dir):
        _log(
            "[WARN] --data-dir is inside the git repository! Keep private CSV/CIF/XRD files "
            "in an external folder so they are never committed accidentally."
        )
    if data_dir and not data_dir.is_dir():
        _log(f"[WARN] Private data directory does not exist yet: {data_dir}")

    if args.check:
        if repo_dir is None:
            _log(
                f"[HINT] Run without --check to auto-clone scifig-chemistry-charts into "
                f"{DEFAULT_TOOLS_DIR / 'scifig-chemistry-charts'}."
            )
        _log("[CHECK] Diagnostic completed cleanly (server not started).")
        return 0

    assert repo_dir is not None
    if args.no_venv:
        run_py = Path(best_py[2])
    else:
        try:
            run_py = _ensure_venv(repo_dir, best_py, use_uv=bool(tools.get("uv")))
        except RuntimeError as exc:
            _log(f"[ERROR] {exc}")
            return 1

    child_env = os.environ.copy()
    child_env["PYTHONUTF8"] = "1"
    child_env["SCIFIG_ASSETS"] = str(repo_dir / "assets")
    child_env.update(env_overrides)
    if data_dir and data_dir.is_dir():
        child_env["SCIFIG_DATA_DIR"] = str(data_dir)
        child_env["SCIFIG_WORKSPACE"] = str(data_dir)

    if args.mcp:
        if not (repo_dir / "scifig" / "mcp_server.py").is_file():
            _log("[ERROR] scifig/mcp_server.py not found. Update scifig-chemistry-charts to v2.3.0+ (--update).")
            return 1
        mcp_cmd = [str(run_py), "-X", "utf8", "-m", "scifig.mcp_server"]
        return subprocess.call(mcp_cmd, cwd=str(repo_dir), env=child_env)

    if args.agent_setup:
        setup_cmd = [
            str(run_py),
            "-X",
            "utf8",
            "-m",
            "scifig",
            "agent-setup",
            "--target",
            args.agent_target,
            "--repo-dir",
            str(repo_dir),
        ]
        if args.agent_write:
            setup_cmd.append("--write")
        return subprocess.call(setup_cmd, cwd=str(repo_dir), env=child_env)

    # Verify requested start tab is available; degrade gracefully if optional addon isn't ready
    route = START_ROUTES[args.start]
    if args.start == "structure" and addon_status["Chem Editor"]["state"] != "READY":
        _log("[INFO] Chem Editor is not built yet; opening main Chart tab instead. (Pass --build-chem to enable)")
        route = "/"
    elif args.start == "cages" and addon_status["Zeolite Cages"]["state"] != "READY":
        _log("[INFO] Zeolite Cages viewer is unavailable; opening main Chart tab instead.")
        route = "/"
    elif args.start == "diffax" and addon_status["DIFFaX Runner"]["state"] != "READY":
        _log("[INFO] DIFFaX Runner is not configured; opening main Chart tab instead.")
        route = "/"

    port = _find_free_port(args.host, args.port)
    base_url = f"http://{args.host}:{port}"
    target_url = f"{base_url}{route}"

    cmd = [
        str(run_py),
        "-X",
        "utf8",
        "-m",
        "scifig.workbench_server",
        "--host",
        args.host,
        "--port",
        str(port),
        "--no-open",
    ]
    if args.verbose:
        cmd.append("--verbose")

    _log(f"[LAUNCH] Starting SciFigStudio Workbench at {target_url}")
    _log("         Keep this window open while working in the browser. Press Ctrl+C to stop.")
    if not args.no_browser:
        threading.Thread(
            target=_open_browser_when_ready,
            args=(base_url, target_url),
            daemon=True,
        ).start()

    proc = subprocess.Popen(cmd, cwd=str(repo_dir), env=child_env)
    try:
        return proc.wait()
    except KeyboardInterrupt:
        _log("\n[STOP] Stopping SciFigStudio Workbench...")
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
