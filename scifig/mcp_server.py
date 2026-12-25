"""Zero-dependency Model Context Protocol (MCP) stdio server for SciFigStudio.

Implements JSON-RPC 2.0 over stdio using 100% Python standard library so any
AI agent host (Antigravity, Claude Code, Codex, Cursor, Gemini CLI) can call
SciFigStudio tools with zero extra package installations.

Supports both newline-delimited JSON and Content-Length header framing.
Never emits raw base64 PNG blobs into LLM text context—returns structured JSON,
file paths, and QA metrics instead.
"""
from __future__ import annotations

import contextlib
import io
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from . import __version__

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PROTOCOL_VERSION = "2024-11-05"

TOOLS: list[dict[str, Any]] = [
    {
        "name": "scifig_doctor",
        "description": "Check SciFigStudio environment health, version, fonts, built-in templates, and optional addon availability.",
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_list_templates",
        "description": "List available chemistry chart templates (01-09), journal themes, and color palettes.",
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_probe_data",
        "description": "Inspect a raw data file (CSV/TSV/XLSX/instrument file) for columns, row count, and small head preview, or inventory a directory.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Path to a data file or directory."},
                "max_rows": {"type": "integer", "default": 5, "minimum": 1, "maximum": 20},
            },
            "required": ["path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_blind_plot",
        "description": "Automatically plan, render (PNG/SVG/PDF), and QA-repair a publication chart directly from raw data files without a reference image.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "data": {
                    "oneOf": [
                        {"type": "string"},
                        {"type": "array", "items": {"type": "string"}},
                    ],
                    "description": "Path or list of paths to raw/tidy data files.",
                },
                "chart": {
                    "type": "string",
                    "description": "Chart asset ID (e.g. 01_line-marker-eval, 02_stacked-spectra, 06_single-multi-spectrum).",
                },
                "outdir": {"type": "string", "description": "Output directory for spec and rendered figures."},
                "name": {"type": "string", "description": "Output figure base filename (without extension)."},
                "theme": {"type": "string", "default": "origin-times-bold"},
                "palette": {"type": "string"},
                "caption": {"type": "string", "default": ""},
                "max_repairs": {"type": "integer", "default": 3, "minimum": 0, "maximum": 5},
            },
            "required": ["data", "chart", "outdir", "name"],
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_render_spec",
        "description": "Render a declarative SciFigStudio spec.json to PNG/SVG/PDF + provenance JSON and return file paths and optional QA summary.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "spec_path": {"type": "string", "description": "Path to declarative spec JSON file."},
                "outdir": {"type": "string", "description": "Output directory (defaults to spec parent directory)."},
                "formats": {
                    "type": "array",
                    "items": {"type": "string", "enum": ["png", "svg", "pdf"]},
                    "default": ["png", "svg", "pdf"],
                },
                "dpi": {"type": "integer"},
                "name": {"type": "string"},
                "run_qa": {"type": "boolean", "default": True},
            },
            "required": ["spec_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_qa_check",
        "description": "Run strict visual and numerical QA checks (text overlaps, clipping, legend-data occlusion) on a spec.json, with optional deterministic auto-fix.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "spec_path": {"type": "string", "description": "Path to spec JSON file."},
                "png_path": {"type": "string", "description": "Optional pre-rendered PNG path."},
                "ref_path": {"type": "string", "description": "Optional reference PNG path for comparison."},
                "auto_fix": {"type": "boolean", "default": False, "description": "Run deterministic auto-fix if QA fails."},
                "out_spec_path": {"type": "string", "description": "Optional output path for auto-fixed spec JSON."},
            },
            "required": ["spec_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_micro_edit",
        "description": "Apply a bilingual natural-language micro-edit instruction (e.g. '图例移至左上角', '切换 Nature Arial 主题') to a spec.json via offline NLU or configured LLM.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "spec_path": {"type": "string", "description": "Path to input spec JSON file."},
                "instruction": {"type": "string", "description": "Bilingual micro-edit instruction."},
                "out_spec_path": {"type": "string", "description": "Optional path to save the updated spec JSON."},
                "selected": {"type": "string", "description": "Optional selected handle ID (e.g. p0:plot:0)."},
            },
            "required": ["spec_path", "instruction"],
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_analyze_cages",
        "description": "Run deterministic zeolite SOD cage and 4R/6R ring topology analysis via addons/zeolite-cages/analyze.cjs on an orthogonal P1 CIF or VASP file.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "input_path": {"type": "string", "description": "Path to orthogonal P1 .cif or .vasp file."},
                "period": {"type": "string", "enum": ["ab", "abc"], "default": "abc"},
                "cutoff": {"type": "number", "default": 1.90, "minimum": 1.2, "maximum": 2.6},
            },
            "required": ["input_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "scifig_diffax_status",
        "description": "Inspect optional DIFFaX powder simulation addon readiness (gfortran compiler, user-provided upstream DIFFaX 1.812 source, setup guidance).",
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
]


def _tool_doctor(_args: dict[str, Any]) -> dict[str, Any]:
    import matplotlib
    from matplotlib import font_manager
    from . import desktop, theme as theme_mod

    try:
        import pymupdf
        pymupdf_ver: str | None = pymupdf.__version__
    except ImportError:
        pymupdf_ver = None

    a_root = theme_mod.assets_root()
    names = {f.name for f in font_manager.fontManager.ttflist}
    return {
        "ok": True,
        "version": __version__,
        "python": sys.version.split()[0],
        "matplotlib": matplotlib.__version__,
        "pymupdf": pymupdf_ver,
        "assets_root": str(a_root),
        "assets_ok": a_root.exists(),
        "themes": sorted(p.stem for p in (a_root / "themes").glob("*.json")) if a_root.exists() else [],
        "palettes": sorted(p.stem for p in (a_root / "palettes").glob("*.json")) if a_root.exists() else [],
        "charts": sorted(p.parent.name for p in (a_root / "charts").glob("*/chart.json")) if a_root.exists() else [],
        "font_times_found": "Times New Roman" in names,
        "font_arial_found": "Arial" in names,
        "addons": desktop.capabilities(),
    }


def _tool_list_templates(_args: dict[str, Any]) -> dict[str, Any]:
    from . import blind_planner, theme as theme_mod

    base = theme_mod.assets_root()
    charts = []
    for p in sorted((base / "charts").glob("*/chart.json")):
        c = json.loads(p.read_text(encoding="utf-8"))
        cid = c.get("id", p.parent.name)
        charts.append({
            "id": cid,
            "name": c.get("name", p.parent.name),
            "when": str(c.get("when", ""))[:120],
            "blind_supported": cid in blind_planner.PLANNERS,
        })
    return {
        "ok": True,
        "themes": sorted(p.stem for p in (base / "themes").glob("*.json")),
        "palettes": sorted(p.stem for p in (base / "palettes").glob("*.json")),
        "charts": charts,
    }


def _tool_probe_data(args: dict[str, Any]) -> dict[str, Any]:
    from . import cli as cli_mod, readers

    target = Path(args["path"]).expanduser().resolve()
    if not target.exists():
        raise FileNotFoundError(f"Path not found: {args['path']}")
    max_rows = max(1, min(int(args.get("max_rows", 5)), 20))
    if target.is_dir():
        seen: dict[str, dict[str, Any]] = {}
        for p in target.rglob("*"):
            if not p.is_file():
                continue
            ext = p.suffix if p.suffix else "(none)"
            key = ext.lower()
            e = seen.setdefault(key, {"ext": ext, "count": 0, "bytes": 0, "samples": []})
            e["count"] += 1
            e["bytes"] += p.stat().st_size
            if len(e["samples"]) < 3:
                e["samples"].append(str(p.relative_to(target)))
        entries = []
        for k, e in sorted(seen.items(), key=lambda kv: -kv[1]["count"]):
            info = cli_mod.PROBE.get(k) or ("unknown", "")
            entries.append({
                "ext": e["ext"],
                "count": e["count"],
                "MB": round(e["bytes"] / 1048576, 2),
                "kind": info[0],
                "reader": info[1],
                "samples": e["samples"],
            })
        return {"ok": True, "kind": "directory", "path": str(target), "entries": entries}

    df = readers.load_any(str(target))
    cols = [str(c) for c in df.columns[:30]]
    preview = []
    for _, row in df.iloc[:max_rows, :30].iterrows():
        rec = {}
        for c in df.columns[:30]:
            v = row[c]
            try:
                v = v.item() if hasattr(v, "item") else v
            except Exception:
                pass
            if isinstance(v, float) and (v != v):
                v = None
            rec[str(c)] = v
        preview.append(rec)
    return {
        "ok": True,
        "kind": "file",
        "path": str(target),
        "rows": int(df.shape[0]),
        "cols": cols,
        "attrs": {str(k): str(v) for k, v in (df.attrs or {}).items()},
        "preview": preview,
    }


def _tool_blind_plot(args: dict[str, Any]) -> dict[str, Any]:
    from . import blind_planner

    data = args["data"]
    data_list = [data] if isinstance(data, str) else list(data)
    res = blind_planner.plan_and_render(
        data_list,
        args["chart"],
        args["outdir"],
        args["name"],
        theme=args.get("theme", "origin-times-bold"),
        caption=args.get("caption", ""),
        palette=args.get("palette"),
        max_repairs=int(args.get("max_repairs", 3)),
    )
    out = Path(args["outdir"]).resolve()
    name = args["name"]
    return {
        "ok": True,
        "spec_path": res["spec_path"],
        "png_path": res["png_path"],
        "svg_path": str(out / f"{name}.svg"),
        "pdf_path": str(out / f"{name}.pdf"),
        "iterations_run": res["iterations_run"],
        "final_qa": res["final_qa"],
    }


def _tool_render_spec(args: dict[str, Any]) -> dict[str, Any]:
    from . import engine, qa as qa_mod

    sp = Path(args["spec_path"]).expanduser().resolve()
    if not sp.is_file():
        raise FileNotFoundError(f"Spec not found: {args['spec_path']}")
    fmts = tuple(args.get("formats") or ["png", "svg", "pdf"])
    meta = engine.render(
        str(sp),
        outdir=args.get("outdir"),
        formats=fmts,
        dpi=args.get("dpi"),
        name=args.get("name"),
    )
    outputs = meta.get("outputs", [])
    prov_path = str(Path(outputs[0]).with_suffix(".provenance.json")) if outputs else None
    qa_summary = None
    if args.get("run_qa", True):
        png_out = next((o for o in outputs if o.lower().endswith(".png")), None)
        qa_summary = qa_mod.run_qa(sp, rendered_png=png_out)
    return {
        "ok": True,
        "outputs": outputs,
        "provenance_path": prov_path,
        "qa": qa_summary,
    }


def _tool_qa_check(args: dict[str, Any]) -> dict[str, Any]:
    from . import engine, qa as qa_mod, workbench_bridge as bridge

    sp = Path(args["spec_path"]).expanduser().resolve()
    if not sp.is_file():
        raise FileNotFoundError(f"Spec not found: {args['spec_path']}")
    rep = qa_mod.run_qa(sp, rendered_png=args.get("png_path"), ref_png=args.get("ref_path"))
    strict_pass = bool(
        rep.get("pass")
        and rep.get("legend_data_overlap_count", 0) == 0
        and rep.get("out_of_bounds_count", 0) == 0
    )
    result: dict[str, Any] = {
        "ok": True,
        "spec_path": str(sp),
        "pass": bool(rep.get("pass")),
        "strict_pass": strict_pass,
        "text_overlap_count": rep.get("text_overlap_count", 0),
        "out_of_bounds_count": rep.get("out_of_bounds_count", 0),
        "legend_data_overlap_count": rep.get("legend_data_overlap_count", 0),
        "errors": rep.get("errors", []),
        "warnings": rep.get("warnings", []),
    }
    if args.get("auto_fix") and not strict_pass:
        raw = engine.load_spec(str(sp))
        fixed, actions, diff_lines = bridge.auto_fix_qa(raw, spec_id=str(sp))
        out_p = Path(args["out_spec_path"]).expanduser().resolve() if args.get("out_spec_path") else sp.with_name(sp.stem + "_fixed.json")
        out_p.write_text(json.dumps(fixed, ensure_ascii=False, indent=1), encoding="utf-8")
        fixed_state = bridge.render_state(fixed, spec_id=str(out_p))
        result["auto_fix_actions"] = actions
        result["diff_lines"] = diff_lines
        result["fixed_spec_path"] = str(out_p)
        result["post_fix_qa"] = fixed_state.get("qa")
    return result


def _tool_micro_edit(args: dict[str, Any]) -> dict[str, Any]:
    from . import engine, workbench_bridge as bridge

    sp = Path(args["spec_path"]).expanduser().resolve()
    if not sp.is_file():
        raise FileNotFoundError(f"Spec not found: {args['spec_path']}")
    raw = engine.load_spec(str(sp))
    res = bridge.apply_ai_command(
        raw,
        instruction=args["instruction"],
        selected=args.get("selected"),
        spec_id=str(sp),
    )
    updated = res.get("spec") or raw
    saved_path = None
    if res.get("ok") and args.get("out_spec_path"):
        out_p = Path(args["out_spec_path"]).expanduser().resolve()
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(updated, ensure_ascii=False, indent=1), encoding="utf-8")
        saved_path = str(out_p)
    state = bridge.render_state(updated, spec_id=str(sp))
    return {
        "ok": bool(res.get("ok")),
        "summary": res.get("summary", ""),
        "engine_mode": res.get("engine_mode", "local_nlu"),
        "patch_ops": res.get("patch_ops", []),
        "diff_lines": res.get("diff_lines", []),
        "out_spec_path": saved_path,
        "qa": state.get("qa"),
    }


def _tool_analyze_cages(args: dict[str, Any]) -> dict[str, Any]:
    node = shutil.which("node")
    if not node:
        return {"ok": False, "error": "Node.js ('node') was not found on PATH."}
    script = REPO_ROOT / "addons" / "zeolite-cages" / "analyze.cjs"
    if not script.is_file():
        return {"ok": False, "error": f"Zeolite cage analyzer script not found: {script}"}
    inp = Path(args["input_path"]).expanduser().resolve()
    if not inp.is_file():
        return {"ok": False, "error": f"Input structure file not found: {args['input_path']}"}
    period = str(args.get("period", "abc"))
    cutoff = str(float(args.get("cutoff", 1.90)))
    proc = subprocess.run(
        [node, str(script), str(inp), "--period", period, "--cutoff", cutoff, "--json"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=60,
    )
    stdout = (proc.stdout or "").strip()
    if stdout:
        try:
            parsed = json.loads(stdout)
            if isinstance(parsed, dict):
                parsed.setdefault("ok", proc.returncode == 0)
                return parsed
        except json.JSONDecodeError:
            pass
    return {
        "ok": proc.returncode == 0,
        "returncode": proc.returncode,
        "stdout": stdout[:2000],
        "stderr": (proc.stderr or "").strip()[:2000],
    }


def _tool_diffax_status(_args: dict[str, Any]) -> dict[str, Any]:
    from . import desktop

    j = desktop.get_jobs()
    if j is None:
        return {
            "ok": True,
            "available": False,
            "source_ready": False,
            "hint": "Optional DIFFaX runner addon not found. Install or set SCIFIG_DIFFAX_DIR and place user-obtained DIFFaX 1.812 sources into addons/diffax-runner/source/.",
        }
    return {"ok": True, **j.options()}


_DISPATCH = {
    "scifig_doctor": _tool_doctor,
    "scifig_list_templates": _tool_list_templates,
    "scifig_probe_data": _tool_probe_data,
    "scifig_blind_plot": _tool_blind_plot,
    "scifig_render_spec": _tool_render_spec,
    "scifig_qa_check": _tool_qa_check,
    "scifig_micro_edit": _tool_micro_edit,
    "scifig_analyze_cages": _tool_analyze_cages,
    "scifig_diffax_status": _tool_diffax_status,
}


def dispatch_tool(name: str, arguments: dict[str, Any] | None = None) -> tuple[dict[str, Any], bool]:
    fn = _DISPATCH.get(name)
    if fn is None:
        return {"ok": False, "error": f"Unknown tool: {name}"}, True
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            res = fn(arguments or {})
        return res, not bool(res.get("ok", True))
    except Exception as exc:
        return {"ok": False, "error": str(exc), "tool": name}, True


def handle_message(msg: dict[str, Any]) -> dict[str, Any] | None:
    method = msg.get("method")
    req_id = msg.get("id")
    params = msg.get("params") or {}

    # Notifications have no id and require no response
    if req_id is None:
        return None

    if method == "initialize":
        client_ver = params.get("protocolVersion")
        proto = client_ver if isinstance(client_ver, str) and client_ver else DEFAULT_PROTOCOL_VERSION
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": proto,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "scifig", "version": __version__},
            },
        }

    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}

    if method == "tools/call":
        name = params.get("name", "")
        arguments = params.get("arguments") or {}
        payload, is_error = dispatch_tool(str(name), arguments if isinstance(arguments, dict) else {})
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False)}],
                "isError": is_error,
            },
        }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def _read_message(stream) -> tuple[dict[str, Any] | None, str]:
    """Read one JSON-RPC message supporting both Content-Length framing and newline-delimited JSON."""
    while True:
        line = stream.readline()
        if not line:
            return None, "line"
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.lower().startswith(b"content-length:"):
            length = int(stripped.split(b":", 1)[1].strip())
            # Consume remaining headers until blank line
            while True:
                hdr = stream.readline()
                if not hdr or hdr in (b"\r\n", b"\n"):
                    break
            body = stream.read(length)
            if not body:
                return None, "header"
            return json.loads(body.decode("utf-8")), "header"
        return json.loads(stripped.decode("utf-8")), "line"


def _write_message(stream, msg: dict[str, Any], framing: str) -> None:
    raw = json.dumps(msg, ensure_ascii=False).encode("utf-8")
    if framing == "header":
        stream.write(f"Content-Length: {len(raw)}\r\n\r\n".encode("ascii"))
        stream.write(raw)
    else:
        stream.write(raw + b"\n")
    stream.flush()


def serve_stdio(in_stream=None, out_stream=None) -> int:
    inp = in_stream if in_stream is not None else sys.stdin.buffer
    out = out_stream if out_stream is not None else sys.stdout.buffer
    while True:
        try:
            msg, framing = _read_message(inp)
        except json.JSONDecodeError as exc:
            _write_message(
                out,
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": f"Parse error: {exc}"}},
                "line",
            )
            continue
        if msg is None:
            return 0
        resp = handle_message(msg)
        if resp is not None:
            _write_message(out, resp, framing)


def main(argv: list[str] | None = None) -> int:
    if argv is None:
        argv = sys.argv[1:]
    if any(a in ("-h", "--help") for a in argv):
        print(
            f"scifig-mcp {__version__}: Zero-dependency stdio MCP server exposing {len(TOOLS)} SciFigStudio tools.\n"
            "Connect via MCP client (e.g. `claude mcp add scifig -- scifig-mcp` or `.mcp.json`)."
        )
        return 0
    return serve_stdio()


if __name__ == "__main__":
    raise SystemExit(main())
