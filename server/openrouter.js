// OpenRouter brokering. All model calls happen here, server-side only.
// Runs the model in a tool loop: it may call Cor grounding tools any number of
// times, and terminates by calling exactly one control tool (intake_step or
// final_report), whose arguments we return. The returned `history` is kept
// API-valid (every tool_call has a tool result) so it can be reused next turn.

import { COR_TOOLS, COR_TOOL_NAMES } from './prompts.js';
import { execCorTool } from './grounding.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_GROUNDING_CALLS = 24;

// The key lives only in .env (gitignored), never in source. If it is missing we
// fail loudly rather than fall back to a committed secret.
function apiKey() {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    throw new Error('OPENROUTER_API_KEY is not set. Put it in .env (gitignored) — see .env.example.');
  }
  return key;
}

export function modelSlug() {
  return process.env.OPENROUTER_MODEL || 'anthropic/claude-opus-4.8';
}

async function callOpenRouter({ messages, tools, tool_choice, temperature, max_tokens }) {
  const res = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'X-Title': 'Cor Engine',
      'HTTP-Referer': 'http://localhost',
    },
    body: JSON.stringify({
      model: modelSlug(),
      messages,
      tools,
      tool_choice: tool_choice || 'auto',
      temperature: temperature ?? 0.4,
      max_tokens: max_tokens ?? 4096,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OpenRouter ${res.status}: ${body.slice(0, 600)}`);
  }
  const data = await res.json();
  if (data.error) throw new Error(`OpenRouter error: ${JSON.stringify(data.error).slice(0, 600)}`);
  const choice = data.choices?.[0];
  if (!choice) throw new Error(`OpenRouter returned no choices: ${JSON.stringify(data).slice(0, 400)}`);
  return choice.message;
}

function safeParse(jsonStr) {
  if (jsonStr == null) return {};
  if (typeof jsonStr === 'object') return jsonStr;
  try {
    return JSON.parse(jsonStr);
  } catch {
    const m = String(jsonStr).match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        /* fall through */
      }
    }
    return { __parse_error: true, raw: String(jsonStr).slice(0, 2000) };
  }
}

/**
 * Run the model until it calls `controlTool`. Returns:
 *   { control, history, toolTrace }
 * - control: parsed arguments of the control tool call
 * - history: updated message array (system prompt stripped) to persist & reuse
 * - toolTrace: [{ name, args }] of grounding calls made (for transparency)
 */
export async function runWithControlTool({ system, history, controlTool, temperature, max_tokens }) {
  const controlName = controlTool.function.name;
  const tools = [...COR_TOOLS, controlTool];
  const messages = [{ role: 'system', content: system }, ...history];
  const toolTrace = [];
  let groundingCalls = 0;

  const finish = (controlCall) => {
    // Satisfy the API contract: every tool_call needs a matching tool result,
    // so the persisted history stays valid for the next turn.
    messages.push({ role: 'tool', tool_call_id: controlCall.id, content: JSON.stringify({ status: 'recorded' }) });
    return { control: safeParse(controlCall.function.arguments), history: messages.slice(1), toolTrace };
  };

  for (let step = 0; step < MAX_GROUNDING_CALLS + 6; step++) {
    const force = groundingCalls >= MAX_GROUNDING_CALLS;
    const msg = await callOpenRouter({
      messages,
      tools,
      tool_choice: force ? { type: 'function', function: { name: controlName } } : 'auto',
      temperature,
      max_tokens,
    });
    const calls = msg.tool_calls || [];

    // Plain text, no tool call: nudge with a user turn, then force the control
    // tool. (Anthropic rejects a trailing assistant message as a prefill, so the
    // conversation must end with a user message before a forced completion.)
    if (calls.length === 0) {
      if (msg.content) messages.push({ role: 'assistant', content: msg.content });
      messages.push({ role: 'user', content: `Now call the ${controlName} tool with your decision.` });
      const forced = await callOpenRouter({
        messages,
        tools,
        tool_choice: { type: 'function', function: { name: controlName } },
        temperature,
        max_tokens,
      });
      const fcalls = forced.tool_calls || [];
      messages.push({ role: 'assistant', content: forced.content || null, tool_calls: fcalls });
      const cc = fcalls.find((c) => c.function?.name === controlName);
      if (cc) return finish(cc);
      return { control: { __no_control: true, text: forced.content || msg.content || '' }, history: messages.slice(1), toolTrace };
    }

    messages.push({ role: 'assistant', content: msg.content || null, tool_calls: calls });
    const controlCall = calls.find((c) => c.function?.name === controlName);

    // Answer every grounding tool_call (required before the next turn).
    for (const c of calls) {
      if (c === controlCall) continue;
      const name = c.function?.name;
      const args = safeParse(c.function?.arguments);
      let result;
      if (COR_TOOL_NAMES.has(name)) {
        groundingCalls += 1;
        try {
          result = await execCorTool(name, args);
          toolTrace.push({ name, args });
        } catch (e) {
          result = { error: e.message };
        }
      } else {
        result = { error: `unknown tool ${name}` };
      }
      messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(result).slice(0, 60000) });
    }

    if (controlCall) return finish(controlCall);
  }

  throw new Error('Model did not converge on a control tool call.');
}
