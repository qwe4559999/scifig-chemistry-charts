#!/usr/bin/env node
/**
 * Zero-dependency headless Node.js CDXML reaction/object auditor.
 * Mirrors cdxml.js without requiring browser DOMParser or npm packages.
 */
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const opts = { input: null, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (!a.startsWith('-') && !opts.input) opts.input = a;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function parseAttributes(attrStr) {
  const attrs = Object.create(null);
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = m[2] !== undefined ? m[2] : m[3];
  }
  return attrs;
}

function parseXmlLight(xml) {
  const cleaned = xml
    .replace(/^\uFEFF/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const stack = [];
  let root = null;
  const tagRe = /<\s*(\/?)\s*([A-Za-z_][\w:.-]*)([\s\S]*?)(\/?)\s*>/g;
  let m;
  while ((m = tagRe.exec(cleaned)) !== null) {
    const isClose = m[1] === '/';
    const tag = m[2];
    const attrStr = m[3] || '';
    const isSelfClose = m[4] === '/';

    if (isClose) {
      if (!stack.length || stack[stack.length - 1].tag !== tag) {
        throw new Error(`Malformed XML: unexpected closing tag </${tag}>`);
      }
      stack.pop();
      continue;
    }

    const node = { tag, attrs: parseAttributes(attrStr), children: [], parent: stack[stack.length - 1] || null };
    if (!root) root = node;
    if (node.parent) node.parent.children.push(node);
    if (!isSelfClose) stack.push(node);
  }
  if (stack.length) {
    throw new Error(`Malformed XML: unclosed tag <${stack[stack.length - 1].tag}>`);
  }
  if (!root || root.tag !== 'CDXML') {
    throw new Error('CDXML parse failed: root element must be <CDXML>.');
  }
  return root;
}

function walk(node, fn, depth = 0) {
  fn(node, depth);
  for (const child of node.children) walk(child, fn, depth + 1);
}

function auditCdxml(xml) {
  const root = parseXmlLight(xml);
  const ids = new Map();
  const warnings = [];
  const counts = {
    pages: 0,
    fragments: 0,
    atoms: 0,
    bonds: 0,
    arrows: 0,
    graphics: 0,
    graphic_arrows: 0,
    steps: 0,
    superseded_elements: 0,
  };

  const fragments = [];
  const stepNodes = [];
  const supersededNodes = [];

  walk(root, node => {
    if (node.tag === 'page') counts.pages++;
    else if (node.tag === 'arrow') counts.arrows++;
    else if (node.tag === 'graphic') {
      counts.graphics++;
      if (node.attrs.GraphicType === 'Line' || node.attrs.ArrowType) counts.graphic_arrows++;
    } else if (node.tag === 'step') {
      counts.steps++;
      stepNodes.push(node);
    }

    // Track all IDs inside <page> (matching `page [id]` in cdxml.js)
    let insidePage = false;
    for (let p = node.parent; p; p = p.parent) {
      if (p.tag === 'page') {
        insidePage = true;
        break;
      }
    }
    if (insidePage && node.attrs.id) {
      const id = node.attrs.id;
      if (ids.has(id)) warnings.push(`Duplicate object id: ${id}`);
      else ids.set(id, node);
    }
    if (node.attrs.SupersededBy) {
      counts.superseded_elements++;
      supersededNodes.push(node);
    }
  });

  // Collect fragments and direct atom/bond children (closest('fragment') === f)
  walk(root, node => {
    if (node.tag !== 'fragment') return;
    counts.fragments++;
    const atoms = [];
    const bonds = [];
    const collectDirect = cur => {
      for (const ch of cur.children) {
        if (ch.tag === 'fragment') continue;
        if (ch.tag === 'n') atoms.push(ch);
        else if (ch.tag === 'b') bonds.push(ch);
        collectDirect(ch);
      }
    };
    collectDirect(node);
    counts.atoms += atoms.length;
    counts.bonds += bonds.length;

    const atomIds = new Set(atoms.map(a => a.attrs.id).filter(Boolean));
    const edges = bonds.map(b => {
      const B = b.attrs.B;
      const E = b.attrs.E;
      if (!atomIds.has(B) || !atomIds.has(E)) {
        warnings.push(`Bond endpoint outside fragment: bond ${b.attrs.id || '(no id)'} (${B}->${E})`);
      }
      return { B, E, order: b.attrs.Order || '1' };
    });
    fragments.push({
      id: node.attrs.id || null,
      atom_count: atoms.length,
      bond_count: edges.length,
    });
  });

  const chase = (startId, kind) => {
    const chain = [];
    const seen = new Set();
    let id = startId;
    for (;;) {
      chain.push(id);
      const el = ids.get(id);
      if (!el) {
        warnings.push(`Missing referenced id: ${id}`);
        break;
      }
      if (seen.has(id)) {
        warnings.push(`Cyclic SupersededBy reference: ${id}`);
        break;
      }
      seen.add(id);
      if (el.attrs.SupersededBy) {
        id = el.attrs.SupersededBy;
        continue;
      }
      if (kind === 'arrow' && !['arrow', 'graphic'].includes(el.tag)) {
        warnings.push(`Unexpected arrow target type <${el.tag}> for id ${id}`);
      }
      if (kind === 'fragment' && !['fragment', 'group'].includes(el.tag)) {
        warnings.push(`Unexpected fragment target type <${el.tag}> for id ${id}`);
      }
      break;
    }
    return chain;
  };

  const steps = stepNodes.map(s => {
    const refs = (attr, kind) =>
      (s.attrs[attr] || '')
        .split(/\s+/)
        .filter(Boolean)
        .map(id => chase(id, kind));
    return {
      reactants: refs('ReactionStepReactants', 'fragment'),
      products: refs('ReactionStepProducts', 'fragment'),
      arrows: refs('ReactionStepArrows', 'arrow'),
    };
  });

  // Also audit any standalone SupersededBy references not visited by <step>
  const supersededChains = supersededNodes.map(n => {
    const src = n.attrs.id || '(anonymous)';
    const chain = n.attrs.id ? chase(n.attrs.id, 'any') : [src, ...chase(n.attrs.SupersededBy, 'any')];
    return { from: src, tag: n.tag, chain, resolved: chain[chain.length - 1] };
  });

  // Deduplicate identical warning strings while preserving order
  const uniqueWarnings = [...new Set(warnings)];

  return {
    creator: root.attrs.CreationProgram || 'unknown',
    counts,
    fragments,
    steps,
    superseded_chains: supersededChains,
    warnings: uniqueWarnings,
    valid: uniqueWarnings.length === 0,
  };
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
      console.log(JSON.stringify({ ok: false, error: 'Missing input file. Usage: node cdxml-audit.mjs <file.cdxml> [--json]' }));
      process.exit(1);
    }
    console.log('Usage: node cdxml-audit.mjs <file.cdxml> [--json]');
    process.exit(0);
  }

  try {
    const filePath = path.resolve(opts.input);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Input file not found: ${opts.input}`);
    }
    const xml = fs.readFileSync(filePath, 'utf8');
    const report = auditCdxml(xml);
    const out = { ok: true, file: path.basename(filePath), ...report };
    if (opts.json) {
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.log(
        `${out.file} (${out.creator}): ${out.counts.pages} page(s), ${out.counts.fragments} fragment(s), ` +
          `${out.counts.atoms} atoms, ${out.counts.bonds} bonds, ${out.counts.steps} reaction step(s), ` +
          `${out.counts.arrows} arrow(s), ${out.counts.graphics} graphic(s), ${out.warnings.length} warning(s)`
      );
      if (out.warnings.length) {
        for (const w of out.warnings) console.log(`  WARN: ${w}`);
      }
    }
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
    process.exit(1);
  }
}

main();
