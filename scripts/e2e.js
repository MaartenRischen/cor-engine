// End-to-end smoke test: drives a full intake -> report against the live model.
const BASE = process.env.BASE || 'http://localhost:3077';
const SYMPTOM = process.argv[2] ||
  "I lie awake for hours every night. I'm exhausted but my mind won't switch off - it replays conversations and money worries, and I end up scrolling my phone in the dark until 2am. I live alone.";

async function post(path, body) {
  const r = await fetch(BASE + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || r.status);
  return d;
}

// Plausible per-turn answers so the interview has something coherent to narrow.
const SCRIPTED = [
  'Racing thoughts - I keep replaying work conflicts and comparing myself to colleagues who are ahead of me.',
  'I scroll my phone in bed with the lights off, usually until 1 or 2am.',
  'I live alone and most days I do not have a real conversation with anyone I trust.',
  'Mornings are dark - I leave for work before sunrise and sit under office lighting all day.',
  'Yes, the worry is mostly about falling behind and what people think of me.',
  'No regular physical contact with anyone. Months.',
  'Caffeine in the afternoon, yes.',
];

(async () => {
  let data = await post('/api/start', { symptom: SYMPTOM });
  let i = 0;
  while (data.phase === 'intake') {
    console.log(`\nQ${data.questionNumber}/${data.maxQuestions}: ${data.question}`);
    if (data.options?.length) console.log('   options:', data.options.join(' | '));
    console.log('   candidates:', (data.candidateMechanisms || []).map((c) => `${c.code}:${c.leaning}`).join('  '));
    const envAnswers = JSON.parse(process.env.ANSWERS || '[]');
    const answer = envAnswers[i] || SCRIPTED[i] || data.options?.[0] || 'Yes.';
    console.log('   >>', answer);
    data = await post('/api/answer', { sessionId: data.sessionId, answer });
    i++;
  }

  console.log('\n================= REPORT =================');
  const r = data.report, v = data.validation;
  console.log('SUMMARY:', r.organism_summary);
  console.log('\nGROUNDING:', JSON.stringify({ source: data.grounding?.source, lookups: data.grounding?.lookups, ...v.grounding, passed: v.passed, repaired: v.repaired }));
  console.log('TOOLS USED:', (data.grounding?.tools_used || []).join(', '));
  if (v.flags?.length) { console.log('FLAGS:'); v.flags.forEach((f) => console.log(`  [${f.severity}] ${f.rule}: ${f.detail}`)); }

  console.log('\nIMPLICATED (depth-ordered):');
  for (const m of r.implicated_mechanisms || []) {
    console.log(`  ${m.code} ${m.name} | T${m.tier} ${m.phylogenetic_age} | ${m.state} | openloop=${m.open_loop?.present} | conf=${m.confidence}`);
    console.log(`     spec: ${(m.spec_citations || []).map((c) => c.code + (c.valid ? '' : '✗')).join(' ')} | evidence: ${(m.evidence_citations || []).map((c) => '#' + c.extraction_id + (c.valid ? '✓' : '✗')).join(' ')}`);
  }

  console.log('\nSOLUTION MAP ORDER:', (r.solution_map?.groups || []).map((g) => `${g.mechanism_code}(T${g.tier})`).join(' -> '));
  console.log('GOV NOTE:', r.solution_map?.governing_note);
  for (const g of r.solution_map?.groups || []) {
    console.log(`\n  [${g.mechanism_code} ${g.mechanism_name}]  resolves: ${(g.resolution_condition || '').slice(0, 90)}...`);
    for (const s of g.solutions || []) {
      const sub = s.subtraction ? `  (−${s.subtraction} +${s.substitution})` : '';
      console.log(`     ${s.lane}: ${s.action}${sub}  [→${s.mechanism_target} ${(s.spec_basis || []).join(',')}]`);
    }
  }
  const rej = r.solution_map?.rejected_tech || [];
  if (rej.length) { console.log('\nREJECTED TECH:'); rej.forEach((t) => console.log(`  ✕ ${t.proposal} (${t.mechanism_code}) - ${t.reason}`)); }
  console.log('\nquestionsAsked:', data.questionsAsked);
})().catch((e) => { console.error('E2E FAILED:', e.message); process.exit(1); });
