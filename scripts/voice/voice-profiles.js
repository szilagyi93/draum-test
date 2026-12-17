// Plasma City — per-NPC voice identities (Iteration 5).
//
// Every citizen has a stable, hand-picked voice that reflects their personality
// (a persistent identity, not a per-conversation random pick): base voice,
// speaking rate and a subtle pitch offset. The mapping lives in
// npc-profiles.js (`voice` field); this module resolves it against the live
// service catalog and provides the Hungarian fallback + response-language
// detection used to pick the voice for a spoken reply.
//
// Hungarian: Kokoro v1.0 has no Hungarian voice. Piper's hu_HU models carry
// Hungarian NPC speech (verified working for simple phrases; see the Iteration
// 5 report for the honest quality limits). When a reply is detected Hungarian,
// the speaker's gender-matched Piper voice replaces their English base voice.

// Gender-matched Hungarian Piper voices (service catalog ids).
export const HU_VOICES = { female: 'hu_HU-anna-medium', male: 'hu_HU-imre-medium' };

// Hungarian diacritics that essentially never appear in English text.
const HU_MARKS = /[őű]/i;
// Common Hungarian words as a secondary signal (short replies without ő/ű).
const HU_WORDS = /\b(hol|van|vagy|nincs|szia|jó|estét|reggel|köszönöm|kérem|igen|nem?|mit|hogyan|mekkora|töltő|állomás|kávé|utca|épület)\b/i;

/**
 * Is this text Hungarian? Diacritic-first heuristic; the word list catches
 * short replies without ő/ű. Returns 'hu' | 'en' — the NPC intelligence never
 * decides this, the TEXT does (and a wrong guess only changes the voice).
 */
export function detectTextLanguage(text) {
  if (!text) return 'en';
  if (HU_MARKS.test(text)) return 'hu';
  if (HU_WORDS.test(text)) return 'hu';
  return 'en';
}

/**
 * Resolve the voice for one NPC speaking `text`.
 * @param profile   the NPC identity (profile.voice = { voiceId, gender, speed, pitchSemitones })
 * @param text      the speech to be spoken
 * @param catalog   the service catalog (GET /voices) or null
 * @returns { voiceId, speed, pitchSemitones, lang }
 */
export function voiceForSpeech(profile, text, catalog = null) {
  const v = (profile && profile.voice) || { voiceId: 'af_heart', gender: 'female', speed: 1, pitchSemitones: 0 };
  const lang = detectTextLanguage(text);
  if (lang === 'hu') {
    const huId = HU_VOICES[v.gender === 'male' ? 'male' : 'female'];
    if (catalogHas(catalog, huId)) {
      return { voiceId: huId, speed: v.speed, pitchSemitones: v.pitchSemitones, lang: 'hu' };
    }
    // Hungarian voice missing from the catalog: fall through to the English
    // voice rather than fail — the text still plays (documented limitation).
    return { voiceId: v.voiceId, speed: v.speed, pitchSemitones: v.pitchSemitones, lang: 'hu', degraded: true };
  }
  // English: use the assigned voice when the service knows it, else a stable fallback
  if (catalog && !catalogHas(catalog, v.voiceId)) {
    return { voiceId: v.gender === 'male' ? 'am_michael' : 'af_heart', speed: v.speed, pitchSemitones: v.pitchSemitones, lang: 'en' };
  }
  return { voiceId: v.voiceId, speed: v.speed, pitchSemitones: v.pitchSemitones, lang: 'en' };
}

function catalogHas(catalog, voiceId) {
  if (!catalog || !Array.isArray(catalog.voices)) return true; // no catalog = trust the profile
  return catalog.voices.some((v) => v.id === voiceId);
}

/** Subtle variation bounds (kept in sync with the service validation). */
export const SPEED_MIN = 0.85;
export const SPEED_MAX = 1.15;
export const PITCH_MIN = -3;
export const PITCH_MAX = 3;