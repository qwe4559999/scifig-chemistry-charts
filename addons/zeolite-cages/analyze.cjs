#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const S = require('./sod.js');
const E = require('./exports.js');

function parseArgs(argv) {
  const opts = { input: null, period: 'ab', cutoff: 1.9, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      opts.help = true;
    } else if (a === '--json') {
      opts.json = true;
    } else if ((a === '--period' || a === '-p') && argv[i + 1]) {
      opts.period = argv[++i];
    } else if ((a === '--cutoff' || a === '-c') && argv[i + 1]) {
      opts.cutoff = Number(argv[++i]);
    } else if (!a.startsWith('-') && !opts.input) {
      opts.input = a;
    } else {
      throw new Error(`Unknown or incomplete argument: ${a}`);
    }
  }
  return opts;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round(v, digits = 6) {
  return Number(v.toFixed(digits));
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: err.message }));
    process.exit(1);
  }

  if (opts.help || !opts.input) {
    if (!opts.help) {
      console.log(JSON.stringify({ ok: false, error: 'Missing input file. Usage: node analyze.cjs <input.cif|input.vasp> [--period ab|abc] [--cutoff 1.90] [--json]' }));
      process.exit(1);
    }
    console.log('Usage: node analyze.cjs <input.cif|input.vasp> [--period ab|abc] [--cutoff 1.90] [--json]');
    process.exit(0);
  }

  try {
    if (!['ab', 'abc'].includes(opts.period)) {
      throw new Error(`Invalid --period "${opts.period}". Expected "ab" or "abc".`);
    }
    if (!Number.isFinite(opts.cutoff) || opts.cutoff <= 1.1 || opts.cutoff > 3.5) {
      throw new Error(`Invalid --cutoff "${opts.cutoff}". Expected a finite number in (1.1, 3.5].`);
    }
    const filePath = path.resolve(opts.input);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Input file not found: ${opts.input}`);
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const d = S.analyze(raw, opts.period, opts.cutoff);

    const fourRings = d.rings.filter(r => r.n === 4);
    const sixRings = d.rings.filter(r => r.n === 6);
    const totalPairs = d.rings.reduce((acc, r) => acc + E.spans(d, r).length, 0);

    const sixStats = sixRings.map(r => {
      const dists = E.spans(d, r).map(s => s.dist);
      const shortA = Math.min(...dists);
      const longA = Math.max(...dists);
      return {
        id: r.id,
        short_A: round(shortA, 6),
        long_A: round(longA, 6),
        span_A: round(longA - shortA, 6),
      };
    });
    sixStats.sort((a, b) => b.span_A - a.span_A);
    const spanValues = sixStats.map(s => s.span_A);

    const ptSites = [];
    for (const r of d.rings) {
      for (const pt of r.pts) {
        ptSites.push({
          ring_id: r.id,
          cage_ids: r.owners.map(o => o.c),
          atom: d.atoms[pt.k[0]].name,
          nearest_o: pt.near.map(o => ({
            atom: d.atoms[o.k[0]].name,
            dist_A: round(o.d, 6),
          })),
        });
      }
    }

    const result = {
      ok: true,
      input: path.basename(filePath),
      period: d.mode,
      cutoff_A: d.siCut,
      cell_A: d.cell.map(v => round(v, 6)),
      atoms: {
        total: d.atoms.length,
        Si: d.S.length,
        O: d.O.length,
        Pt: d.Pt.length,
        other: d.atoms.length - d.S.length - d.O.length - d.Pt.length,
      },
      framework: {
        si_o_links: d.links,
        bridge_o: d.bridges,
        terminal_o: d.terminal,
      },
      rings: {
        total: d.rings.length,
        four_rings: fourRings.length,
        six_rings: sixRings.length,
      },
      cages: {
        count: d.cages.length,
        shared_faces: d.shared,
        centers: d.cages.map(c => ({
          id: c.id,
          frac: c.pos.map(v => round(v, 6)),
          has_pt: c.faces.some(f => d.byID[f.r].pts.length > 0),
        })),
      },
      pt_sites: ptSites,
      six_ring_spans: {
        count: sixStats.length,
        total_opposite_o_pairs: totalPairs,
        min_span_A: spanValues.length ? round(Math.min(...spanValues), 6) : null,
        median_span_A: spanValues.length ? round(median(spanValues), 6) : null,
        max_span_A: spanValues.length ? round(Math.max(...spanValues), 6) : null,
        top_ring: sixStats.length ? sixStats[0] : null,
      },
    };

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `${result.input} (${result.period}, cutoff=${result.cutoff_A} A): ` +
          `${result.cages.count} SOD cages, ${result.rings.four_rings}x4R + ${result.rings.six_rings}x6R, ` +
          `${result.cages.shared_faces} shared faces, ${result.framework.si_o_links} Si-O links ` +
          `(${result.framework.bridge_o} bridge / ${result.framework.terminal_o} terminal O)`
      );
      if (result.pt_sites.length) {
        console.log(`Pt sites: ${result.pt_sites.map(p => `${p.atom}@${p.ring_id} (cage ${p.cage_ids.join(',')})`).join('; ')}`);
      }
      if (result.six_ring_spans.top_ring) {
        const t = result.six_ring_spans.top_ring;
        console.log(
          `6R opposite-O span: min=${result.six_ring_spans.min_span_A} A, ` +
            `median=${result.six_ring_spans.median_span_A} A, max=${result.six_ring_spans.max_span_A} A (${t.id})`
        );
      }
    }
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
    process.exit(1);
  }
}

main();
