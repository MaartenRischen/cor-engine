// Grounding + rule enforcement for the final report.
//
// The four solution-map rules and the grounding mandate are checked here in
// code, not left to the prompt:
//   - every cited code / extraction_id must resolve to a real Cor record
//   - subtraction requires substitution
//   - solutions are environment-side (no cortical-override advice — DC3)
//   - solutions do not substitute across mechanisms (DA9)
//   - tech must not proxy a deep social circuit (M3/M9/M11/M14)
// Groups are re-ordered deepest-first as a hard normalization.

import {
  isValidCode,
  isValidExtractionId,
  getExtraction,
  getMechanism,
  getNode,
  sortByDepth,
  groundingSource,
} from './grounding.js';

const DEEP_SOCIAL = new Set(['M3', 'M9', 'M11', 'M14']);

const OVERRIDE_PATTERNS = [
  /\bresist\b/i,
  /\bwill ?power\b/i,
  /\bself[- ]?control\b/i,
  /\btry harder\b/i,
  /\bpush through\b/i,
  /\bstay strong\b/i,
  /\bgrit\b/i,
  /\b(build|use|more|exercise|muster)\s+(willpower|discipline|self[- ]?control)\b/i,
  /\bdiscipline yourself\b/i,
  /\bjust stop\b/i,
  /\bforce yourself\b/i,
];

const PROXY_TECH_PATTERNS = [
  /\bA\.?I\.?\b/i,
  /\bchat ?bot\b/i,
  /\bcompanion\b/i,
  /\bvirtual (friend|partner|companion|relationship)\b/i,
  /\bdigital (friend|companion|partner)\b/i,
  /\bavatar\b/i,
  /\breplika\b/i,
  /\bcharacter\.?ai\b/i,
  /\b(talk|chat) to an? (app|ai|bot)\b/i,
];

function matchAny(text, patterns) {
  return patterns.some((p) => p.test(text || ''));
}

// Some models emit nested object/array params as JSON-encoded strings. Coerce
// the report into its real shape before validating.
function asValue(v, fallback) {
  if (v == null) return fallback;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        return JSON.parse(t);
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
  return v;
}
const asArr = (v) => {
  const o = asValue(v, []);
  return Array.isArray(o) ? o : [];
};

function normalizeReport(raw) {
  const r = structuredClone(raw) || {};
  r.implicated_mechanisms = asArr(r.implicated_mechanisms);
  for (const m of r.implicated_mechanisms) {
    m.spec_citations = asArr(m.spec_citations);
    m.evidence_citations = asArr(m.evidence_citations);
    m.open_loop = asValue(m.open_loop, { present: false });
  }
  r.solution_map = asValue(r.solution_map, {});
  r.solution_map.groups = asArr(r.solution_map.groups);
  for (const g of r.solution_map.groups) g.solutions = asArr(g.solutions);
  r.solution_map.rejected_tech = asArr(r.solution_map.rejected_tech);
  return r;
}

export function validateReport(rawReport) {
  const report = normalizeReport(rawReport);
  const flags = [];
  let evidenceTotal = 0;
  let evidenceValid = 0;
  let specTotal = 0;
  let specValid = 0;

  const implicated = Array.isArray(report.implicated_mechanisms) ? report.implicated_mechanisms : [];

  for (const m of implicated) {
    // Mechanism code itself must be real.
    const mech = getMechanism(m.code);
    if (!mech) {
      flags.push({ severity: 'hard', rule: 'grounding', detail: `Implicated mechanism ${m.code} is not a real Cor mechanism code.`, location: m.code });
    } else {
      // Backfill authoritative tier/age from the record (don't trust the model's copy).
      m.tier = mech.tier;
      m.phylogenetic_age = mech.phylogenetic_age;
      m.name = mech.name;
    }

    // spec_citations
    m.spec_citations = (m.spec_citations || []).map((code) => {
      specTotal += 1;
      const node = getNode(code);
      const valid = isValidCode(code);
      if (valid) specValid += 1;
      else flags.push({ severity: 'soft', rule: 'grounding', detail: `Cited spec code ${code} does not exist.`, location: `${m.code}.spec_citations` });
      return { code, valid, name: node?.name || null, layer: node?.layer || null };
    });

    // evidence_citations — validate ids and backfill real provenance.
    let mechValidEvidence = 0;
    m.evidence_citations = (m.evidence_citations || []).map((c) => {
      evidenceTotal += 1;
      const valid = isValidExtractionId(c.extraction_id);
      const rec = valid ? getExtraction(c.extraction_id) : null;
      if (valid) {
        evidenceValid += 1;
        mechValidEvidence += 1;
      } else {
        flags.push({ severity: 'soft', rule: 'grounding', detail: `Cited extraction_id ${c.extraction_id} is not a real Cor record.`, location: `${m.code}.evidence_citations` });
      }
      return {
        ...c,
        valid,
        // authoritative provenance from the snapshot, not the model's claim
        work_id: rec ? rec.work_id : c.work_id,
        quality: rec ? rec.evidence_quality : c.quality,
        verified_snippet: rec ? (rec.content || '').slice(0, 240) : null,
      };
    });

    if (mech && mechValidEvidence === 0) {
      flags.push({ severity: 'hard', rule: 'grounding', detail: `Mechanism ${m.code} is asserted with zero valid evidence citations.`, location: m.code });
    }

    // Thin-evidence honesty: if the record grade is moderate / low and the model
    // did not downgrade, flag soft.
    if (mech && (mech.grade === 'moderate') && m.confidence === 'high') {
      flags.push({ severity: 'soft', rule: 'confidence', detail: `${m.code} grade is "${mech.grade}" but confidence is "high"; spec says downgrade thin evidence.`, location: m.code });
    }
  }

  // ── Solution map ──────────────────────────────────────────────────────────
  const sm = report.solution_map || {};
  const groups = Array.isArray(sm.groups) ? sm.groups : [];

  for (const g of groups) {
    const mech = getMechanism(g.mechanism_code);
    if (mech) {
      g.mechanism_name = mech.name;
      g.tier = mech.tier;
      g.phylogenetic_age = mech.phylogenetic_age;
      // Authoritative resolution condition from the live record (not the model's paraphrase).
      if (mech.resolution_conditions) g.resolution_condition = mech.resolution_conditions;
    } else {
      flags.push({ severity: 'hard', rule: 'grounding', detail: `Solution group mechanism ${g.mechanism_code} is not a real Cor mechanism.`, location: 'solution_map' });
    }

    for (const s of g.solutions || []) {
      const text = `${s.action || ''} ${s.substitution || ''} ${s.resolution_basis || ''}`;

      // Rule 2: subtraction requires substitution.
      if (s.subtraction && s.subtraction.trim() && !(s.substitution && s.substitution.trim())) {
        flags.push({ severity: 'hard', rule: 'subtraction_without_substitution', detail: `"${(s.action || '').slice(0, 80)}" removes "${s.subtraction}" without naming a substitution — leaves the loop open.`, location: g.mechanism_code });
      }

      // Rule 1: environment-side only (DC3) — no cortical-override advice.
      if (matchAny(text, OVERRIDE_PATTERNS)) {
        flags.push({ severity: 'hard', rule: 'cortical_override', detail: `"${(s.action || '').slice(0, 90)}" instructs the person to override rather than changing the input (DC3).`, location: g.mechanism_code });
      }

      // Rule 3: mechanism-specific resolution (DA9) — no cross-mechanism substitution.
      const target = s.mechanism_target;
      const allowed = target === g.mechanism_code || (g.mechanism_code === 'M3' && target === 'R1');
      if (target && !allowed) {
        flags.push({ severity: 'hard', rule: 'cross_mechanism_substitution', detail: `Solution in the ${g.mechanism_code} lane targets ${target} (DA9: resolution conditions are not interchangeable).`, location: g.mechanism_code });
      }

      // Rule 4: tech must not proxy a deep social circuit.
      if (s.lane === 'tech' && DEEP_SOCIAL.has(g.mechanism_code) && matchAny(text, PROXY_TECH_PATTERNS)) {
        flags.push({ severity: 'hard', rule: 'tech_proxy_deep_circuit', detail: `Tech solution for ${g.mechanism_code} looks like a proxy ("${(s.action || '').slice(0, 70)}"); an AI/companion must not occupy a deep social slot. Move to rejected_tech.`, location: g.mechanism_code });
      }
    }
  }

  // Validate rejected_tech codes (advisory only).
  for (const r of sm.rejected_tech || []) {
    if (r.mechanism_code && !getMechanism(r.mechanism_code)) {
      flags.push({ severity: 'soft', rule: 'grounding', detail: `rejected_tech references unknown mechanism ${r.mechanism_code}.`, location: 'rejected_tech' });
    }
  }

  // Hard normalization: order deepest implicated circuit first.
  report.solution_map.groups = sortByDepth(groups, (g) => g.mechanism_code);
  report.implicated_mechanisms = sortByDepth(implicated, (m) => m.code);

  const hard = flags.filter((f) => f.severity === 'hard');
  const validation = {
    grounding_source: groundingSource,
    passed: hard.length === 0,
    grounding: {
      evidence_citations: evidenceTotal,
      evidence_valid: evidenceValid,
      spec_citations: specTotal,
      spec_valid: specValid,
    },
    flags,
    hard_count: hard.length,
    soft_count: flags.length - hard.length,
  };

  return { report, validation };
}

// A compact instruction listing the hard violations, for one repair round.
export function repairInstruction(validation) {
  const hard = validation.flags.filter((f) => f.severity === 'hard');
  if (!hard.length) return null;
  const lines = hard.map((f, i) => `${i + 1}. [${f.rule}] ${f.detail}`);
  return `Your final_report violated the framework's hard rules. Fix ONLY these and re-emit final_report (call it exactly once):

${lines.join('\n')}

Rules to satisfy: every subtraction names a substitution; every solution changes the input (no override/willpower/resist — DC3); every solution's mechanism_target equals its group mechanism (DA9); tech must not proxy a deep social circuit (M3/M9/M11/M14) — reject such proposals into rejected_tech; every implicated mechanism cites at least one real extraction_id (use search_extractions to get real ids). Keep everything that was already correct.`;
}
