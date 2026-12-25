'use strict';
const fs = require('node:fs');
const path = require('node:path');
const S = require('./sod.js');
const out = require('./exports.js');

function parseArgs(argv) {
  const opts = {
    input: path.join(__dirname, 'test-sod.vasp'),
    period: 'abc',
    out: path.join(__dirname, 'dist', 'sod-viewer.html'),
    exportDir: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '--input' || a === '-i') && argv[i + 1]) {
      opts.input = path.resolve(argv[++i]);
    } else if ((a === '--period' || a === '-p') && argv[i + 1]) {
      opts.period = argv[++i];
    } else if ((a === '--out' || a === '-o') && argv[i + 1]) {
      opts.out = path.resolve(argv[++i]);
    } else if (a === '--export-dir' && argv[i + 1]) {
      opts.exportDir = path.resolve(argv[++i]);
    } else if (a === '--help' || a === '-h') {
      console.log('Usage: node build.cjs [--input <cif|vasp>] [--period abc|ab] [--out <html-path>] [--export-dir <dir>]');
      process.exit(0);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const model = fs.readFileSync(opts.input, 'utf8');
const name = path.basename(opts.input);
const d = S.analyze(model, opts.period);
const txt = f => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/^\uFEFF/, '');
let html = txt('viewer.tpl');
const replacements = {
  LIB: txt('sod.js'),
  IO: txt('exports.js'),
  APP: txt('app.js'),
  MODEL: model,
  NAME: name,
  PERIOD: opts.period,
};
for (const [id, s] of Object.entries(replacements)) {
  if (s.toLowerCase().includes('</script')) throw new Error('Invalid inline script data');
  html = html.replaceAll('@@' + id + '@@', () => s);
}
if (/@@[A-Z]+@@/.test(html)) throw new Error('Template placeholder not filled');

fs.mkdirSync(path.dirname(opts.out), { recursive: true });
fs.writeFileSync(opts.out, html, 'utf8');

if (opts.exportDir) {
  fs.mkdirSync(opts.exportDir, { recursive: true });
  const stem = name.replace(/\.(cif|vasp|poscar)$/i, '');
  for (const [key, s] of Object.entries(out.tables(d))) {
    fs.writeFileSync(path.join(opts.exportDir, `${stem}-${key}.csv`), s, 'utf8');
  }
  for (const c of d.cages) {
    fs.writeFileSync(path.join(opts.exportDir, `${stem}-cage-${c.id}.cif`), out.localCif(d, c), 'utf8');
  }
}

console.log(
  'Built',
  d.cages.length,
  'SOD cages,',
  d.rings.length,
  'periodic rings,',
  d.shared,
  'shared faces ->',
  opts.out,
  `(${html.length} chars)`
);
