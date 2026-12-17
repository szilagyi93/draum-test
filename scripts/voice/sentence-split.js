// Plasma City — sentence splitting for spoken text (pure).
//
// Ported from the Neon District voice layer: splits validated speech into
// speakable sentences, keeping natural boundaries and terminator runs ("?!",
// "…"). Used by the TTS speak path so synthesis starts per sentence instead of
// waiting for the whole reply.

const TERMINATORS = new Set(['.', '!', '?', '…']);

/** Split text into sentences (terminators kept). Trailing fragments included. */
export function splitSentences(text) {
  const out = [];
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    cur += ch;
    if (TERMINATORS.has(ch)) {
      // consume a run of terminators ("?!", "...")
      while (i + 1 < text.length && TERMINATORS.has(text[i + 1])) {
        cur += text[++i];
      }
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) {
        const s = cur.trim();
        if (s) out.push(s);
        cur = '';
      }
    }
  }
  const tail = cur.trim();
  if (tail) out.push(tail);
  return out;
}