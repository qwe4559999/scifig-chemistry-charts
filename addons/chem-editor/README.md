# Chemical Structure & Reaction Editor (`chem-editor`)

Optional offline-capable browser structure & reaction editor addon for SciFigStudio, powered by EPAM Ketcher 3.21.0 (Indigo WASM) plus a lightweight `SupersededBy` CDXML reaction-arrow object auditor (`cdxml.js`).

## Build Locally

Requires Node.js (v18+):

```bash
cd addons/chem-editor
npm ci --legacy-peer-deps
npm run build
```

This builds the static bundle into `addons/chem-editor/dist/` (excluded from git via `.gitignore`), which SciFigStudio's desktop router automatically mounts at `/chem/`.

## Features
- Interactive atom/bond/reaction editing with SMILES preview and atom/bond counts.
- Export & import in `KET`, `CDXML`, `CDX`, `MOL`/`RXN`, and publication `SVG`.
- `cdxml.js` traces ChemDraw `SupersededBy` chains when inspecting imported `.cdxml` reaction steps to flag broken or cyclic object references.

## Headless CLI / Agent Usage

Audit `.cdxml` reaction steps and `SupersededBy` arrow references directly in Node.js (zero npm dependencies):

```bash
node addons/chem-editor/cdxml-audit.mjs path/to/reaction.cdxml --json
```

## License & Attribution
Wrapper code is MIT-licensed. Built bundles include EPAM Ketcher 3.21.0 (`Apache-2.0`), React (`MIT`), and Vite (`MIT`); see `NOTICE` and the root `THIRD_PARTY_NOTICES.md`.
