// Merge the verbatim per-slice pulls in data/raw/ into one grounding snapshot:
//   data/cor-snapshot.json
//
// The snapshot is the server's grounding source when no live COR_MCP_TOKEN is
// set. Every record here was pulled live from cor-mcp at build time; ids and
// codes are preserved so every model citation can be validated against a real
// Cor record.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW = join(__dirname, '..', 'data', 'raw');
const OUT = join(__dirname, '..', 'data', 'cor-snapshot.json');

const MECHS = ['M1','M2','M3','M4','M5','M6','M7','M8','M9','M10','M11','M12','M13','M14','R1'];

function read(name, fallback) {
  const p = join(RAW, name);
  if (!existsSync(p)) {
    console.warn(`  ! missing ${name}`);
    return fallback;
  }
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    console.error(`  ! ${name} is not valid JSON: ${e.message}`);
    return fallback;
  }
}

// Convert a phylogenetic_age string ("~3Byr", "~50-100Myr", "~200Myr (mammalian)")
// to a numeric year count for sorting. Deepest = oldest = largest number.
function phyloYears(s) {
  if (!s || typeof s !== 'string') return 0;
  let unit = 1;
  if (/Byr/i.test(s)) unit = 1e9;
  else if (/Myr/i.test(s)) unit = 1e6;
  else if (/Kyr/i.test(s)) unit = 1e3;
  const nums = (s.match(/[\d.]+/g) || []).map(Number).filter((n) => !Number.isNaN(n));
  if (!nums.length) return 0;
  return Math.max(...nums) * unit;
}

// Flatten the nested spec tree into a flat lookup of every derivation node so
// the server can validate any cited code (OF/P/DA/DC/C/M/R).
function flattenSpecTree(tree) {
  const nodes = {};
  if (!tree) return nodes;
  let level = tree.tree || tree;
  while (level) {
    const layer = level.layer || 'unknown';
    for (const n of level.nodes || []) {
      nodes[n.code] = {
        code: n.code,
        name: n.name,
        layer,
        description: n.description,
        evidence_count: n.evidence_count,
        ...(n.tier !== undefined ? { tier: n.tier } : {}),
        ...(n.grade !== undefined ? { grade: n.grade } : {}),
        ...(n.forces_mechanism !== undefined ? { forces_mechanism: n.forces_mechanism } : {}),
      };
    }
    level = level.child;
  }
  return nodes;
}

console.log('Merging Cor snapshot from', RAW);

const dashboard = read('dashboard.json', {});
const specTreeRaw = read('spec-tree.json', {});
let mechanisms = read('mechanisms.json', []);
if (!Array.isArray(mechanisms)) mechanisms = mechanisms.mechanisms || [];

const foundationNodes = flattenSpecTree(specTreeRaw);

// Attach a numeric phylo age to each mechanism for deterministic ordering.
mechanisms = mechanisms.map((m) => ({ ...m, phylo_years: phyloYears(m.phylogenetic_age) }));

const evidenceByMechanism = {};
const extractions = {};            // id -> extraction object (deduped)
const extractionsByMechanism = {}; // code -> [ids]

for (const code of MECHS) {
  const slice = read(`${code}.json`, { evidence: [], extractions: [] });
  evidenceByMechanism[code] = slice.evidence || [];
  extractionsByMechanism[code] = [];
  for (const ex of slice.extractions || []) {
    if (ex && ex.id != null) {
      extractions[ex.id] = ex;
      extractionsByMechanism[code].push(ex.id);
    }
  }
}

// Derivation-layer extractions (P3, DA4, DA9, DC1, DC3, C6, ...).
const extractionsByFoundation = {};
const foundationsFile = read('foundations-extractions.json', {});
for (const [code, arr] of Object.entries(foundationsFile)) {
  extractionsByFoundation[code] = [];
  for (const ex of arr || []) {
    if (ex && ex.id != null) {
      extractions[ex.id] = ex;
      extractionsByFoundation[code].push(ex.id);
    }
  }
}

const snapshot = {
  meta: {
    source: 'cor-mcp (Supabase project usgsgroxdblteosyxary) via session MCP, build-time pull',
    spec_version: 'v4 FINAL',
    note: 'Verbatim snapshot of live Cor records. Ids/codes preserved for citation validation.',
  },
  dashboard,
  spec_tree: specTreeRaw.tree ? specTreeRaw : { tree: specTreeRaw },
  foundation_nodes: foundationNodes,
  mechanisms,
  evidence_by_mechanism: evidenceByMechanism,
  extractions,
  extractions_by_mechanism: extractionsByMechanism,
  extractions_by_foundation: extractionsByFoundation,
};

writeFileSync(OUT, JSON.stringify(snapshot, null, 2));

// Report + sanity checks against the canonical dashboard.
const evidenceTotal = Object.values(evidenceByMechanism).reduce((s, a) => s + a.length, 0);
console.log('\nSnapshot written:', OUT);
console.log('  mechanisms        :', mechanisms.length, mechanisms.length === 15 ? 'OK' : '!! expected 15');
console.log('  foundation_nodes  :', Object.keys(foundationNodes).length);
console.log('  evidence links    :', evidenceTotal, dashboard.mechanism_evidence ? `(dashboard says ${dashboard.mechanism_evidence})` : '');
console.log('  unique extractions:', Object.keys(extractions).length);
const missingMechs = MECHS.filter((c) => !mechanisms.find((m) => m.code === c));
if (missingMechs.length) console.warn('  !! missing mechanisms:', missingMechs.join(', '));
const noEvidence = MECHS.filter((c) => (evidenceByMechanism[c] || []).length === 0);
if (noEvidence.length) console.warn('  !! mechanisms with 0 evidence links:', noEvidence.join(', '));
