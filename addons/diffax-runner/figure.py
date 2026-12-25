"""Use the same SciFigStudio powder recipe in batch mode and the interactive editor."""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.append(str(REPO_ROOT))

from scifig import engine, powder, qa


def experiment_files() -> dict[str, Path]:
    exp_dir = HERE / 'experiments'
    if not exp_dir.is_dir():
        return {}
    return {'-'.join(p.stem.split('-')[-2:]): p for p in sorted(exp_dir.glob('*.TXT'))}


def read_experiment(name: str) -> list[tuple[float, ...]]:
    f = experiment_files()[name]
    return [tuple(map(float, s.split())) for s in f.read_text(encoding='latin1').splitlines() if re.match(r'^\d', s)]


def save_json(p: Path, d: dict) -> None:
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')


def recipes(directory, selected=None, sample=None, compare_key=None, window=None, meta=None, mode='broadened'):
    directory = Path(directory).resolve()
    data = directory / ('patterns.csv' if mode == 'broadened' else 'unbroadened.csv')
    with data.open() as f:
        rows = list(csv.DictReader(f))
    if not selected:
        cases = json.loads((directory / 'regression.json').read_text(encoding='utf-8'))['cases']
        newcase = next((x for x in cases if not x.get('reference')), cases[0])
        selected = ['p0.01', 'p0.20', powder.case_key(newcase['p']), 'p0.60', 'p0.99']
        selected = [k for k in selected if k in rows[0]]
    keys = sorted(set(selected), key=lambda p: float(p[1:]))
    series = {k: [float(r[k]) for r in rows] for k in keys}
    axis = [float(r['Angle']) for r in rows]
    bounds = (meta or {}).get('scan', [4, 40])[:2]
    out = directory / 'paper'
    out.mkdir(exist_ok=True)
    src = '../' + data.name
    spec = powder.stack(src, series, bounds, metadata=meta, column=mode)
    save_json(out / 'ITQ-XRD.json', spec)
    if sample:
        exp = read_experiment(sample)
        with (out / 'experiment.csv').open('w', newline='') as f:
            w = csv.writer(f)
            w.writerow(['Angle', 'counts'])
            w.writerows(exp)
        key = compare_key or keys[0]
        points = list(zip(axis, series[key]))
        win = window or [max(axis[0], exp[0][0]), min(axis[-1], exp[-1][0])]
        if win[0] < max(axis[0], exp[0][0]) - 1e-7 or win[1] > min(bounds[1], exp[-1][0]) + 1e-7:
            raise ValueError('对照窗口超出了实测与模拟的共同角度范围。')
        ov = powder.overlay(
            src,
            'experiment.csv',
            sample,
            key,
            points,
            exp,
            win,
            metadata={**(meta or {}), 'column': mode},
        )
        save_json(out / 'ITQ-compare.json', ov)
    return out


def render(directory: Path, sample: str | None = None, window: list[float] | None = None):
    directory = Path(directory).resolve()
    meta = json.loads((directory / 'regression.json').read_text(encoding='utf-8'))
    newcase = next((c for c in meta['cases'] if not c.get('reference')), meta['cases'][0])
    pv = newcase['p']
    key = powder.case_key(pv)
    params = {
        'model': 'Stacking-Fault Zeolite (DIFFaX)',
        'U': 0.89,
        'V': -0.32,
        'W': 0.08,
        'eta': 0.6,
        'wavelength': 1.5418,
        'scan': [4, 40, 0.02],
        'new_p': pv,
    }
    out = recipes(directory, sample=sample, compare_key=key, window=window, meta=params)
    stems = ('ITQ-XRD', 'ITQ-compare') if sample else ('ITQ-XRD',)
    for stem in stems:
        sp = out / (stem + '.json')
        engine.render(str(sp), str(out), ('png', 'svg', 'pdf'), 600, stem)
        report = qa.run_qa(sp, out / (stem + '.png'), out_json=out / (stem + '.qa.json'))
        print(stem, report.get('pass'), report.get('text_overlap_count'), report.get('out_of_bounds_count'))
    print(out)


def main() -> None:
    ap = argparse.ArgumentParser(description='Render publication powder figures from a DIFFaX run directory.')
    ap.add_argument('directory', type=Path, help='Run directory containing patterns.csv and regression.json.')
    ap.add_argument('--sample', type=str, default=None, help='Optional experimental sample name under experiments/.')
    ap.add_argument('--window', type=float, nargs=2, default=None, metavar=('LO', 'HI'), help='Overlay 2-theta window.')
    args = ap.parse_args()
    render(args.directory, sample=args.sample, window=args.window)


if __name__ == '__main__':
    main()
