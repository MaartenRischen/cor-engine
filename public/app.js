'use strict';

// ── tiny DOM helper ─────────────────────────────────────────────
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'title') e.title = v;
      else e.setAttribute(k, v);
    }
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
}
const $ = (s) => document.querySelector(s);

// ── state ───────────────────────────────────────────────────────
let sessionId = null;

const EXAMPLES = [
  "I lie awake for hours. Exhausted but can't switch off.",
  "I scroll for hours and feel emptier afterward.",
  "I have plenty of followers but no one to call at 2am.",
  "I work hard but nothing I do seems to matter.",
  "I eat when I'm not hungry and can't stop.",
];

const LANE_TITLES = { real_world: 'Real-world', structural_social: 'Structural / social', tech: 'Tech' };
const STATE_LABEL = { proxied: 'Proxied', starved: 'Starved', over_activated: 'Over-activated', mixed: 'Mixed' };

function showView(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $('#view-' + name).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function overlay(on, text) {
  if (text) $('#overlay-text').textContent = text;
  $('#overlay').classList.toggle('active', on);
}
function showError(where, msg) {
  const banner = h('div', { class: 'error-banner', text: 'Error: ' + msg });
  where.prepend(banner);
  setTimeout(() => banner.remove(), 8000);
}

async function api(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: 'bad response' }));
  if (!res.ok) throw new Error(data.error || res.status);
  return data;
}

// ── meta footer ─────────────────────────────────────────────────
async function loadMeta() {
  try {
    const m = await fetch('/api/meta').then((r) => r.json());
    const d = m.dashboard || {};
    $('#ground-footer').innerHTML =
      `model <b>${m.model}</b> &nbsp;·&nbsp; grounding <b>${m.grounding_source}</b> &nbsp;·&nbsp; ` +
      `<b>${d.mechanisms || 15}</b> mechanisms · <b>${d.mechanism_evidence || ''}</b> evidence links · ` +
      `<b>${d.extractions || ''}</b> extractions · <b>${d.works || ''}</b> works`;
  } catch { /* offline meta is non-fatal */ }
}

function loadExamples() {
  const box = $('#examples');
  EXAMPLES.forEach((ex) =>
    box.append(h('button', { class: 'example-chip', text: ex, onclick: () => { $('#symptom').value = ex; } }))
  );
}

// ── intake ──────────────────────────────────────────────────────
function renderIntake(data) {
  $('#qcount').textContent = `QUESTION ${data.questionNumber} / ${data.maxQuestions}`;
  $('#progress-fill').style.width = Math.min(100, (data.questionNumber / data.maxQuestions) * 100) + '%';
  $('#question').textContent = data.question || '-';

  const opts = $('#options');
  opts.replaceChildren();
  (data.options || []).forEach((opt, i) => {
    opts.append(
      h('button', { class: 'option', onclick: () => submitAnswer(opt) },
        h('span', { class: 'opt-mark', text: String.fromCharCode(65 + i) }), opt)
    );
  });

  const cand = $('#candidates');
  cand.replaceChildren();
  const list = (data.candidateMechanisms || []).slice().sort((a, b) => {
    const order = { strong: 0, possible: 1, ruling_out: 2 };
    return (order[a.leaning] ?? 3) - (order[b.leaning] ?? 3);
  });
  if (!list.length) cand.append(h('div', { class: 'panel-foot', text: 'Mapping the complaint…' }));
  list.forEach((c) => {
    cand.append(
      h('div', { class: 'cand ' + (c.leaning || ''), title: c.why || '' },
        h('span', { class: 'cand-code', text: c.code }),
        h('span', { class: 'cand-name', text: c.name || '' }),
        h('span', { class: 'cand-lean', text: (c.leaning || '').replace('_', ' ') }))
    );
  });
  $('#panel-foot').textContent = 'Each question narrows which evolved mechanism is in mismatch.';

  $('#answer').value = '';
  $('#answer').focus();
  showView('intake');
}

async function submitAnswer(answer) {
  overlay(true, 'Reading your answer against the spec…');
  try {
    const data = await api('/api/answer', { sessionId, answer });
    routeStep(data);
  } catch (e) {
    showError($('.intake-main'), e.message);
  } finally {
    overlay(false);
  }
}

// ── report ──────────────────────────────────────────────────────
function specChip(c) {
  return h('span', {
    class: 'spec-chip' + (c.valid ? '' : ' invalid'),
    text: c.code,
    title: c.valid ? `${c.code}${c.name ? ' - ' + c.name : ''}${c.layer ? ' (' + c.layer + ')' : ''}` : `${c.code} - not a real Cor record`,
  });
}

function evidenceRow(c) {
  const verified = c.valid;
  return h('div', { class: 'evidence' + (verified ? '' : ' invalid') },
    h('div', { class: 'evidence-meta' },
      h('span', { text: `extraction #${c.extraction_id}` }),
      c.work_id != null ? h('span', { text: `work #${c.work_id}` }) : null,
      c.quality ? h('span', { text: c.quality }) : null,
      h('span', { class: verified ? 'verified' : 'unverified', text: verified ? '✓ verified against Cor' : '✗ no matching record' })),
    h('div', { class: 'evidence-snip', text: c.verified_snippet || c.snippet || '' }));
}

function mechCard(m) {
  const card = h('div', { class: 'mech-card' });
  card.append(
    h('div', { class: 'mech-top' },
      h('span', { class: 'code-chip', text: m.code }),
      h('span', { class: 'mech-name', text: m.name }),
      m.tier ? h('span', { class: 'tier-badge tier-' + m.tier, text: 'Tier ' + m.tier }) : null,
      m.phylogenetic_age ? h('span', { class: 'phylo', text: m.phylogenetic_age }) : null)
  );

  const stateRow = h('div', { class: 'state-row' },
    m.state ? h('span', { class: 'state-tag state-' + m.state, text: STATE_LABEL[m.state] || m.state }) : null,
    (m.open_loop && m.open_loop.present) ? h('span', { class: 'state-tag openloop-tag', text: 'Open loop · DC1' }) : null,
    m.confidence ? h('span', { class: 'conf-tag conf-' + m.confidence, text: 'confidence: ' + m.confidence }) : null);
  card.append(stateRow);

  card.append(h('p', { class: 'mech-body', text: m.state_explanation || '' }));
  if (m.open_loop && m.open_loop.present && m.open_loop.description)
    card.append(h('div', { class: 'openloop-line', text: 'Open loop - ' + m.open_loop.description }));
  if (m.confidence === 'downgraded' && m.confidence_reason)
    card.append(h('div', { class: 'openloop-line', text: 'Confidence downgraded - ' + m.confidence_reason }));

  if ((m.spec_citations || []).length) {
    const row = h('div', { class: 'cite-row' }, h('span', { class: 'cite-label', text: 'spec' }));
    m.spec_citations.forEach((c) => row.append(specChip(c)));
    card.append(row);
  }
  if ((m.evidence_citations || []).length) {
    const list = h('div', { class: 'evidence-list' });
    m.evidence_citations.forEach((c) => list.append(evidenceRow(c)));
    card.append(list);
  }
  return card;
}

function solutionEl(s) {
  const wrap = h('div', { class: 'sol' });
  wrap.append(h('div', { class: 'sol-action', text: s.action || '' }));
  if (s.subtraction && s.subtraction.trim()) {
    wrap.append(h('div', { class: 'sub-sub' },
      h('div', { class: 'sub-line' }, h('span', { class: 'mark', text: '− ' }), 'removes: ' + s.subtraction),
      s.substitution ? h('div', { class: 'subst-line' }, h('span', { class: 'mark', text: '+ ' }), 'true referent: ' + s.substitution) : null));
  } else if (s.substitution && s.substitution.trim()) {
    wrap.append(h('div', { class: 'sub-sub' },
      h('div', { class: 'subst-line' }, h('span', { class: 'mark', text: '+ ' }), s.substitution)));
  }
  const meta = h('div', { class: 'sol-meta' });
  if (s.mechanism_target) meta.append(h('span', { class: 'sol-basis', text: '→ ' + s.mechanism_target }));
  (s.spec_basis || []).forEach((b) => meta.append(h('span', { class: 'sol-basis', text: b })));
  if (s.confidence) meta.append(h('span', { class: 'conf-tag conf-' + s.confidence, text: s.confidence }));
  wrap.append(meta);
  return wrap;
}

function solGroup(g) {
  const grp = h('div', { class: 'sol-group' });
  grp.append(h('div', { class: 'sol-group-head' },
    h('span', { class: 'code-chip', text: g.mechanism_code }),
    h('span', { class: 'mech-name', text: g.mechanism_name || '' }),
    g.tier ? h('span', { class: 'tier-badge tier-' + g.tier, text: 'Tier ' + g.tier }) : null,
    g.phylogenetic_age ? h('span', { class: 'phylo', text: g.phylogenetic_age }) : null));
  if (g.resolution_condition)
    grp.append(h('div', { class: 'resolution' }, h('b', { text: 'Resolves when: ' }), g.resolution_condition));

  const lanes = h('div', { class: 'lanes' });
  ['real_world', 'structural_social', 'tech'].forEach((laneKey) => {
    const sols = (g.solutions || []).filter((s) => s.lane === laneKey);
    const lane = h('div', { class: 'lane ' + laneKey }, h('div', { class: 'lane-title', text: LANE_TITLES[laneKey] }));
    if (!sols.length) lane.append(h('div', { class: 'lane-empty', text: '-' }));
    else sols.forEach((s) => lane.append(solutionEl(s)));
    lanes.append(lane);
  });
  grp.append(lanes);
  return grp;
}

function renderReport(data) {
  const root = $('#report-root');
  root.replaceChildren();
  const r = data.report || {};
  const v = data.validation || {};

  // head
  const head = h('div', { class: 'report-head' },
    h('div', { class: 'report-eyebrow', text: 'COR ANALYSIS' }),
    h('div', { class: 'organism-summary', text: r.organism_summary || '' }));
  root.append(head);

  // grounding / rule-check bar
  const g = v.grounding || {};
  const bar = h('div', { class: 'ground-bar' },
    h('span', { class: 'ground-badge ' + (v.passed ? 'ok' : 'warn'), text: v.passed ? 'No rule flags · grounding verified' : (v.hard_count + ' RULE FLAG(S)') }),
    h('span', { class: 'ground-item' }, 'grounding ', h('b', { text: data.grounding ? data.grounding.source : (v.grounding_source || '') })),
    data.grounding ? h('span', { class: 'ground-item' }, h('b', { text: data.grounding.lookups }), ' live Cor lookups') : null,
    h('span', { class: 'ground-item' }, 'evidence ', h('b', { text: `${g.evidence_valid}/${g.evidence_citations}` }), ' verified'),
    h('span', { class: 'ground-item' }, 'spec codes ', h('b', { text: `${g.spec_valid}/${g.spec_citations}` }), ' valid'),
    v.repaired ? h('span', { class: 'ground-item' }, h('b', { text: 'auto-repaired' })) : null);
  root.append(bar);

  if ((v.flags || []).length) {
    const flags = h('div', { class: 'flags' });
    v.flags.slice().sort((a, b) => (a.severity === 'hard' ? -1 : 1)).forEach((f) =>
      flags.append(h('div', { class: 'flag ' + f.severity, text: `[${f.severity}] ${f.rule}: ${f.detail}` })));
    root.append(flags);
  }

  // implicated mechanisms
  root.append(h('div', { class: 'section-label', text: 'Implicated mechanisms · deepest circuit first' }));
  (r.implicated_mechanisms || []).forEach((m) => root.append(mechCard(m)));

  // solution map
  const sm = r.solution_map || {};
  root.append(h('div', { class: 'section-label', text: 'Solution map · environment-side, mechanism-specific' }));
  if (sm.governing_note) root.append(h('div', { class: 'gov-note', text: sm.governing_note }));
  (sm.groups || []).forEach((grp) => root.append(solGroup(grp)));

  if ((sm.rejected_tech || []).length) {
    const rej = h('div', { class: 'rejected' }, h('div', { class: 'rejected-title', text: 'Rejected - tech that would proxy a deep circuit' }));
    sm.rejected_tech.forEach((t) =>
      rej.append(h('div', { class: 'reject-item' },
        h('div', { class: 'reject-proposal' }, h('span', { class: 'x', text: '✕' }), t.proposal + (t.mechanism_code ? `  (${t.mechanism_code})` : '')),
        h('div', { class: 'reject-reason', text: t.reason }),
        (t.spec_basis || []).length ? h('div', { class: 'cite-row' }, ...t.spec_basis.map((b) => h('span', { class: 'sol-basis', text: b }))) : null)));
    root.append(rej);
  }

  showView('report');
}

// ── routing ─────────────────────────────────────────────────────
function routeStep(data) {
  sessionId = data.sessionId || sessionId;
  if (data.phase === 'report') renderReport(data);
  else renderIntake(data);
}

// ── wire up ─────────────────────────────────────────────────────
$('#begin').addEventListener('click', async () => {
  const symptom = $('#symptom').value.trim();
  if (!symptom) { $('#symptom').focus(); return; }
  overlay(true, 'Mapping the complaint to candidate mechanisms…');
  try {
    const data = await api('/api/start', { symptom });
    routeStep(data);
  } catch (e) {
    showError($('.intake-card'), e.message);
  } finally {
    overlay(false);
  }
});

$('#send').addEventListener('click', () => submitAnswer($('#answer').value.trim()));
$('#answer').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAnswer($('#answer').value.trim()); });
$('#restart').addEventListener('click', () => { sessionId = null; $('#symptom').value = ''; showView('landing'); });

loadMeta();
loadExamples();
