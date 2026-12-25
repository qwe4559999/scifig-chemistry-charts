# DIFFaX Powder Runner (`diffax-runner`)

Optional local Fortran powder-diffraction adapter for SciFigStudio. It wraps a headless powder-only front end (`source/powder.f90`, `source/itq_kernel.f`) with validated asynchronous job execution (`jobs.py`), shared publication plotting (`figure.py` → `scifig.powder`), and peak-window comparison (`compare.py`).

## Important Notice — Upstream DIFFaX 1.812 Is NOT Bundled

`DIFFaX.f`, `DIFFaX.inc`, `DIFFaX.par`, and `data.sfc` are **not distributed in this repository** because DIFFaX v1.812 carries copyright by Michael M. J. Treacy and Michael W. Deem without an open-source redistribution license, and `data.sfc` is adapted from *International Tables for X-ray Crystallography, Vol. IV*.

## Setup (User-Supplied Upstream Source)

1. Install **GNU Fortran (`gfortran`)** and ensure `gfortran` is on your `PATH`.
2. Obtain upstream **DIFFaX v1.812** from the official DIFFaX distribution maintained by Prof. Michael M. J. Treacy (Arizona State University):
   - Official page: <https://www.public.asu.edu/~mtreacy/DIFFaX.html>
3. Copy the four upstream files into `addons/diffax-runner/source/`:
   - `addons/diffax-runner/source/DIFFaX.f`
   - `addons/diffax-runner/source/DIFFaX.inc`
   - `addons/diffax-runner/source/DIFFaX.par`
   - `addons/diffax-runner/source/data.sfc`
4. Place your two-layer DIFFaX structure template `.dat` file in `addons/diffax-runner/examples/50.dat` (and optional experimental two-column `.TXT` XRD scans in `addons/diffax-runner/experiments/`).

All upstream files, local runs (`workbench_runs/`), and experimental scans (`experiments/`) are excluded via `.gitignore` so they are never accidentally committed.

## Usage

- **Interactive workbench**: Launch SciFigStudio with the DIFFaX module enabled; `jobs.options()` automatically detects `gfortran` and `source/DIFFaX.f` and shows a friendly setup hint if either is missing.
- **Batch plotting**:
  ```bash
  python addons/diffax-runner/figure.py path/to/run_dir
  ```
- **Peak window comparison**:
  ```bash
  python addons/diffax-runner/compare.py --patterns path/to/patterns.csv --experiments path/to/experiments_dir
  ```
