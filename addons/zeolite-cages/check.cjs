'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const S = require('./sod.js');
const E = require('./exports.js');

const read = f => fs.readFileSync(f, 'utf8');
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, 'Mismatch ' + x + ' vs ' + y);

function count(d, total, tot4, tot6, shared4, shared6) {
  assert.equal(d.cages.length, total);
  assert.equal(d.rings.filter(r => r.n === 4).length, tot4);
  assert.equal(d.rings.filter(r => r.n === 6).length, tot6);
  assert.equal(d.rings.filter(r => r.n === 4 && r.owners.length === 2).length, shared4);
  assert.equal(d.rings.filter(r => r.n === 6 && r.owners.length === 2).length, shared6);
  assert.equal(d.shared, shared4 + shared6);
  assert.equal(d.rings.reduce((n, r) => n + r.owners.length, 0), total * 14);
  for (const c of d.cages) {
    assert.equal(c.vs.length, 24);
    assert.equal(c.edges.length, 36);
    assert.equal(c.faces.length, 14);
    const cageSet = new Set(c.vs.map(S.lookup));
    const edgeSet = new Set(c.edges.map(([a, b, k]) => S.lookup(k)));
    assert.equal(cageSet.size, 24);
    assert.equal(edgeSet.size, 36);
    const used = new Map();
    for (const f of c.faces) {
      const r = d.byID[f.r];
      const full = E.sequence(r, f.t);
      full.forEach((k, i) => {
        const v = S.lookup(k);
        if (i % 2) assert(edgeSet.has(v));
        else assert(cageSet.has(v));
        const p = E.xyz(d, k);
        const p2 = E.xyz(d, full[(i + 1) % full.length]);
        const len = S.norm(S.minus(p, p2));
        assert(len > 1.1 && len < d.siCut);
        used.set(v, 1 + (used.get(v) || 0));
      });
      if (f.next) {
        const right = d.cages[f.next.c - 1];
        assert.ok(
          right.faces.find(
            g =>
              g.r === f.r &&
              S.eq(S.plus(g.t, f.next.t), f.t) &&
              g.next.c === c.id &&
              S.eq(g.next.t, S.scale(f.next.t, -1))
          )
        );
      }
    }
    for (const k of cageSet) assert.equal(used.get(k), 3);
    for (const k of edgeSet) assert.equal(used.get(k), 2);
    const cc = S.parse(E.localCif(d, c));
    const ks = E.getCage(d, c);
    assert.equal(cc.atoms.length, ks.length);
    assert.equal(cc.atoms.filter(a => a.e === 'O').length, 36);
    const center = S.mul(c.pos, d.cell);
    for (const [i, k] of ks.entries()) {
      const x = S.minus(E.xyz(d, k), center);
      const y = S.mul(S.minus(cc.atoms[i].f, [0.5, 0.5, 0.5]), cc.cell);
      near(S.norm(S.minus(x, y)), 0, 3e-8);
    }
  }
}

// 1. Public synthetic IZA 3D SOD reference (test-sod.vasp)
const rawVasp = read(path.join(__dirname, 'test-sod.vasp'));
const ideal = S.analyze(rawVasp, 'abc');
count(ideal, 2, 6, 8, 6, 8);
assert.equal(ideal.bridges, 24);
assert.equal(ideal.terminal, 0);

// Opposite-O spans (6 * 2 + 8 * 3 = 36) & periodic copy invariance
const totalPairs = ideal.rings.reduce((acc, r) => acc + E.spans(ideal, r).length, 0);
assert.equal(totalPairs, 36);
for (const c of ideal.cages) {
  for (const f of c.faces) {
    const a = E.spans(ideal, ideal.byID[f.r], f.t);
    const b = E.spans(ideal, ideal.byID[f.r]);
    a.forEach((v, j) => {
      near(v.dist, b[j].dist);
      near(v.dist - v.gap, 2.7);
    });
  }
}
console.log('PASS 3D SOD reference (2 cages, 6x4R, 8x6R, 14 shared faces, 36 opposite-O pairs)');

// 2. Multi-cutoff stability
for (const cutoff of [1.85, 1.95, 2.0]) {
  const res = S.analyze(rawVasp, 'abc', cutoff);
  count(res, 2, 6, 8, 6, 8);
  assert.equal(res.bridges, 24);
}
console.log('PASS Si-O cutoff sweep (1.85, 1.95, 2.00 A)');

// 3. Origin shift and 1x2x1 supercell invariance
function buildPoscar(d, du, dv, dw, kb = 1) {
  const lines = [
    'Synthetic SOD verification',
    '1.0',
    `${d.cell[0]} 0 0`,
    `0 ${d.cell[1] * kb} 0`,
    `0 0 ${d.cell[2]}`,
    'Si O',
    `${d.S.length * kb} ${d.O.length * kb}`,
    'Direct',
  ];
  for (const grp of [d.S, d.O]) {
    for (let t = 0; t < kb; t++) {
      for (const idx of grp) {
        const f = d.atoms[idx].f;
        lines.push(`${(f[0] + du + 1) % 1} ${((f[1] + dv + t) / kb + 1) % 1} ${(f[2] + dw + 1) % 1}`);
      }
    }
  }
  return lines.join('\n');
}

const shifted = S.analyze(buildPoscar(ideal, 0.274, 0.513, 0.189, 1), 'abc');
count(shifted, 2, 6, 8, 6, 8);
for (const c of ideal.cages) {
  const pred = [(c.pos[0] + 0.274) % 1, (c.pos[1] + 0.513) % 1, (c.pos[2] + 0.189) % 1];
  assert.ok(shifted.cages.some(e => S.norm(S.minus(e.pos, pred)) < 1e-6));
}

const supercell = S.analyze(buildPoscar(ideal, 0, 0, 0, 2), 'abc');
count(supercell, 4, 12, 16, 12, 16);
assert.equal(supercell.bridges, 48);
assert.equal(supercell.terminal, 0);
console.log('PASS origin translation and 1x2x1 supercell scaling');

// 4. Synthetic P1 CIF round-trip + CSV export check + strict input guards
function toSyntheticCif(d) {
  const lines = [
    'data_synthetic_sod',
    `_cell_length_a ${d.cell[0].toFixed(6)}`,
    `_cell_length_b ${d.cell[1].toFixed(6)}`,
    `_cell_length_c ${d.cell[2].toFixed(6)}`,
    '_cell_angle_alpha 90.000000',
    '_cell_angle_beta 90.000000',
    '_cell_angle_gamma 90.000000',
    "_symmetry_space_group_name_H-M 'P 1'",
    'loop_',
    '_atom_site_label',
    '_atom_site_type_symbol',
    '_atom_site_occupancy',
    '_atom_site_fract_x',
    '_atom_site_fract_y',
    '_atom_site_fract_z',
  ];
  for (const a of d.atoms) {
    lines.push(
      `${a.name} ${a.e} 1.0 ${a.f[0].toFixed(8)} ${a.f[1].toFixed(8)} ${a.f[2].toFixed(8)}`
    );
  }
  return lines.join('\n');
}

const synCif = toSyntheticCif(ideal);
const fromCif = S.analyze(synCif, 'abc');
count(fromCif, 2, 6, 8, 6, 8);

const tables = E.tables(fromCif);
assert.deepEqual(Object.keys(tables).sort(), ['共享关系', '环口量距', '环面', '笼中心']);
for (const csvText of Object.values(tables)) {
  assert.ok(csvText.split(/\r?\n/).length > 2);
}

// Guard rejections: non-P1, non-orthogonal, partial occupancy
assert.throws(() => S.analyze(synCif.replace("'P 1'", "'P 2'"), 'abc'), /P1/);
assert.throws(() => S.analyze(synCif.replace('_cell_angle_beta 90.000000', '_cell_angle_beta 80.1'), 'abc'), /正交/);
assert.throws(() => S.analyze(synCif.replace(/\bO1 O 1\.0\b/, 'O1 O 0.5'), 'abc'), /占位/);
console.log('PASS synthetic P1 CIF round-trip, CSV exports, and non-P1 / non-orthogonal / occupancy guards');
