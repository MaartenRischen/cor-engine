// Cor grounding layer.
//
// Exposes the Cor MCP tools to the runtime model and backs them with the Cor
// snapshot (data/cor-snapshot.json) — a verbatim build-time pull of the live
// Cor records, with ids/codes preserved so every citation resolves to a real
// row. No network calls, no token: the snapshot IS the grounding source.
//
// It also provides the validation primitives the server uses to ENFORCE
// grounding: a cited code or extraction_id is only accepted if it resolves to
// a real record here.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = join(__dirname, '..', 'data', 'cor-snapshot.json');

let snapshot;
try {
  snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
} catch (e) {
  console.error(`\n[grounding] Could not load ${SNAPSHOT_PATH}.`);
  console.error('[grounding] Run the snapshot build first:  npm run merge-snapshot');
  console.error(`[grounding] (${e.message})\n`);
  throw e;
}

const MECHS = snapshot.mechanisms || [];
const mechByCode = new Map(MECHS.map((m) => [m.code, m]));

// Every code that can be legitimately cited: all derivation nodes + mechanisms.
const VALID_CODES = new Set([
  ...Object.keys(snapshot.foundation_nodes || {}),
  ...MECHS.map((m) => m.code),
]);

// ── Snapshot-backed tool implementations ────────────────────────────────────
function snapGetSpecTree() {
  return snapshot.spec_tree;
}

function snapGetDashboard() {
  return snapshot.dashboard;
}

function snapSearchMechanisms({ query, tier, grade } = {}) {
  let out = MECHS.slice();
  if (tier != null) out = out.filter((m) => m.tier === tier);
  if (grade) out = out.filter((m) => (m.grade || '').toLowerCase() === String(grade).toLowerCase());
  if (query) {
    const q = String(query).toLowerCase();
    out = out.filter((m) =>
      [m.code, m.name, m.eli5, m.description, m.resolution_conditions, m.mismatch_prediction]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(q))
    );
  }
  return out;
}

function snapGetMechanism({ code } = {}) {
  const m = mechByCode.get(code);
  if (!m) return { error: `no mechanism ${code}` };
  return {
    mechanism: m,
    evidence_links: snapshot.evidence_by_mechanism[code] || [],
    extraction_ids: snapshot.extractions_by_mechanism[code] || [],
  };
}

function snapListMechanismEvidence({ mechanism_code, limit = 1000 } = {}) {
  const links = snapshot.evidence_by_mechanism[mechanism_code] || [];
  return { count: links.length, evidence: links.slice(0, limit) };
}

function snapSearchExtractions({ query, mechanism_code, foundation_code, limit = 12 } = {}) {
  let ids;
  if (mechanism_code) ids = snapshot.extractions_by_mechanism[mechanism_code] || [];
  else if (foundation_code) ids = snapshot.extractions_by_foundation[foundation_code] || [];
  else ids = Object.keys(snapshot.extractions);
  let rows = ids.map((id) => snapshot.extractions[id]).filter(Boolean);
  if (query) {
    const q = String(query).toLowerCase();
    rows = rows.filter((r) => `${r.content || ''} ${r.location || ''}`.toLowerCase().includes(q));
  }
  return { count: rows.length, extractions: rows.slice(0, limit) };
}

const SNAP_DISPATCH = {
  get_spec_tree: snapGetSpecTree,
  get_dashboard: snapGetDashboard,
  search_mechanisms: snapSearchMechanisms,
  get_mechanism: snapGetMechanism,
  list_mechanism_evidence: snapListMechanismEvidence,
  search_extractions: snapSearchExtractions,
};

// Public: execute a Cor grounding tool against the snapshot.
export async function execCorTool(name, args = {}) {
  const fn = SNAP_DISPATCH[name];
  if (!fn) return { error: `unknown cor tool ${name}` };
  return fn(args);
}

// ── Validation + ordering primitives (grounding enforcement) ────────────────
export const groundingSource = `cor-snapshot · ${snapshot.meta?.spec_version || 'v4 FINAL'}`;

export function isValidCode(code) {
  return VALID_CODES.has(code);
}

export function isValidExtractionId(id) {
  return snapshot.extractions[id] != null || snapshot.extractions[String(id)] != null;
}

export function getExtraction(id) {
  return snapshot.extractions[id] || snapshot.extractions[String(id)] || null;
}

export function getMechanism(code) {
  return mechByCode.get(code) || null;
}

export function getNode(code) {
  return (snapshot.foundation_nodes || {})[code] || mechByCode.get(code) || null;
}

// Compact mechanism index for the system prompt (metadata only — the model must
// still pull full records + extractions via tools before citing).
export function mechanismIndex() {
  return MECHS.slice()
    .sort((a, b) => a.tier - b.tier || b.phylo_years - a.phylo_years)
    .map((m) => ({
      code: m.code,
      name: m.name,
      tier: m.tier,
      grade: m.grade,
      phylogenetic_age: m.phylogenetic_age,
      eli5: m.eli5,
    }));
}

// Deepest implicated circuit first: tier ascending, then phylogenetic age desc.
export function depthRank(code) {
  const m = mechByCode.get(code);
  if (!m) return { tier: 99, phylo_years: 0 };
  return { tier: m.tier, phylo_years: m.phylo_years || 0 };
}

export function sortByDepth(items, codeOf) {
  return items.slice().sort((a, b) => {
    const ra = depthRank(codeOf(a));
    const rb = depthRank(codeOf(b));
    return ra.tier - rb.tier || rb.phylo_years - ra.phylo_years;
  });
}

export function dashboardCounts() {
  return snapshot.dashboard;
}
