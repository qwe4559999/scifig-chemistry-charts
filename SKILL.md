---
name: scifig-chemistry-charts
description: End-to-end declarative scientific figure generation, paper reproduction, and interactive visual editing for chemistry, catalysis, spectroscopy, deconvolution, and microscopy data using SciFigStudio (scifig). Supports Mode 1 (Reference-Anchored Reproduction from vector PDF blueprints), Mode 2 (Blind Data-to-Figure Generation via blind_planner with automated QA repair), and Mode 3 (Interactive Human-AI GUI Workbench with live drag handles, local AI micro-edits, real-time QA guardrails, and bidirectional spec.json sync), plus direct ingestion of .spa, .VGD, .asc, .ras, .spc, Bruker TopSpin NMR, and SEM/TEM TIFFs without Origin COM dependency.
---

# SciFig Chemistry Charts (`scifig-chemistry-charts`)

Declarative scientific figure skill powered by `.` (`scifig`). Natively compatible with **Antigravity, DeepSeek Harness, Claude Code, Codex, and Cursor** (`SKILL.md` discovery), and bundles the complete `scifig` Python engine, 9 canonical chemistry chart workflows (`01_line-marker-eval` through `09_microscopy-montage`), vector-PDF-measured themes/palettes, raw instrument readers, automated visual/numerical QA gates, reference-free blind plotting, and the **Interactive Human-AI GUI Workbench** (`scifig-workbench`).

## 0. Quick Connect (3 Ways, `v2.3.0`) & Health Check

1. **One-Sentence Agent Prompt**:
   > `请安装 https://github.com/qwe4559999/scifig-chemistry-charts（pip install -e .），注册零依赖 MCP 服务 scifig-mcp 并加载 SKILL.md，完成后运行 scifig doctor 验证。`
2. **One-Command Zero-Dependency MCP (`scifig-mcp`, pure stdlib stdio JSON-RPC 2.0)**:
   ```bash
   pip install git+https://github.com/qwe4559999/scifig-chemistry-charts.git && scifig agent-setup
   claude mcp add scifig -- scifig-mcp     # Claude Code one-liner
   ```
   Repo-root `.mcp.json`: `{"mcpServers": {"scifig": {"command": "scifig-mcp", "args": []}}}`. Exposes **9 lean tools** (paths + QA JSON, no base64 bloat): `scifig_doctor`, `scifig_list_templates`, `scifig_probe_data`, `scifig_blind_plot`, `scifig_render_spec`, `scifig_qa_check`, `scifig_micro_edit`, `scifig_analyze_cages`, `scifig_diffax_status`.
3. **Standalone (No Agent Needed)**: Run `python scripts/lab_launcher.py` (or double-click `启动组内科研工作台.cmd`), `scifig workbench --start {chart,structure,diffax,cages}`, or `scifig blind`.

Always run Python with `-X utf8` from `.` (or via `scripts/run_scifig.py`):

```bash
python scripts/run_scifig.py doctor
python scripts/run_scifig.py templates
```

Confirm `assets_ok: true`, `font_times_found: true`, and all 9 chart templates (`01_`–`09_`) are listed. Set `SCIFIG_ASSETS` only if overriding `./assets`.

Headless addon JSON CLIs (zero npm deps): `node addons/zeolite-cages/analyze.cjs <cif/vasp> --period abc --json` and `node addons/chem-editor/cdxml-audit.mjs <file.cdxml> --json`.

---

## Mode 1: Reference-Anchored Reproduction

Use when reproducing an existing paper figure or matching a house PDF style 1:1.

1. **Extract reference PNGs & layout blueprints** from original vector PDFs:
   ```bash
   python scripts/run_scifig.py render-refs --pdf-dir <pdf_dir> --out outputs/compare/_refs
   python scripts/run_scifig.py extract-blueprints --pdf-dir <pdf_dir> --out outputs/compare/_blueprints
   ```
2. **Ingest & inspect data** (never guess file internals; see `references/instrument-formats.md`):
   ```bash
   python scripts/run_scifig.py probe <data_dir> --out inventory.json
   python scripts/run_scifig.py read <instrument_file> --json
   ```
3. **Select chart workflow & scaffold spec** (see `references/chart-type-workflows.md`):
   ```bash
   python scripts/run_scifig.py new 04_deconv-peak-fit specs/my_fig.json
   ```
   - Anchor `figure.width_in`, `figure.height_in`, panel `rect`, `theme` (`origin-times-bold` or scaled large-panel sizes), and `palette` (`publication-pastel`) to `_blueprints/<Fig>.json`.
   - Write all smoothing/baseline transforms explicitly in `ops` (never silently alter data).
   - Keep source table values intact when source-vs-figure conflicts exist; record discrepancies in notes/provenance.
4. **Validate, render, QA, and compare**:
   ```bash
   python scripts/run_scifig.py validate specs/my_fig.json
   python scripts/run_scifig.py render specs/my_fig.json -o outputs/main --name FigX
   python scripts/run_scifig.py qa specs/my_fig.json --png outputs/main/FigX.png --ref outputs/compare/_refs/FigX.png
   python scripts/run_scifig.py compare FigX outputs/main/FigX.png -o outputs/compare/FigX_compare.png
   ```
5. **Visual inspection gate**: Open both `FigX.png` and `FigX_compare.png` directly and verify against `references/style-and-qa-rules.md`.

---

## Mode 2: Blind Data-to-Figure Generation (No Reference)

Use when given ONLY raw/tidy data without a reference PDF/image.

**Inputs required:**
1. Raw or tidy data path(s) (`.csv`, `.xlsx`, `.txt`, `.spa`, `.VGD`, `.asc`, `.ras`, Bruker NMR, `.tif`)
2. Chart type ID from `assets/charts/` (`01_line-marker-eval` .. `09_microscopy-montage`)
3. Theme (`origin-times-bold`, `journal-nature-arial`, or `journal-acs-serif`)
4. Basic caption / axis title metadata

**Execution (`scifig.blind_planner`):**
```bash
python -X utf8 -m scifig.blind_planner --data <path> --chart 01_line-marker-eval --theme journal-nature-arial --caption "NH3-SCR performance" -o outputs/blind_eval --name Fig1_blind
```
Or via wrapper:
```bash
python scripts/run_scifig.py blind --data <path> --chart 01_line-marker-eval --theme journal-nature-arial --caption "NH3-SCR performance" -o outputs/blind_eval --name Fig1_blind
```

**Automated pipeline inside `blind_planner`:**
- Inspects columns/headers (strips Origin escapes like `Catalyst-A`) and maps semantic data slots (`x`, `y_obs`, `y_fit`, `components`, `series`).
- Infers physical axis bounds & direction: `[0, 102]` for `%` conversion/selectivity, reverse x for IR/DRIFTS/NMR/XPS, bimodal silent-window detection (`3300–1800 cm^-1`) for DRIFTS broken axes, robust IQR stacking offsets, and sparsest-corner legend placement.
- Generates declarative `spec.json`, renders via `scifig`, runs `scifig qa`, and performs up to **3 auto-repair iterations** (relocating colliding legends, expanding clipped margins/ylims, staggering crowded peak labels, scaling flat DRIFTS stacks).

---

## Mode 3: Interactive Human-AI GUI Workbench

Use after Mode 1 or Mode 2 (or standalone with built-in synthetic demos) when the user wants WYSIWYG mouse dragging, local AI micro-edits, live QA collision guardrails, and bidirectional `spec.json` synchronization.

**Launch commands:**
```bash
python scripts/run_scifig.py workbench --port 8765
# Or directly when installed via pip (supports --start {chart,structure,diffax,cages}):
scifig-workbench --port 8765
# One-click group launcher (auto-venv, addon discovery, --data-dir external mounting):
python scripts/lab_launcher.py   # or double-click 启动组内科研工作台.cmd
```

**Core workbench capabilities (`v2.3.0`):**
- **Modular White-Canvas Direct Editing (`scifig/editing.py`)**: Click and edit curves, axes, ticks, peak labels, `vline`/`hline`, arrows, fills, subpanels, insets, and montage tiles directly on canvas; drag-linked curve/label repositioning; 60-step Undo/Redo; collapsible sidebars; coordinates write back to `spec.json`.
- **Unified Powder XRD Recipe (`scifig/powder.py`)**: Stacked powder spectra use **one common display scale** (`common_scale = 1 / max(all)`) + equal vertical offsets (preserving relative intensities—no per-trace self-normalization), while experimental overlays are explicitly window-normalized shape comparisons.
- **Optional Addon Router (`scifig/desktop.py`) & Security Hardening**: Same-origin checks, 16 MB POST limit, `is_relative_to()` static path guard, and graceful discovery of optional `addons/` (`chem-editor`, `zeolite-cages`, `diffax-runner`) or `SCIFIG_CHEM_DIST` / `SCIFIG_CAGES_HTML` / `SCIFIG_DIFFAX_DIR` / `SCIFIG_DATA_DIR` env vars.
- **Local AI Micro-Editing Bar**: Execute bilingual offline NLU commands (e.g., `"补充 724 nm 峰标"`, `"上移顶层曲线 0.04"`, `"图例移至左上角"`, `"切换 Nature Arial 主题"`, `"自动修复 QA 碰撞"`) or optional OpenAI-compatible LLM (`SCIFIG_LLM_API_KEY`, `SCIFIG_LLM_BASE_URL=https://api.deepseek.com/v1`, `SCIFIG_LLM_MODEL=deepseek-chat`; runs 100% offline deterministic NLU when unset).
- **Strict QA Guardrail & Journal Preflight**: Enforces `strict_pass` (0 text overlaps, 0 out-of-bounds, 0 legend-data occlusions) with one-click Auto-Fix, checks column width / 600 DPI / min font `>= 6.0 pt`, and exports `SVG`, `PDF`, `600 DPI PNG`, `spec.json`, and SHA-256 `provenance` (including `display_transforms` and `powder` metadata).
- **Headless HTTP API for External Agent Harnesses**: Pass `--no-open --port 8765` (`scifig-workbench --no-open --port 8765`) to run as a local microservice exposing `GET /openapi.json`, `GET /api/diffax/jobs`, `POST /api/blind`, `POST /api/render` (supports `include_image: false`), `POST /api/ai-command`, `POST /api/auto-fix`, and `POST /api/export`. Use `SCIFIG_TRUSTED_HOSTS` when calling from Docker or IPv6 agents.

---

## 9 Canonical Chemistry Chart Types

See `references/chart-type-workflows.md` for full slot contracts and pitfalls:
- `01_line-marker-eval` — Catalytic evaluation (`Fig1`, `FigS1`–`FigS4`)
- `02_stacked-spectra` — Stacked XRD / ²⁷Al NMR (`Fig2A`, `Fig2C`)
- `03_isotherm-psd` — N₂ adsorption-desorption & `dV/dlog(W)` PSD (`Fig2B`, `FigS6`)
- `04_deconv-peak-fit` — Seamless `hspace=0` stacked deconvolution (`Fig2D`, `Fig4A`, `Fig5B`)
- `05_stacked-bar-comp` — 100% gradient stacked composition bar (`Fig4B`)
- `06_single-multi-spectrum` — Unstacked multi-curve EPR / UV-Vis + annotations (`Fig5A`, `FigS7`)
- `07_drifts-broken-stack` — In situ DRIFTS broken/unbroken stacks (`Fig6`, `FigS9`–`FigS12`)
- `08_xps-reverse-deconv` — XPS reverse-binding-energy deconvolution (`FigS8`)
- `09_microscopy-montage` — TEM/HAADF/EDS & SEM raster montage (`Fig3`, `FigS5`)

## Reference Files
- `references/chart-type-workflows.md` — Slot contracts, preprocessing rules, and pitfalls for all 9 chart types.
- `references/style-and-qa-rules.md` — Measured PDF font/stroke/color baselines (standard, wide 1×3, large single-panel) and QA gate criteria.
- `references/instrument-formats.md` — Binary/text specs for `.spa`, `.VGD`, `.asc`, `.ras`, `.spc`, Bruker TopSpin, `.tif`, and proprietary boundaries (`.vgp`, `.raw`).
- `scripts/run_scifig.py` — Cross-platform UTF-8 wrapper invoking `scifig` CLI, `scifig.blind_planner`, and `scifig workbench`.
