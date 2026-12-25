"""Independently verify opposite-oxygen ring distances against an orthogonal P1 CIF or POSCAR/VASP file."""
from __future__ import annotations

import argparse
import csv
import math
import statistics
from pathlib import Path


def parse_cif(path: Path) -> tuple[list[float], dict[str, list[float]]]:
    lines = path.read_text(encoding="utf-8").splitlines()
    cell = [
        float(next(l for l in lines if l.strip().startswith(f"_cell_length_{k}")).split()[-1].split("(")[0])
        for k in ("a", "b", "c")
    ]
    angles = [
        float(next(l for l in lines if l.strip().startswith(f"_cell_angle_{k}")).split()[-1].split("(")[0])
        for k in ("alpha", "beta", "gamma")
    ]
    if not all(abs(a - 90.0) < 1e-4 for a in angles):
        raise ValueError(f"Only orthogonal cells are supported; got angles={angles}")

    cols: list[str] = []
    xyz: dict[str, list[float]] = {}
    in_atom_loop = False
    for raw in lines:
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        if s == "loop_":
            cols = []
            in_atom_loop = False
            continue
        if s.startswith("_atom_site_"):
            cols.append(s)
            in_atom_loop = True
            continue
        if s.startswith("_"):
            in_atom_loop = False
            continue
        if in_atom_loop and cols:
            parts = s.split()
            if len(parts) < len(cols):
                continue
            row = dict(zip(cols, parts))
            label = row.get("_atom_site_label")
            if not label:
                continue
            fx = float(row["_atom_site_fract_x"].split("(")[0])
            fy = float(row["_atom_site_fract_y"].split("(")[0])
            fz = float(row["_atom_site_fract_z"].split("(")[0])
            xyz[label] = [fx, fy, fz]
    if not xyz:
        raise ValueError(f"No _atom_site_* coordinates found in {path}")
    return cell, xyz


def parse_vasp(path: Path) -> tuple[list[float], dict[str, list[float]]]:
    lines = [l.strip() for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]
    scale = float(lines[1].split()[0])
    vecs = [[float(x) * scale for x in lines[i].split()[:3]] for i in (2, 3, 4)]
    cell = [vecs[0][0], vecs[1][1], vecs[2][2]]
    offdiag = sum(abs(vecs[i][j]) for i in range(3) for j in range(3) if i != j)
    if offdiag > 1e-4:
        raise ValueError("Only orthogonal POSCAR/VASP cells are supported.")
    elems = lines[5].split()
    counts = [int(x) for x in lines[6].split()]
    idx = 7
    if lines[idx].lower().startswith("s"):
        idx += 1
    mode = lines[idx].lower()
    idx += 1
    cartesian = mode.startswith(("c", "k"))
    xyz: dict[str, list[float]] = {}
    counters: dict[str, int] = {}
    for elem, count in zip(elems, counts):
        for _ in range(count):
            vals = [float(x) for x in lines[idx].split()[:3]]
            idx += 1
            counters[elem] = counters.get(elem, 0) + 1
            label = f"{elem}{counters[elem]}"
            xyz[label] = [vals[j] / cell[j] for j in range(3)] if cartesian else vals
    return cell, xyz


def load_structure(path: Path) -> tuple[list[float], dict[str, list[float]]]:
    if path.suffix.lower() == ".cif":
        return parse_cif(path)
    return parse_vasp(path)


def verify_spans(
    cell: list[float],
    xyz: dict[str, list[float]],
    spans_csv: Path,
    out_csv: Path | None = None,
    tol: float = 1.1e-6,
) -> list[dict[str, float | str]]:
    def coord(label: str) -> list[float]:
        name, _, shift = label.partition("[")
        vec = [int(k) for k in shift.strip("]").split(",")] if shift else [0, 0, 0]
        return [(xyz[name][j] + vec[j]) * cell[j] for j in range(3)]

    groups: dict[str, list[float]] = {}
    with spans_csv.open(encoding="utf-8-sig") as f:
        for row in list(csv.reader(f))[1:]:
            if not row:
                continue
            label, _n, a, b, d = row[:5]
            measured = math.dist(coord(a), coord(b))
            if abs(measured - float(d)) >= tol:
                raise AssertionError(f"Distance mismatch on {label} ({a}-{b}): {measured} vs {d}")
            groups.setdefault(label, []).append(measured)

    six = [
        {
            "ring": k,
            "short_A": min(v),
            "long_A": max(v),
            "span_A": max(v) - min(v),
            "ratio": max(v) / min(v),
        }
        for k, v in groups.items()
        if k.startswith("6R-")
    ]
    six.sort(key=lambda r: float(r["span_A"]), reverse=True)
    if out_csv and six:
        out_csv.parent.mkdir(parents=True, exist_ok=True)
        with out_csv.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(six[0].keys()))
            writer.writeheader()
            writer.writerows(six)
    return six


def main() -> None:
    ap = argparse.ArgumentParser(description="Independent Python verifier for zeolite ring opposite-O distances.")
    ap.add_argument("--input", "-i", type=Path, required=True, help="Orthogonal P1 CIF or POSCAR/VASP file.")
    ap.add_argument("--spans-csv", type=Path, default=None, help="Exported *-环口量距.csv from zeolite-cages.")
    ap.add_argument("--out", "-o", type=Path, default=None, help="Optional CSV output path for 6R span ranking.")
    ap.add_argument("--tol", type=float, default=1.1e-6, help="Distance verification tolerance in Angstrom.")
    args = ap.parse_args()

    cell, xyz = load_structure(args.input.resolve())
    print(f"Loaded {args.input.name}: {len(xyz)} atoms, cell=({cell[0]:.4f}, {cell[1]:.4f}, {cell[2]:.4f}) A")
    if args.spans_csv:
        six = verify_spans(cell, xyz, args.spans_csv.resolve(), args.out.resolve() if args.out else None, tol=args.tol)
        if six:
            med = statistics.median(float(r["span_A"]) for r in six)
            top = [(r["ring"], round(float(r["span_A"]), 4)) for r in six[:5]]
            print(f"Verified {len(six)} six-rings (tol={args.tol} A); median span={med:.4f} A; top={top}")


if __name__ == "__main__":
    main()
