# Cor engine - symptom-to-solution prototype

A working prototype built on the Cor specification (see [cor.demismatch.com](https://cor.demismatch.com)).

A person describes what is wrong. An adaptive interview narrows it to the evolved
mechanism(s) in mismatch. The engine returns a spec-grounded analysis and a
solution map ordered by phylogenetic depth. Every mechanism claim is grounded
against real Cor records that must resolve in code. The four doctrine rules are a
deterministic backstop layered over the prompt, not full semantic enforcement; the
exact boundary is spelled out below.

The premise, stated plainly: modern suffering is often accurate biological
signaling in a mismatched environment, not a defect in the person. The hardware
works. The fix changes the input so deep systems stop signaling. It reads the
organism, not the mind.

---

## The point of this repo: what is enforced, and how

**What is hard-enforced in code:** grounding. `validate.js` rejects any
`extraction_id` or spec code that does not resolve to a committed record, backfills
provenance from the record rather than trusting the model, and hard-fails any
mechanism asserted with zero valid evidence. Invented citations structurally cannot
ship.

**What is a deterministic backstop, not semantic enforcement:** the four doctrine
rules. Two check model-populated schema fields (subtraction/substitution,
mechanism_target) and so depend on honest self-report; two are lexical checks
(override language, tech-proxy-in-deep-social-slot). All four are also stated in the
prompt. So a keyword-detectable class of violation cannot ship unflagged, and one
repair round is forced. A violation phrased outside the trigger vocabulary can pass.
That is the honest boundary.

Every final report is checked against the framework in code, and a report that
breaks a hard rule is sent back for one repair round before the user ever sees it.

The four hard rules:

1. **Environment-side only.** Change the input; never instruct the person to
   override, resist, or push through. Cortical override of subcortical activation
   is metabolically expensive and degrades under chronic load (DC3). Willpower and
   "try harder" language is flagged.
2. **Subtraction requires substitution.** Removing a proxy without naming the true
   referent that fills the freed circuit leaves the loop open. Bare subtraction is
   flagged.
3. **Mechanism-specific resolution (DA9).** Each solution targets its own
   mechanism's resolution condition. No paying down one mechanism's deficit with
   another's win. A solution whose target does not match its group's mechanism is
   flagged.
4. **Tech only where it supplies a true referent, never a proxy.** An AI companion
   is the most dangerous proxy: it fires bonding neurochemistry fully and delivers
   zero reciprocal function. An AI may never occupy a deep social slot (M3 bonding,
   M9 care, M11 cooperation, M14 pair-bond). A tech "solution" that proxies a deep
   social circuit is flagged as a hard violation and routed to `rejected_tech`.

Rule 4 firing plus the repair instruction it generates is captured in
`rule4-demo-output.txt` (human-readable) and `rule4-demo-report.json` (the full
report object). Reproduce it with `node scripts/rule4-demo.mjs` while the server is
running.

Read the demo honestly: in the live run the model self-handled the violation at the
doctrine layer and the code-level rule never fired; Part B plants the violation to
demonstrate the backstop catches it. The backstop exists. It has not been shown to
catch anything a model would emit unprompted.

---

## Run it

Requires Node 20+ and an OpenRouter API key.

```bash
npm install
cp .env.example .env      # then put your OpenRouter key in .env
npm start                 # http://localhost:3077  (PORT in .env)
```

`.env` is gitignored. The server reads `OPENROUTER_API_KEY` from it and refuses
to start without one. There is no key committed anywhere in this repo.

Optional full-flow smoke test against the live model:

```bash
node scripts/e2e.js       # drives a complete intake -> report and prints it
```

---

## How it works

A thin Node/Express backend holds the key and brokers every model and grounding
call. The browser never sees the key, the model slug, or the raw records. The
front end is one vanilla-JS page, no framework, no build step.

Three stages:

1. **Adaptive intake** (`/api/start`, `/api/answer`). Not a fixed questionnaire.
   Each turn the model reads the answers against the spec and asks the single
   question that best disambiguates which mechanism is implicated. A sleep
   complaint resolves into M7 circadian starve vs M3 bonding open loop vs M5
   status threat that will not terminate. The candidate set narrows live.
2. **Analysis.** Names each implicated mechanism, its state (proxied, starved,
   over-activated, mixed), its phylogenetic depth, and any open loop that is
   accumulating as allostatic load (DC1). Every claim cites real records.
3. **Solution map.** Three lanes per mechanism (real-world, structural-social,
   tech), ordered deepest implicated circuit first. Checked and repaired against
   the four rules above.

---

## Grounding

The model is given the Cor tools (`get_spec_tree`, `get_dashboard`,
`search_mechanisms`, `get_mechanism`, `list_mechanism_evidence`,
`search_extractions`) and instructed to pull definitions and evidence rather than
paraphrase from memory. The tools are backed by a committed snapshot,
`data/cor-snapshot.json`, a build-time pull of the live Cor records with ids and
codes preserved so every citation resolves to a real row.

Snapshot dated **2026-07-12**:

- **930 evidence links** and **577 mechanism/foundation-linked extractions** ship in
  this snapshot and are what the model can cite. 608 extractions exist in live Cor;
  the 577 linked to a mechanism or foundation are the citable subset shipped here.
- **122 works in live Cor**, referenced by `work_id`. The snapshot ships extractions
  and links, not work records.
- 15 mechanisms (full records) and the full derivation pyramid of 46 nodes.

No token and no network call at runtime: the snapshot is the grounding source and
ships in the repo, so `npm start` works on a clean clone. Rebuild it (requires Cor
MCP access) with `npm run merge-snapshot`.

---

## What this is not

- **Not deployed and not a product.** It is a local prototype meant to demonstrate
  that the Cor specification can drive grounded, rule-checked reasoning.
- **No safety or crisis layer.** It accepts free-text descriptions of distress and
  does no crisis detection or routing. It is not a clinical or wellness tool. This
  is surfaced in the app UI, not only here. Do not put it in front of vulnerable
  users.
- **Grounded against a committed snapshot, not a live database.** The snapshot is
  dated 2026-07-12. Live Cor may have moved since; rebuild to refresh.
- **One model, one path.** No auth, no persistence beyond in-memory sessions, no
  rate limiting. It is a demonstration, not infrastructure.

---

## Layout

```
server/
  index.js        Express app, session flow, intake termination, repair round
  openrouter.js   OpenRouter brokering + Cor tool loop (key from .env only)
  prompts.js      Cor doctrine, phase prompts, tool + control-tool schemas
  grounding.js    Cor tools (snapshot-backed) + validation/ordering primitives
  validate.js     the four rules, citation validation, depth ordering
public/           index.html, styles.css, app.js  (vanilla, single page)
data/
  cor-snapshot.json   committed grounding snapshot (built from live records)
scripts/
  merge-snapshot.js   raw pulls -> snapshot
  e2e.js              full-flow smoke test
  rule4-demo.mjs      reproduces the Rule 4 rejection + repair round
rule4-demo-output.txt   captured Rule 4 rejection (evidence)
rule4-demo-report.json  the full report object from that run
```

---

Built on the Cor specification. Read it first: [cor.demismatch.com](https://cor.demismatch.com).
