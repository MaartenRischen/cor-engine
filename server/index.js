// Cor engine — server. Holds secrets, brokers all model + Cor MCP calls,
// runs the three-stage flow: adaptive intake -> analysis -> solution map.

import 'dotenv/config';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { intakeSystem, reportSystem, INTAKE_STEP_TOOL, FINAL_REPORT_TOOL } from './prompts.js';
import { runWithControlTool, modelSlug } from './openrouter.js';
import { validateReport, repairInstruction } from './validate.js';
import { mechanismIndex, groundingSource, dashboardCounts } from './grounding.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const MAX_QUESTIONS = 7; // hard cap (task: ~5–7)

const MECH_INDEX_JSON = JSON.stringify(mechanismIndex(), null, 1);
const INTAKE_SYSTEM = intakeSystem(MECH_INDEX_JSON);
const REPORT_SYSTEM = reportSystem(MECH_INDEX_JSON);

// In-memory session store (POC). Keyed by sessionId.
const sessions = new Map();
function gc() {
  if (sessions.size <= 200) return;
  const cutoff = Date.now() - 1000 * 60 * 60;
  for (const [id, s] of sessions) if (s.touched < cutoff) sessions.delete(id);
}

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use(express.static(join(__dirname, '..', 'public')));

app.get('/api/meta', (_req, res) => {
  res.json({
    model: modelSlug(),
    grounding_source: groundingSource,
    dashboard: dashboardCounts(),
    max_questions: MAX_QUESTIONS,
  });
});

function intakeResponse(session, control) {
  return {
    sessionId: session.id,
    phase: 'intake',
    questionNumber: session.questionCount,
    maxQuestions: MAX_QUESTIONS,
    question: control.question || '',
    options: Array.isArray(control.options) ? control.options : [],
    candidateMechanisms: control.candidate_mechanisms || [],
  };
}

// Run the report stage on the current history; apply enforcement + one repair.
async function finalize(session) {
  const history = [
    ...session.history,
    { role: 'user', content: 'The interview is complete. Ground each implicated mechanism with the Cor tools, then emit final_report exactly once.' },
  ];

  let { control, history: h2, toolTrace } = await runWithControlTool({
    system: REPORT_SYSTEM,
    history,
    controlTool: FINAL_REPORT_TOOL,
    temperature: 0.3,
    max_tokens: 12000,
  });
  let groundingCalls = toolTrace.length;

  let { report, validation } = validateReport(control);

  // One repair round if hard rules were broken.
  if (!validation.passed) {
    const instruction = repairInstruction(validation);
    if (instruction) {
      const repaired = await runWithControlTool({
        system: REPORT_SYSTEM,
        history: [...h2, { role: 'user', content: instruction }],
        controlTool: FINAL_REPORT_TOOL,
        temperature: 0.25,
        max_tokens: 12000,
      });
      groundingCalls += repaired.toolTrace.length;
      const reval = validateReport(repaired.control);
      // Keep the repair only if it did not regress.
      if (reval.validation.hard_count <= validation.hard_count) {
        report = reval.report;
        validation = reval.validation;
        validation.repaired = true;
      }
    }
  }

  session.phase = 'report';
  session.touched = Date.now();

  return {
    sessionId: session.id,
    phase: 'report',
    report,
    validation,
    grounding: {
      source: groundingSource,
      lookups: groundingCalls,
      tools_used: [...new Set(toolTrace.map((t) => t.name))],
    },
    questionsAsked: session.questionCount,
  };
}

app.post('/api/start', async (req, res) => {
  try {
    const symptom = (req.body?.symptom || '').toString().trim();
    if (!symptom) return res.status(400).json({ error: 'Describe what is wrong.' });

    gc();
    const session = {
      id: randomUUID(),
      symptom,
      history: [{ role: 'user', content: `The person's complaint, verbatim: "${symptom}"` }],
      questionCount: 0,
      phase: 'intake',
      touched: Date.now(),
    };
    sessions.set(session.id, session);

    const { control, history } = await runWithControlTool({
      system: INTAKE_SYSTEM,
      history: session.history,
      controlTool: INTAKE_STEP_TOOL,
      temperature: 0.5,
      max_tokens: 1500,
    });
    session.history = history;

    // If the model is already certain (rare on turn 1), go straight to analysis.
    if (control.status === 'ready' || control.picture_clear === true) {
      session.questionCount = 0;
      return res.json(await finalize(session));
    }
    session.questionCount = 1;
    return res.json(intakeResponse(session, control));
  } catch (e) {
    console.error('[start]', e);
    return res.status(500).json({ error: e.message });
  }
});

app.post('/api/answer', async (req, res) => {
  try {
    const { sessionId, answer } = req.body || {};
    const session = sessions.get(sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found. Start over.' });
    if (session.phase === 'report') return res.status(409).json({ error: 'This session is already analyzed.' });

    const text = (answer || '').toString().trim();
    session.history.push({ role: 'user', content: text ? `Answer: ${text}` : 'Answer: (skipped)' });
    session.touched = Date.now();

    const { control, history } = await runWithControlTool({
      system: INTAKE_SYSTEM,
      history: session.history,
      controlTool: INTAKE_STEP_TOOL,
      temperature: 0.5,
      max_tokens: 1500,
    });
    session.history = history;

    // questionCount = questions actually asked. Terminate on readiness, or when
    // we have already asked the cap. Otherwise increment and ask the next one.
    const ready = control.status === 'ready' || control.picture_clear === true;
    if (ready || session.questionCount >= MAX_QUESTIONS) {
      return res.json(await finalize(session));
    }
    session.questionCount += 1;
    return res.json(intakeResponse(session, control));
  } catch (e) {
    console.error('[answer]', e);
    return res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`\nCor engine on http://localhost:${PORT}`);
  console.log(`  model:    ${modelSlug()}`);
  console.log(`  grounding: ${groundingSource}`);
  console.log('');
});
