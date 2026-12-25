# Zeolite Cage & Ring Locator (`zeolite-cages`)

Zero-dependency JavaScript + Python toolkit for deterministic SOD truncated-octahedron cage recognition, chordless 4R/6R ring extraction, optional Pt–O attribution, and opposite-oxygen aperture distance checks on orthogonal `P 1` CIF or POSCAR/VASP frameworks.

## Quick Start

Requires Node.js (v18+) and optionally Python 3.10+ for independent cross-checks.

```bash
# 1. Run full regression suite on the bundled public IZA 3D SOD sample (test-sod.vasp)
node addons/zeolite-cages/check.cjs

# 2. Build the offline interactive HTML viewer (outputs dist/sod-viewer.html)
node addons/zeolite-cages/build.cjs

# 3. Build for a custom orthogonal P1 nanosheet (ab-periodic) and export CSV + cage CIFs
node addons/zeolite-cages/build.cjs --input path/to/model.cif --period ab --export-dir ./out

# 4. Independently cross-check exported opposite-O distances in Python
python addons/zeolite-cages/ring_check.py --input path/to/model.cif --spans-csv ./out/model-环口量距.csv
```

## Headless CLI / Agent Usage

```bash
node addons/zeolite-cages/analyze.cjs addons/zeolite-cages/test-sod.vasp --period abc --json
```

## Notes
- Only explicit orthogonal `P 1` frameworks (pure-silica `Si`/`O` plus optional `Pt`, `C`, `H`, `N`, `Cl`) are accepted; unexpanded space groups, non-orthogonal cells, and partial occupancies are rejected.
- `dist/sod-viewer.html` is excluded from git via `.gitignore` and generated locally on demand.
