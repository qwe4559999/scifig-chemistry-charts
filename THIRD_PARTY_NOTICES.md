# Third-Party Notices

`scifig-chemistry-charts` itself is released under the MIT License (`LICENSE`).
When you optionally build or enable the companion modules under `addons/`, the following third-party software notices apply:

## 1. EPAM Ketcher (`addons/chem-editor`)
- **Packages**: `ketcher-core`, `ketcher-react`, `ketcher-standalone`, `ketcher-macromolecules` (`v3.21.0`, bundled Indigo WASM)
- **License**: Apache License, Version 2.0 (<https://www.apache.org/licenses/LICENSE-2.0>)
- **Upstream**: <https://github.com/epam/ketcher>
- **Distribution**: Installed locally via `npm` from `addons/chem-editor/package-lock.json`; neither `node_modules/` nor `dist/` is committed to this repository.

## 2. React & Vite (`addons/chem-editor`)
- **Packages**: `react` (`18.3.1`), `react-dom` (`18.3.1`), `vite` (`8.4.6`), `buffer`, `events`
- **License**: MIT License

## 3. DIFFaX v1.812 (`addons/diffax-runner` — NOT BUNDLED)
- **Upstream Software**: DIFFaX v1.812 (`DIFFaX.f`, `DIFFaX.inc`, `DIFFaX.par`, `data.sfc`)
- **Copyright**: Copyright 1987–2002 Michael M. J. Treacy and Michael W. Deem (`data.sfc` adapted from *International Tables for X-ray Crystallography, Vol. IV*, 1974).
- **Status**: **NOT bundled or redistributed in this repository** due to the absence of an open-source redistribution license. Users who wish to run `addons/diffax-runner` must obtain DIFFaX v1.812 directly from the upstream distribution (<https://www.public.asu.edu/~mtreacy/DIFFaX.html>) and place those files locally in `addons/diffax-runner/source/` (excluded by `.gitignore`).

## 4. Zeolite Cage & Ring Locator (`addons/zeolite-cages`)
- Pure JavaScript (`sod.js`, `exports.js`, `app.js`, `build.cjs`, `check.cjs`) and Python stdlib (`ring_check.py`) with **zero external runtime dependencies**.
- Default sample `test-sod.vasp` is a synthetic orthogonal 3D sodalite (`SOD`) unit cell based on public IZA framework geometry.
