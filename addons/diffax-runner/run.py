"""Build and run a powder-only DIFFaX front end for user-supplied DIFFaX 1.812 sources."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from decimal import Decimal
from pathlib import Path
import argparse
import csv
import hashlib
import json
import math
import re
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'source'
UPSTREAM_FILES = ('DIFFaX.f', 'DIFFaX.inc', 'DIFFaX.par', 'data.sfc')
BASE = (
    sorted((ROOT / 'examples').glob('*.dat'), key=lambda p: int(p.stem))
    if (ROOT / 'examples').is_dir()
    else []
)


def missing_upstream() -> list[str]:
    return [name for name in UPSTREAM_FILES if not (SRC / name).is_file()]


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build(base: Path) -> Path:
    missing = missing_upstream()
    if missing:
        raise FileNotFoundError(
            'Missing upstream DIFFaX 1.812 files in addons/diffax-runner/source/: '
            + ', '.join(missing)
            + '. See addons/diffax-runner/README.md for setup instructions.'
        )
    # Keep all original copyright headers, block data and procedures. Only the menu main program is removed.
    raw = (SRC / 'DIFFaX.f').read_bytes()
    m = re.search(rb'(?im)^      program +diffax[ \t]*\r?\n.*?^      end[ \t]*\r?\n', raw, flags=re.S)
    if not m or b'block data' not in raw[m.end():].lower():
        raise ValueError('Unrecognized DIFFaX.f source structure')
    (base / 'kernel.f').write_bytes(raw[:m.start()] + raw[m.end():])
    for name in ('DIFFaX.inc', 'DIFFaX.par', 'itq_kernel.f', 'powder.f90'):
        shutil.copyfile(SRC / name, base / name)
    subprocess.run(
        ['gfortran', '-O2', '-std=legacy', '-fno-automatic', '-c', 'kernel.f', 'itq_kernel.f'],
        cwd=base,
        check=True,
    )
    subprocess.run(
        ['gfortran', '-O2', '-std=f2008', '-Wall', '-fcheck=all', 'powder.f90', 'kernel.o', 'itq_kernel.o', '-o', 'powder.exe'],
        cwd=base,
        check=True,
    )
    return base / 'powder.exe'


def transitions(text: str) -> Decimal:
    block = text.split('TRANSITIONS')[-1].split('END')[0]
    a = [Decimal(line.split()[0]) for line in block.splitlines() if re.match(r'^\s*\d', line)]
    if len(a) != 4 or a != [a[0], 1 - a[0], 1 - a[0], a[0]] or not 0 < a[0] < 1:
        raise ValueError('Expected symmetric two-layer transition probabilities')
    return a[0]


def extra(p: Decimal, template_path: Path | None = None) -> str:
    tpl = template_path or (ROOT / 'examples' / '50.dat')
    if not tpl.is_file():
        raise FileNotFoundError(
            f'Missing structure template {tpl}. Place your two-layer .dat template at examples/50.dat.'
        )
    template = tpl.read_text(encoding='ascii')
    top, block = template.split('TRANSITIONS')
    it = iter([p, 1 - p, 1 - p, p])
    block = re.sub(r'(?m)^([ \t]*)0\.50(?=[ \t])', lambda m: m[1] + format(next(it), '.2f'), block)
    s = top.replace('ITQ-17 50%', f'generated p={p}') + 'TRANSITIONS' + block
    if transitions(s) != p:
        raise ValueError('Template mismatch')
    return s


def run_one(item, exe: Path, out: Path, scan=None, cancel=None):
    name, txt, ref = item
    d = out / name
    d.mkdir()
    p = transitions(txt)
    dat = d / 'itq.dat'
    dat.write_bytes(txt.encode('ascii'))
    shutil.copyfile(SRC / 'data.sfc', d / 'data.sfc')
    low, high, step = scan or (4, 40, 0.02)
    if scan:
        (d / 'scan.dif').write_text(f'{low:g} {high:g} {step:g}\n', encoding='ascii')
    with (d / 'run.log').open('wb') as log:
        with subprocess.Popen(
            [str(exe), 'itq.dat'],
            cwd=d,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        ) as proc:
            end = time.monotonic() + 150
            while proc.poll() is None:
                if (cancel and cancel.is_set()) or time.monotonic() > end:
                    proc.kill()
                    proc.wait()
                    raise RuntimeError('计算已停止' if cancel and cancel.is_set() else '单谱计算超时，请缩小扫描范围。')
                try:
                    proc.wait(timeout=0.1)
                except subprocess.TimeoutExpired:
                    pass
            if proc.returncode or not (d / 'spectrum.csv').is_file():
                raise RuntimeError(f'{name} 计算未完成。请检查参数和 run.log。')
    with (d / 'spectrum.csv').open() as f:
        reader = csv.reader(f)
        if next(reader) != ['two_theta_deg', 'intensity', 'broadened']:
            raise ValueError('Column names changed')
        rows = [tuple(map(float, r)) for r in reader]
    # Legacy WRTSPC truncates the floating point step count, so the last point may be
    # exactly high or one increment before high. Never synthesize the missing endpoint.
    count = (high - low) / step
    min_rows = math.floor(count + 1e-8)
    if len(rows) not in (min_rows, min_rows + 1) or any(
        len(r) != 3 or not all(map(math.isfinite, r)) or abs(r[0] - (low + i * step)) > 1e-6
        for i, r in enumerate(rows)
    ):
        raise ValueError('Unexpected scan grid')
    u = float(txt.split('PSEUDO-VOIGT')[1].split()[0])
    audit = dict(
        case=name,
        p=float(p),
        u=u,
        points=len(rows),
        source_sha256=digest(dat),
        spc_sha256=digest(d / 'itq.spc'),
        max_broadened=max(r[2] for r in rows),
        peak_2theta=max(rows, key=lambda r: r[2])[0],
        reference=bool(ref),
    )
    if ref:
        orig = [tuple(map(float, l.split())) for l in ref.read_text().splitlines()]
        if len(orig) != len(rows) or any(len(r) != 3 or not all(map(math.isfinite, r)) for r in orig):
            raise ValueError('Reference invalid')
        errors = [max(abs(x[j] - y[j]) for x, y in zip(rows, orig)) for j in range(3)]
        audit.update(
            reference_file=ref.name,
            reference_sha256=digest(ref),
            max_abs_errors=errors,
            exact=(errors == [0.0, 0.0, 0.0]),
            different_rows=sum(x != y for x, y in zip(rows, orig)),
        )
    return audit, rows


def main():
    ap = argparse.ArgumentParser(description='Batch-run powder DIFFaX regression cases.')
    ap.add_argument('--extra', type=int, default=35, help='Extra stacking probability percentage (1-99).')
    ap.add_argument('--out', type=Path, default=None, help='Output directory (default: timestamped under runs/).')
    args = ap.parse_args()
    if not BASE:
        raise SystemExit('No .dat input templates found in addons/diffax-runner/examples/.')
    tasks = [
        (f.stem, f.read_bytes().decode('ascii'), (ROOT / 'reference' / (f.stem + '.spc')) if (ROOT / 'reference' / (f.stem + '.spc')).is_file() else None)
        for f in BASE
    ]
    if (ROOT / 'examples' / '50.dat').is_file():
        tasks.append(('extra' + str(args.extra), extra(Decimal(args.extra) / 100), None))
    out = (args.out if args.out else ROOT / 'runs' / datetime.now().strftime('%Y%m%d_%H%M%S_%f')).resolve()
    out.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory() as tmp:
        exe = build(Path(tmp))
        with ThreadPoolExecutor(max_workers=3) as pool:
            results = list(pool.map(lambda x: run_one(x, exe, out), tasks))
    summary = [a for a, _ in results]
    for a in summary:
        print(a['case'], a['p'], a['points'], a.get('max_abs_errors', 'new'), a['peak_2theta'])
    meta = {
        'compiler': subprocess.check_output(['gfortran', '--version'], text=True).splitlines()[0],
        'source_sha256': {p.name: digest(p) for p in SRC.iterdir() if p.is_file()},
        'cases': summary,
    }
    (out / 'regression.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')
    results.sort(key=lambda ar: ar[0]['p'])
    if results:
        npts = len(results[0][1])
        with (out / 'patterns.csv').open('w', newline='') as f:
            w = csv.writer(f)
            w.writerow(['Angle'] + [f"p{a['p']:.2f}" for a, _ in results])
            for i in range(npts):
                w.writerow([results[0][1][i][0]] + [r[i][2] for _, r in results])
    if not all(a['exact'] for a in summary if a['reference']):
        raise SystemExit('At least one reference SPC differs; see regression.json')
    print('Verified results:', out)


if __name__ == '__main__':
    main()
