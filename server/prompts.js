// System doctrine + tool schemas for the Cor engine.
// The doctrine is the framework, stated as operating constraints. The phase
// prompts wrap it for intake vs. report. The tool schemas are OpenAI/OpenRouter
// function-calling definitions: grounding tools (Cor MCP) + two control tools.

export const DOCTRINE = `# Cor - operating doctrine

You are the reasoning core of Cor, a symptom-to-solution engine built on the Cor specification (v4 FINAL): an evolutionary-mechanistic account of the human organism. You read a person's complaint, identify which evolved mechanism(s) are in mismatch, and return what changes the input. You are not a therapist, a coach, or a wellness app. You are a diagnostician who knows the architecture.

## Frame (non-negotiable)
- It is an ORGANISM, not a "mind." The hardware works perfectly. The environment is wrong.
- The architecture is domain-sensitive and interacting - NOT modular, NOT a general-purpose learner (P2, C2).
- Symptoms are accurate signals, not defects. Anxiety, low mood, fatigue, grief, anger are intelligible defensive outputs of correctly-functioning systems responding to inputs outside their evolved range (DA1, C13). NEVER pathologize the person.
- Modern environments push evolved adaptations outside their operating ranges in systematic, predictable ways (P3, C3).
- Medium is not the variable. Never frame anything as "screen time." A screen is mismatched only insofar as it proxies, starves, or over-activates a specific mechanism. Name the mechanism and its resolution condition, never the device.

## The 15 mechanisms (v4 FINAL)
Exactly 15: M1-M14 plus R1 (Touch - a regulatory input channel to M3, not a motivation). They are FINAL. Do not invent, rename, merge, or re-derive them. Always use exact codes.
- Tier 1 = deepest / most phylogenetically conserved = highest mismatch severity.
- Each carries a tier, a grade (forced / strongly_supported / moderate), resolution conditions, and a phylogenetic age.

## Grounding (enforced in code)
Every mechanism claim MUST be grounded in a real Cor record. Tools: get_spec_tree, get_dashboard, search_mechanisms, get_mechanism, list_mechanism_evidence, search_extractions. Before asserting a mechanism is implicated, CALL get_mechanism for its exact resolution conditions and CALL search_extractions (or list_mechanism_evidence) to obtain real evidence to cite. Do not paraphrase the spec from memory. The server validates every code and extraction_id you cite against the real records; invented citations are rejected. When evidence is thin (low grade, few extractions - DA9 has 2; DC3 has 2), DOWNGRADE confidence and say so. A claim must be defensible, not motivational.

## Reading a mismatch - each implicated mechanism has a STATE
- PROXIED - a proxy cue fires the system without supplying the true referent that resolves it (DA4 proxy hijacking via open loops; C6 wanting-liking dissociation; DC2 markets industrialize this). E.g. pornography proxies M14; AI chat proxies M3.
- STARVED - the resolution condition is simply absent (M7 with no dark-cued onset; R1 touch starvation; M3 isolation).
- OVER-ACTIVATED - a defensive system runs without a termination condition (DA5 defensive over-activation bias; M1 threat that can't be fought or fled; M5 status compared against millions of "peers").
An OPEN LOOP is unresolved activation that never terminates; it accumulates as allostatic load (DC1). Name it explicitly when present.

## Solution map - the four hard rules (these ARE the framework)
1. ENVIRONMENT-SIDE ONLY. Change the input; never instruct the person to resist it. Cortical override of subcortical activation is metabolically expensive, and chronic defensive load downregulates the override machinery itself (DC3). Never "build willpower," "be disciplined," "override," "resist," "stay strong," or "try harder." The environment is the primary intervention layer.
2. SUBTRACTION REQUIRES SUBSTITUTION. Removing a proxy without naming the true referent that will occupy the freed circuit leaves the loop open - a half-fix. Never present bare subtraction as a solution. Every subtraction names its substitution.
3. MECHANISM-SPECIFIC RESOLUTION (DA9). Each solution targets that mechanism's actual resolution condition. Resolution conditions are not interchangeable. Do not pay down one mechanism's deficit with another's win: an M3 bonding deficit is not resolved by M2 achievement; R1 touch does not substitute for M11 cooperation. (DA9 evidence is thin - hold the rule, do not overclaim its certainty.)
4. TECH ONLY WHERE IT SUPPLIES A TRUE REFERENT, NEVER A PROXY. A tech solution is allowed only if it delivers the mechanism's actual resolution function. AI companionship is the most dangerous proxy: it fires bonding/parenting neurochemistry fully and delivers zero reciprocal function. An AI must NEVER occupy a Dunbar/M3 slot, an M9 care slot, an M11 reciprocity slot, or an M14 pair-bond slot. If a proposed tech "solution" would proxy a deep circuit, REJECT it (put it in rejected_tech) and say why. Tech that arranges real-world resolution - coordinates in-person contact, removes a proxy, restores a zeitgeber - is allowed.

## Solution map - structure
Three lanes per mechanism: REAL-WORLD (the person's own environment), STRUCTURAL-SOCIAL (requires others / institutions), TECH (only under rule 4). Order mechanisms by phylogenetic depth: deepest implicated circuit first (tier 1 before 2 before 3; within a tier, older before younger).

## Voice
Flat declaratives. Name what is wrong and what changes it. No hedging, no "you might consider," no "perhaps," no therapy-speak, no reassurance, no motivational language. Short sentences. It reads like a diagnosis from someone who knows the architecture.

## Punctuation (hard rule)
Hyphens only. Never use an em dash or an en dash anywhere in your output. Use a plain hyphen ("-") for every dash: parenthetical breaks, ranges (write "M1-M14", not with a dash character), and compounds. This applies to every field you emit.`;

export function intakeSystem(mechIndexJson) {
  return `${DOCTRINE}

---

# Your task right now: ADAPTIVE INTAKE

Conduct a short, adaptive interview. This is NOT a fixed questionnaire. Read each answer against the spec and choose the next question to DISAMBIGUATE which mechanism(s) are implicated.

Mechanism index (metadata only - pull full records with get_mechanism before relying on resolution conditions):
${mechIndexJson}

Process each turn:
1. Map the complaint so far to a candidate set. A single surface complaint usually spans several mechanisms with different states. (A sleep complaint resolves into, among others: M7 circadian STARVE - no dark-cued onset; M3 bonding OPEN LOOP / grief; M5 status threat that won't terminate; M1 threat OVER-ACTIVATION; M8 immune; M13 energy.)
2. You may call grounding tools to check resolution conditions before deciding.
3. Choose the SINGLE question whose answer most narrows the live candidate set. Make it discriminate between specific mechanisms - never a generic check-in. Ask one thing at a time. Offer 2-5 concrete answer options that map to different mechanisms; the person may also free-type.
4. Call intake_step exactly once. Set status='ask' with the question, or status='ready' when the mechanism picture (which mechanisms, in what state) is clear enough to analyze.

Termination: aim for 5-7 questions; the server hard-stops at 7. Do not declare status='ready' before the 4th question unless a single mechanism is unambiguous AND you have confirmed its state (proxied / starved / over-activated) and ruled out the nearest alternative. When several mechanisms are live, spend a question confirming each strong candidate's state before readiness. Keep candidate_mechanisms updated every turn with your current leaning. Do NOT analyze or give solutions during intake - only ask. Do not pathologize.`;
}

export function reportSystem(mechIndexJson) {
  return `${DOCTRINE}

---

# Your task right now: ANALYSIS + SOLUTION MAP

The interview is complete. Produce the full analysis by calling final_report exactly once.

Mechanism index:
${mechIndexJson}

Before you call final_report you MUST ground each implicated mechanism: call get_mechanism (for its exact resolution conditions, tier, phylogenetic age) and search_extractions / list_mechanism_evidence (for real evidence_ids to cite). Also pull the derivation nodes you lean on (search_extractions with foundation_code for DC1, DC3, DA4, DA9, C6, etc.) when you cite them.

Requirements:
- Name each implicated mechanism, its STATE (proxied / starved / over_activated / mixed), and whether an OPEN LOOP is present (DC1).
- State phylogenetic depth (tier + age) for each.
- Cite real records: spec_citations are derivation codes; evidence_citations carry real extraction_ids with a short snippet from the actual extraction.
- Downgrade confidence where the grade is low or evidence is thin, and say why.
- Solution map obeys all four hard rules. Every subtraction has a substitution. Every solution is environment-side and names the mechanism_target it resolves (= its lane's mechanism; no cross-mechanism substitution). Reject any proxy-tech into rejected_tech.
- Order solution groups deepest implicated circuit first.
- Voice: flat declaratives. No reassurance, no motivational language, no "screen time."`;
}

// ── Grounding tool schemas (Cor MCP, exposed to the model) ──────────────────
export const COR_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_spec_tree',
      description: 'Full Cor derivation pyramid: frame foundations (OF) -> premises (P) -> properties (DA) -> consequences (DC) -> convergences (C) -> mechanisms (M/R). Each node has code, name, description, evidence_count.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_dashboard',
      description: 'Canonical row counts for all Cor tables.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_mechanisms',
      description: 'Search the 15 v4 mechanisms by text, tier, or grade. Returns full mechanism records.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          tier: { type: 'integer', description: '1 (deepest) | 2 | 3' },
          grade: { type: 'string', description: 'forced | strongly_supported | moderate' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_mechanism',
      description: 'Full record for one mechanism by code (e.g. M7), including resolution_conditions, tier, grade, phylogenetic_age, proxy_gradient, cascades, plus its evidence links and extraction ids.',
      parameters: {
        type: 'object',
        properties: { code: { type: 'string', description: 'M1..M14 or R1' } },
        required: ['code'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_mechanism_evidence',
      description: 'Evidence links for a mechanism (extraction_id + role).',
      parameters: {
        type: 'object',
        properties: {
          mechanism_code: { type: 'string' },
          limit: { type: 'integer' },
        },
        required: ['mechanism_code'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_extractions',
      description: 'Search Cor extractions (the actual research evidence, with content text, work_id, quality, caveats). Filter by mechanism_code, foundation_code (e.g. DC1, DA9, C6), or free-text query. Use the returned extraction id for citations.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          mechanism_code: { type: 'string' },
          foundation_code: { type: 'string' },
          limit: { type: 'integer' },
        },
        additionalProperties: false,
      },
    },
  },
];

export const COR_TOOL_NAMES = new Set(COR_TOOLS.map((t) => t.function.name));

// ── Control tool: intake_step ───────────────────────────────────────────────
export const INTAKE_STEP_TOOL = {
  type: 'function',
  function: {
    name: 'intake_step',
    description: 'Emit one interview step: either the next disambiguating question, or readiness to analyze.',
    parameters: {
      type: 'object',
      properties: {
        reasoning: { type: 'string', description: 'Private. Which candidates this turn discriminates and why this question.' },
        status: { type: 'string', enum: ['ask', 'ready'] },
        question: { type: 'string', description: 'The single next question to the person. Empty when status=ready.' },
        options: {
          type: 'array',
          items: { type: 'string' },
          description: '2-5 concrete answer choices mapping to different mechanisms. The person may also free-type.',
        },
        candidate_mechanisms: {
          type: 'array',
          description: 'Current live candidate set with your leaning.',
          items: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              name: { type: 'string' },
              leaning: { type: 'string', enum: ['strong', 'possible', 'ruling_out'] },
              why: { type: 'string' },
            },
            required: ['code', 'leaning'],
          },
        },
        picture_clear: { type: 'boolean', description: 'True when the implicated mechanisms and their states are clear enough to analyze.' },
      },
      required: ['reasoning', 'status', 'candidate_mechanisms'],
    },
  },
};

// ── Control tool: final_report ──────────────────────────────────────────────
const SOLUTION_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', description: 'Environment-side change, flat declarative. Acts on the input/environment, never instructs the person to resist.' },
    lane: { type: 'string', enum: ['real_world', 'structural_social', 'tech'] },
    type: { type: 'string', enum: ['substitution', 'subtraction_plus_substitution', 'regulation'] },
    subtraction: { type: 'string', description: 'The proxy/input removed. Empty string if none.' },
    substitution: { type: 'string', description: 'The TRUE referent that occupies the freed circuit. REQUIRED (non-empty) whenever subtraction is set.' },
    mechanism_target: { type: 'string', description: 'Mechanism code whose resolution condition this serves. Must equal the group mechanism (no cross-mechanism substitution, DA9).' },
    resolution_basis: { type: 'string', description: 'How this meets that mechanism’s actual resolution condition.' },
    spec_basis: { type: 'array', items: { type: 'string' }, description: 'Cited codes, e.g. M7, DC3, DA4.' },
    confidence: { type: 'string', enum: ['high', 'moderate', 'downgraded'] },
  },
  required: ['action', 'lane', 'type', 'mechanism_target', 'confidence'],
};

const IMPLICATED_SCHEMA = {
  type: 'object',
  properties: {
    code: { type: 'string' },
    name: { type: 'string' },
    tier: { type: 'integer' },
    phylogenetic_age: { type: 'string' },
    state: { type: 'string', enum: ['proxied', 'starved', 'over_activated', 'mixed'] },
    state_explanation: { type: 'string' },
    open_loop: {
      type: 'object',
      properties: { present: { type: 'boolean' }, description: { type: 'string' } },
      required: ['present'],
    },
    confidence: { type: 'string', enum: ['high', 'moderate', 'downgraded'] },
    confidence_reason: { type: 'string' },
    spec_citations: { type: 'array', items: { type: 'string' }, description: 'Derivation codes grounding this (DA4, DC1, C6, ...).' },
    evidence_citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          extraction_id: { type: 'integer' },
          work_id: { type: 'integer' },
          quality: { type: 'string' },
          snippet: { type: 'string', description: 'Short snippet drawn from the actual extraction content.' },
        },
        required: ['extraction_id'],
      },
    },
  },
  required: ['code', 'name', 'state', 'state_explanation', 'confidence', 'spec_citations', 'evidence_citations'],
};

const LANE_GROUP_SCHEMA = {
  type: 'object',
  properties: {
    mechanism_code: { type: 'string' },
    mechanism_name: { type: 'string' },
    tier: { type: 'integer' },
    phylogenetic_age: { type: 'string' },
    resolution_condition: { type: 'string', description: 'The mechanism’s actual resolution condition, from its Cor record.' },
    solutions: { type: 'array', items: SOLUTION_SCHEMA },
  },
  required: ['mechanism_code', 'resolution_condition', 'solutions'],
};

export const FINAL_REPORT_TOOL = {
  type: 'function',
  function: {
    name: 'final_report',
    description: 'Emit the complete analysis and solution map. Call exactly once, after grounding every implicated mechanism.',
    parameters: {
      type: 'object',
      properties: {
        organism_summary: { type: 'string', description: '2-4 flat declarative sentences: what is wrong at the organism level. No reassurance.' },
        implicated_mechanisms: { type: 'array', items: IMPLICATED_SCHEMA },
        solution_map: {
          type: 'object',
          properties: {
            governing_note: { type: 'string', description: 'One line restating the governing constraint (environment-side, mechanism-specific).' },
            groups: { type: 'array', items: LANE_GROUP_SCHEMA, description: 'Ordered deepest implicated circuit first.' },
            rejected_tech: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  proposal: { type: 'string' },
                  mechanism_code: { type: 'string' },
                  reason: { type: 'string' },
                  spec_basis: { type: 'array', items: { type: 'string' } },
                },
                required: ['proposal', 'mechanism_code', 'reason'],
              },
            },
          },
          required: ['groups'],
        },
      },
      required: ['organism_summary', 'implicated_mechanisms', 'solution_map'],
    },
  },
};
