"""Angle-only peak window comparison without smoothing, fitting, phase inference, or zero-point correction."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import re

BASE = Path(__file__).resolve().parent
DEFAULT_WINDOWS = [(6.5, 7.4), (9.3, 10.2)]


def maximum(data, win):
    cut = [r for r in data if win[0] <= r[0] <= win[1]]
    if not cut:
        raise ValueError(f'No data points inside window {win}')
    peak = max(cut, key=lambda r: r[1])
    if peak[0] in (cut[0][0], cut[-1][0]):
        raise ValueError(f'Maximum lies on window edge {win}')
    return peak


def record(name, kind, rows, sha, src, windows=DEFAULT_WINDOWS):
    if not rows or any(not math.isfinite(a) or not math.isfinite(v) for a, v in rows):
        raise ValueError('Invalid grid ' + name)
    p1, p2 = [maximum(rows, win) for win in windows]
    return dict(
        label=name,
        source=kind,
        peak_low_deg=p1[0],
        low_value=p1[1],
        peak_high_deg=p2[0],
        high_value=p2[1],
        source_file=src,
        sha256=sha,
    )


def digest(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def run_compare(
    patterns_csv: Path,
    experiments_dir: Path | None = None,
    out_dir: Path | None = None,
    plot_keys: list[str] | None = None,
    plot_window: tuple[float, float] = (6.0, 10.5),
) -> dict:
    out_dir = (out_dir or patterns_csv.parent).resolve()
    rows: list[dict] = []
    traces: dict[str, list[tuple[float, float]]] = {}

    if experiments_dir and experiments_dir.is_dir():
        for f in sorted(experiments_dir.glob('*.TXT')):
            raw = f.read_text(encoding='latin1').splitlines()
            points = [tuple(map(float, l.split()[:2])) for l in raw if re.match(r'^\d', l)]
            points = [r for r in points if 4.0 <= r[0] < 40.0]
            sample = '-'.join(f.stem.split('-')[-2:])
            rows.append(record(sample, 'experiment', points, digest(f), f.name))
            traces[sample] = points

    with patterns_csv.open(encoding='utf-8') as fp:
        data = list(csv.DictReader(fp))
    for k in list(data[0])[1:]:
        points = [(float(r['Angle']), float(r[k])) for r in data]
        rows.append(record(k, 'simulation', points, digest(patterns_csv), patterns_csv.name))
        traces[k] = points

    if rows:
        with (out_dir / 'window_maxima.csv').open('w', newline='', encoding='utf-8-sig') as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)

    summary = {}
    for kind in ('experiment', 'simulation'):
        subset = [v for v in rows if v['source'] == kind]
        if not subset:
            continue
        summary[kind] = {'n': len(subset)}
        for k in ('peak_low_deg', 'peak_high_deg'):
            vals = [v[k] for v in subset]
            summary[kind][k] = [min(vals), max(vals)]

    selected = plot_keys if plot_keys else list(traces.keys())[:5]
    plots = {}
    lo, hi = plot_window
    for key in selected:
        if key not in traces:
            continue
        subset = [(x, y) for x, y in traces[key] if lo <= x <= hi]
        if not subset:
            continue
        m = max(y for _, y in subset)
        if m <= 0:
            continue
        plots[key] = [dict(x=x, y=round(100.0 * y / m, 7)) for x, y in subset]

    result = dict(ranges=summary, raw_windows=plots)
    (out_dir / 'windows.json').write_text(json.dumps(result, indent=1), encoding='utf-8')
    return result


def main() -> None:
    ap = argparse.ArgumentParser(description='Compare simulated and optional experimental XRD peak windows.')
    ap.add_argument('--patterns', type=Path, required=True, help='Simulated patterns.csv produced by run.py/jobs.py.')
    ap.add_argument('--experiments', type=Path, default=None, help='Optional directory of experimental .TXT scans.')
    ap.add_argument('--out', type=Path, default=None, help='Output directory for window_maxima.csv and windows.json.')
    ap.add_argument('--plot-keys', nargs='*', default=None, help='Optional curve keys to include in windows.json.')
    args = ap.parse_args()

    res = run_compare(args.patterns.resolve(), args.experiments.resolve() if args.experiments else None, args.out)
    print(res['ranges'])
    print('Peak locations use raw y. For plotting only, curves are individually divided by the maximum over 6.00-10.50 deg.')


if __name__ == '__main__':
    main()
