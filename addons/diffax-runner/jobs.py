"""Local DIFFaX powder jobs. Parameter values are validated, not evaluated as code or filenames."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from pathlib import Path
import csv
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
import zipfile

ROOT = Path(__file__).resolve().parent
REPO_ROOT = ROOT.parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.append(str(REPO_ROOT))

try:
    from . import figure, run
except ImportError:  # pragma: no cover - direct script loading
    import figure  # type: ignore[no-redef]
    import run  # type: ignore[no-redef]

from scifig import powder

RESULTS = ROOT / 'workbench_runs'
DEFAULTS = {
    'p': [0.01, 0.20, 0.35, 0.60, 0.99],
    'U': 0.89,
    'V': -0.32,
    'W': 0.08,
    'eta': 0.6,
    'wavelength': 1.5418,
    'scan': [4, 40, 0.02],
    'sample': None,
    'compare_p': None,
    'window': [6, 10.5],
    'column': 'broadened',
}
_guard = threading.RLock()
_jobs: dict[str, dict] = {}
_cache = None
_compiled = None


def number(x, kind, low, high, decimals=5):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) or not low <= x <= high:
        raise ValueError(f'{kind} 应在 {low} 至 {high} 范围内。')
    if abs(round(x, decimals) - x) > 1.0e-9:
        raise ValueError(f'{kind} 最多保留 {decimals} 位小数。')
    return round(float(x), decimals)


def validate(payload):
    if not isinstance(payload, dict):
        raise ValueError('需要 DIFFaX 参数。')
    unknown = set(payload) - set(DEFAULTS)
    if unknown:
        raise ValueError('不支持的参数。')
    d = {**DEFAULTS, **payload}
    if not isinstance(d['p'], list) or not 1 <= len(d['p']) <= 12:
        raise ValueError('请选择 1 至 12 个 p 值。')
    ps = [number(v, 'p', 0.01, 0.99, 2) for v in d['p']]
    if len(set(ps)) != len(ps):
        raise ValueError('存在重复的 p 值。')
    d['p'] = sorted(ps)
    for k, l, h in [('U', 0, 3), ('V', -2, 2), ('W', 0.001, 2), ('eta', 0, 1), ('wavelength', 0.5, 2.5)]:
        d[k] = number(d[k], k, l, h, 4)
    if not isinstance(d['scan'], list) or len(d['scan']) != 3:
        raise ValueError('请填写起止角度和步长。')
    a, b, step = d['scan']
    a = number(a, '起始角度', 1, 89, 3)
    b = number(b, '终止角度', 1, 90, 3)
    step = number(step, '步长', 0.005, 0.2, 3)
    if b - a < 0.5 or (b - a) / step < 8 or (b - a) / step > 18000:
        raise ValueError('请检查角度范围，至少 0.5° 且不少于 8 步。')
    d['scan'] = [a, b, step]
    # Caglioti quadratic in tan(theta) must stay positive across the requested interval.
    points = [math.tan(math.radians(v / 2)) for v in (a, b)]
    if d['U'] > 0:
        x = -d['V'] / (2 * d['U'])
        if points[0] < x < points[1]:
            points.append(x)
    if min(d['U'] * x * x + d['V'] * x + d['W'] for x in points) < 0.0001:
        raise ValueError('该组 U、V、W 在扫描范围内会产生无效展宽，请调整。')
    if d['column'] not in ('broadened', 'intensity'):
        raise ValueError('请选择展宽后或原始模拟强度。')
    if d['sample']:
        if not isinstance(d['sample'], str) or d['sample'] not in figure.experiment_files():
            raise ValueError('未找到实测样品。')
        cp = number(payload.get('compare_p', 0.35 if 0.35 in ps else ps[0]), '对照 p', 0.01, 0.99, 2)
        if cp not in ps:
            raise ValueError('用于对照的 p 必须在计算列表中。')
        d['compare_p'] = cp
        if 'window' not in payload and (a > 6 or b < 10.5):
            d['window'] = [max(3, a), min(40, b)]
        if not isinstance(d['window'], list) or len(d['window']) != 2:
            raise ValueError('需要填写对照窗口。')
        lo, hi = [number(v, '对照角度', 3, 40, 3) for v in d['window']]
        if lo < a or hi > b or hi - lo < max(0.2, 3 * step):
            raise ValueError('对照窗口须位于共同扫描区间，并至少覆盖 0.2° 和 3 个步长。')
        d['window'] = [lo, hi]
    else:
        d.update(sample='', window=None, compare_p=None)
    return d


def make_input(p, d):
    text = run.extra(Decimal(str(p)))
    text = re.sub(r'(?im)^(\{wavelength = \}\s*)[0-9.]+', lambda m: m[1] + str(d['wavelength']), text, count=1)
    text = re.sub(
        r'PSEUDO-VOIGT[^\r\n]+',
        'PSEUDO-VOIGT ' + ' '.join(str(d[k]) for k in ('U', 'V', 'W', 'eta')) + ' TRIM',
        text,
        count=1,
    )
    if run.transitions(text) != Decimal(str(p)):
        raise ValueError('堆垛矩阵核对未通过。')
    return text


def options():
    has_compiler = bool(shutil.which('gfortran'))
    missing = run.missing_upstream()
    has_source = not missing
    hints: list[str] = []
    if not has_source:
        hints.append(
            '请先获取上游 DIFFaX 1.812 源码 ('
            + ', '.join(missing)
            + ') 并放入 addons/diffax-runner/source/（详见 addons/diffax-runner/README.md）。'
        )
    if not has_compiler:
        hints.append('未检测到 gfortran 编译器，请安装 GCC/MinGW gfortran 并加入 PATH。')
    return {
        'available': has_source and has_compiler,
        'compiler': has_compiler,
        'source_ready': has_source,
        'missing_source_files': missing,
        'hint': ' '.join(hints) if hints else '',
        'defaults': DEFAULTS,
        'samples': list(figure.experiment_files()),
        'model': 'Stacking-Fault Zeolite (DIFFaX)',
        'source': 'DIFFaX 1.812 (user-provided)',
        'max_series': 12,
    }


def is_id(token):
    return bool(re.fullmatch(r'\d{8}_\d{6}_[0-9a-f]{8}', token or ''))


def entries():
    group = {'itq': [], 'runs': []}

    def add(target, uid, name, path):
        if path.is_file():
            group[target].append(
                dict(
                    id=target + '/' + uid,
                    name=name,
                    group=target,
                    chart='06_single-multi-spectrum' if 'compare' in path.name else '02_stacked-spectra',
                    theme='origin-times-bold',
                    palette='publication-pastel',
                    path=str(path),
                )
            )

    base = ROOT / 'verified' / 'paper'
    add('itq', 'ITQ-XRD', 'DIFFaX 堆叠谱', base / 'ITQ-XRD.json')
    add('itq', 'ITQ-compare', '实测与模拟对照', base / 'ITQ-compare.json')
    if RESULTS.is_dir():
        for m in sorted(RESULTS.glob('*/job.json'), reverse=True):
            if not is_id(m.parent.name):
                continue
            try:
                d = json.loads(m.read_text(encoding='utf-8'))
                if d['state'] != 'done':
                    continue
                t = d['id']
                name = t[4:6] + '/' + t[6:8] + ' ' + t[9:11] + ':' + t[11:13] + ':' + t[13:15]
                ps = d['params']['p']
                label = 'p = ' + ', '.join(f'{v:.2f}' for v in ps[:3]) + (' …' if len(ps) > 3 else '')
                add('runs', t, f'{name}　{label}', m.parent / 'paper' / 'ITQ-XRD.json')
                if d['params'].get('sample'):
                    add('runs', t + '-compare', f'{name}　对照 {d["params"]["sample"]}', m.parent / 'paper' / 'ITQ-compare.json')
            except (KeyError, ValueError, OSError, TypeError):
                continue
    return group


def _set(job, **vals):
    with _guard:
        job.update(vals)


def _public(job):
    return {k: v for k, v in job.items() if not k.startswith('_')}


def status(token):
    if not is_id(token):
        raise ValueError('无效的任务编号。')
    with _guard:
        if token in _jobs:
            return _public(_jobs[token])
    f = RESULTS / token / 'job.json'
    if not f.exists():
        raise ValueError('未找到该计算记录。')
    return json.loads(f.read_text(encoding='utf-8'))


def cancel(token):
    with _guard:
        job = _jobs.get(token)
        if job and job['state'] in ('queued', 'running'):
            job['_cancel'].set()
            return _public(job)
    return status(token)


def start(payload):
    d = validate(payload)
    missing = run.missing_upstream()
    if missing:
        raise ValueError(
            '缺少上游 DIFFaX 1.812 文件 ('
            + ', '.join(missing)
            + ')，请按 addons/diffax-runner/README.md 放置到 source/ 目录。'
        )
    if not shutil.which('gfortran'):
        raise ValueError('当前环境未找到 gfortran，可先查看已保存谱图。')
    with _guard:
        if any(j['state'] in ('queued', 'running') for j in _jobs.values()):
            raise ValueError('已有计算在运行，请等待或取消后再提交。')
        token = datetime.now().strftime('%Y%m%d_%H%M%S_') + uuid.uuid4().hex[:8]
        job = {
            'id': token,
            'state': 'queued',
            'params': d,
            'total': len(d['p']),
            'finished': 0,
            'message': '等待编译',
            '_cancel': threading.Event(),
        }
        _jobs[token] = job
        threading.Thread(target=_execute, args=(job,), name='DIFFaX-' + token, daemon=True).start()
        return _public(job)


def _executable():
    global _cache, _compiled
    sig = {p.name: run.digest(p) for p in run.SRC.iterdir() if p.is_file()}
    if _compiled and _compiled[1] == sig and _compiled[0].exists():
        return _compiled
    temp = tempfile.TemporaryDirectory(prefix='SciFig_DIFFaX_')
    exe = run.build(Path(temp.name))
    _cache = temp
    _compiled = (
        exe,
        sig,
        subprocess.check_output(
            ['gfortran', '--version'],
            text=True,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        ).splitlines()[0],
    )
    return _compiled


def _reference(p, d):
    if d['scan'] != [4.0, 40.0, 0.02] or any(d[k] != DEFAULTS[k] for k in ('V', 'W', 'eta', 'wavelength')):
        return None
    if d['U'] == 0.6 and p == 0.01:
        f1 = ROOT / 'reference' / '1.spc1'
        return f1 if f1.is_file() else None
    f = ROOT / 'reference' / f'{round(100 * p)}.spc'
    if d['U'] == 0.89 and f.is_file():
        return f
    return None


def _execute(job):
    started = time.monotonic()
    out = RESULTS / job['id']
    d = job['params']
    flag = job['_cancel']

    def check():
        if flag.is_set():
            raise RuntimeError('任务已取消。')

    try:
        out.mkdir(parents=True, exist_ok=False)
        _set(job, state='running', message='检查本地 Fortran 内核')
        exe, sig, compiler = _executable()
        check()
        results = []
        cols = []
        cases = []
        for i, prob in enumerate(d['p']):
            check()
            _set(job, message=f'正在计算 p = {prob:.2f}', finished=i)
            name = f'p{round(prob * 100):02d}'
            case = (name, make_input(prob, d), _reference(prob, d))
            audit, rows = run.run_one(case, exe, out, scan=d['scan'], cancel=flag)
            if results and [r[0] for r in rows] != [r[0] for r in results[0]]:
                raise ValueError('各曲线扫描角度不一致。')
            results.append(rows)
            cols.append(powder.case_key(prob))
            cases.append(audit)
            _set(job, finished=i + 1)
        check()
        _set(job, message='核对角度并生成工作台图件')
        for col, file in ((1, 'unbroadened.csv'), (2, 'patterns.csv')):
            with (out / file).open('w', newline='') as f:
                w = csv.writer(f)
                w.writerow(['Angle', *cols])
                for row, xx in enumerate(results[0]):
                    w.writerow([xx[0], *[res[row][col] for res in results]])
        meta = {
            **d,
            'job': job['id'],
            'model': 'Stacking-Fault Zeolite (DIFFaX)',
            'compiler': compiler,
            'last_angle': results[0][-1][0],
            'npoints': len(results[0]),
        }
        if d['sample']:
            meta['experiment_sha256'] = run.digest(figure.experiment_files()[d['sample']])
        figure.recipes(
            out,
            cols,
            d['sample'] or None,
            powder.case_key(d['compare_p']) if d['sample'] else None,
            d['window'],
            meta,
            d['column'],
        )
        figure.save_json(
            out / 'regression.json',
            dict(
                config=meta,
                cases=cases,
                source_sha256=sig,
                data_sha256={k: run.digest(out / k) for k in ('patterns.csv', 'unbroadened.csv')},
            ),
        )
        check()
        receipt = dict(
            id=job['id'],
            params=d,
            total=len(cases),
            finished=len(cases),
            message='计算完成',
            state='done',
            elapsed=round(time.monotonic() - started, 2),
            folder=str(out),
            cases=cases,
            last_angle=results[0][-1][0],
            spec_id='runs/' + job['id'],
            comparison=('runs/' + job['id'] + '-compare' if d['sample'] else None),
        )
        figure.save_json(out / 'job.json', receipt)
        with zipfile.ZipFile(out / 'results.zip', 'w', compression=zipfile.ZIP_DEFLATED) as z:
            for src in out.rglob('*'):
                if src.is_file() and src.name not in ('results.zip', 'fort.3', 'data.sfc'):
                    z.write(src, src.relative_to(out).as_posix())
        _set(job, **receipt)
    except Exception as exc:
        _set(
            job,
            state='cancelled' if flag.is_set() else 'error',
            message='已取消，当前图件未改变。' if flag.is_set() else str(exc)[:420],
        )
        if out.is_dir():
            figure.save_json(out / 'job.json', _public(job))


def download(token):
    if status(token)['state'] != 'done':
        raise ValueError('结果尚未就绪。')
    return RESULTS / token / 'results.zip'
