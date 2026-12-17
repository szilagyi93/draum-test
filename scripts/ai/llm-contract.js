// Plasma City — the LLM contract: the pure boundary between the model and the
// simulation. The LLM never touches the scene; it proposes a structured object
// that is validated HERE before anything executes. Pure module (no draum/three),
// shared by the game and the Node integration tests.
//
// Adapted from Neon District's LlmContract (validation + JSON salvage), reshaped
// to this project's action schema:
//   { speech, intent, accepted, actions:[{type,...}], reason?, memory? }

/** Intents the game recognises. Anything else is treated as conversation-only. */
export const INTENTS = ['guide', 'inform', 'refuse', 'agree', 'disagree', 'clarify', 'none'];

export function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Validate (and normalise) a raw structured LLM proposal. Any structural problem
 * is a hard failure: the caller must NOT execute the proposed actions. The
 * envelope is checked here; each action's type/target/params are checked by the
 * action registry (validateAction) against live game state.
 */
export function validateProposal(raw, limits = {}) {
  const maxSpeech = limits.maxSpeechChars || 2000;
  if (!isObject(raw)) return { ok: false, error: 'proposal is not an object' };

  if (typeof raw.speech !== 'string' || raw.speech.trim().length === 0) {
    return { ok: false, error: 'speech must be a non-empty string' };
  }
  if (raw.speech.length > maxSpeech) {
    return { ok: false, error: `speech too long (>${maxSpeech} chars)` };
  }

  let intent = 'none';
  if (raw.intent !== undefined) {
    if (typeof raw.intent !== 'string') return { ok: false, error: 'intent must be a string' };
    intent = INTENTS.includes(raw.intent) ? raw.intent : 'none';
  }

  // accepted / reason are optional metadata: coerce rather than reject, so a
  // slightly malformed field never discards an otherwise valid speech + actions.
  let accepted = true;
  if (raw.accepted != null) accepted = typeof raw.accepted === 'boolean' ? raw.accepted : Boolean(raw.accepted);

  const actions = [];
  if (raw.actions !== undefined) {
    if (!Array.isArray(raw.actions)) return { ok: false, error: 'actions must be an array' };
    for (const a of raw.actions.slice(0, 8)) {
      if (!isObject(a) || typeof a.type !== 'string' || !a.type.trim()) {
        return { ok: false, error: 'each action needs a string "type"' };
      }
      actions.push(a);
    }
  }

  let reason;
  if (raw.reason != null) reason = (typeof raw.reason === 'string' ? raw.reason : String(raw.reason)).slice(0, 500);

  const memory = [];
  if (Array.isArray(raw.memory)) {
    for (const m of raw.memory.slice(0, 6)) {
      if (!isObject(m) || typeof m.text !== 'string' || !m.text.trim()) continue;
      const importance = Number(m.importance ?? 0.5);
      memory.push({
        text: m.text.slice(0, 300),
        importance: Number.isFinite(importance) ? clamp(importance, 0, 1) : 0.5,
        isBelief: m.isBelief === true,
      });
    }
  }

  return {
    ok: true,
    proposal: {
      speech: raw.speech.trim(),
      intent,
      accepted,
      actions,
      ...(reason !== undefined ? { reason } : {}),
      ...(memory.length ? { memory } : {}),
    },
  };
}

function tryParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

/** Extract the first JSON object from model output (models like to wrap or fence it). */
export function extractJson(text) {
  const trimmed = String(text).trim();
  const direct = tryParse(trimmed);
  if (direct !== undefined) return direct;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced) {
    const inner = tryParse(fenced[1].trim());
    if (inner !== undefined) return inner;
  }

  const start = trimmed.indexOf('{');
  if (start >= 0) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const inner = tryParse(trimmed.slice(start, i + 1));
          if (inner !== undefined) return inner;
          break;
        }
      }
    }
    // truncated mid-generation: salvage the fields that completed
    const repaired = repairTruncatedJson(trimmed.slice(start));
    if (repaired !== undefined) return repaired;
  }
  return undefined;
}

/** Close dangling strings/braces of a truncated JSON fragment; returns a parsed value or undefined. */
function repairTruncatedJson(frag) {
  if (!frag.startsWith('{')) return undefined;
  const stack = [];
  let inStr = false;
  let esc = false;
  let lastNonWs = frag.length - 1;
  while (lastNonWs >= 0 && /\s/.test(frag[lastNonWs])) lastNonWs--;

  for (let i = 0; i < frag.length; i++) {
    const ch = frag[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') stack.pop();
  }

  let repaired = frag;
  if (inStr) {
    if (esc) repaired = repaired.slice(0, -1);
    repaired += '"';
  }
  repaired = repaired.replace(/,\s*$/, '');
  for (let i = stack.length - 1; i >= 0; i--) repaired += stack[i] === '{' ? '}' : ']';

  const parsed = tryParse(repaired);
  if (parsed !== undefined && typeof parsed === 'object' && Object.keys(parsed).length > 0) return parsed;
  return undefined;
}

/**
 * Last-resort salvage of just the "speech" field when the JSON structure is
 * broken by a token-limit cut. The spoken reply usually completes first.
 */
export function salvageSpeech(text) {
  const m = /"speech"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(String(text));
  if (!m) return null;
  try {
    return JSON.parse(`"${m[1]}"`);
  } catch {
    return m[1];
  }
}

/**
 * Incrementally pull the "speech" value out of a PARTIALLY streamed JSON string,
 * so the player sees the NPC's words appear as they are generated instead of raw
 * JSON. Returns the speech decoded so far, or null when the field has not started
 * yet (the UI then shows a "thinking" indicator).
 */
export function extractPartialSpeech(text) {
  const s = String(text);
  const m = /"speech"\s*:\s*"/.exec(s);
  if (!m) return null;
  const start = m.index + m[0].length;
  let out = '';
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (esc) {
      if (ch === 'n') out += '\n';
      else if (ch === 't') out += '\t';
      else if (ch === 'r') out += '';
      else out += ch; // " \ / etc.
      esc = false;
    } else if (ch === '\\') {
      esc = true;
    } else if (ch === '"') {
      break; // closing quote: the speech is complete
    } else {
      out += ch;
    }
  }
  return out;
}