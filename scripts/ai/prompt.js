// Plasma City — prompt assembly (pure).
//
// Builds the OpenAI-style message list for one NPC turn from its identity, the
// compact observation, its bounded memory and the recent conversation. The whole
// game state is NEVER sent — only these compact, relevant pieces. The model is
// told to answer with a single JSON object conforming to the action schema.

import { identityText } from './npc-profiles.js';
import { describeActions } from './actions.js';
import { config } from './config.js';

const RESPONSE_SCHEMA =
  'Respond with ONLY one JSON object, no code fences and no text around it:\n' +
  '{"speech": "your in-character reply", "intent": "guide|inform|refuse|agree|disagree|clarify|none", ' +
  '"accepted": true/false, "actions": [ {"type": "...", ...params} ], "reason": "optional short reason, especially for a refusal", ' +
  '"memory": [{"text": "a thing worth remembering", "importance": 0.0-1.0}]}';

/**
 * @param profile   the NPC identity (npc-profiles)
 * @param parts     { observationText, memoryContext, conversation:[{role,text}], userMessage, greeting? }
 * @returns [{role, content}, ...] ready for the chat completions endpoint
 */
export function buildMessages(profile, parts) {
  const { observationText, memoryContext, conversation, userMessage } = parts;
  // slim (instant profile): less prompt content for ordinary conversation —
  // shorter history and memory, capped observation. Personality and the action
  // schema are ALWAYS kept (identity and structured-output compatibility).
  const slim = !!parts.slim;
  const histMax = slim ? Math.min(4, config.maxContextMessages) : config.maxContextMessages;

  const sys = [];
  sys.push(identityText(profile));
  sys.push('');
  sys.push('How you respond:');
  sys.push('- Stay in character and speak the way you actually talk (see your communication style).');
  sys.push('- Refer ONLY to what is in the observation below. Never claim to see, know or do something that is not there.');
  sys.push('- Separate what you directly observe from what you believe, assume or are unsure about; it is fine to say "I\'m not sure".');
  sys.push('- You may agree, refuse, disagree, negotiate or ask a question back — according to your personality and the situation. You are not obliged to obey.');
  sys.push('- If the player asks you to do something physical (go somewhere, follow, stop following, wait, recharge, approach someone) and you AGREE, the "actions" array MUST contain that action — the game only executes what you propose. Agreeing in words without the matching action means you did not actually commit.');
  sys.push('- Keep "speech" short: one to three sentences. It is spoken aloud in the world.');
  sys.push('- Propose an action only when you genuinely intend to carry it out physically. For pure conversation, use an empty actions array [].');
  sys.push('- Never claim an action already succeeded; the game executes it and reports the real result afterwards.');
  sys.push('- "accepted" says whether you take the player\'s request (true) or turn it down (false).');
  sys.push(RESPONSE_SCHEMA);
  sys.push('');
  sys.push(describeActions());
  if (parts.clockText) {
    sys.push('');
    sys.push(`=== District clock ===\n${parts.clockText}`);
  }
  sys.push('');
  sys.push('=== What you currently perceive (direct observations only) ===');
  const obsLines = String(observationText || '(nothing in particular)').split('\n');
  sys.push(slim && obsLines.length > 14 ? obsLines.slice(0, 14).join('\n') : obsLines.join('\n'));
  if (memoryContext) {
    sys.push('');
    sys.push('=== Your recent memory ===');
    const memLines = memoryContext.split('\n');
    sys.push(slim ? memLines.slice(0, 3).join('\n') : memoryContext);
  }

  const messages = [{ role: 'system', content: sys.join('\n') }];

  // bounded recent conversation (the assistant turns are the speech you gave;
  // 'partner' turns — an NPC-to-NPC conversation — are input from the other party)
  const hist = (conversation || []).slice(-Math.max(0, histMax));
  for (const turn of hist) {
    if (!turn || !turn.text) continue;
    messages.push({ role: turn.role === 'npc' ? 'assistant' : 'user', content: turn.text });
  }

  // Iteration 6 (package G): an NPC's own captured view rides with the turn as
  // real image content parts — the running Basalt model accepts images
  // (measured: image tokens in the prompt, correct interpretation, and an
  // honest "I cannot see an image" without one).
  if (Array.isArray(parts.imageUrls) && parts.imageUrls.length) {
    const content = [{ type: 'text', text: userMessage }];
    for (const url of parts.imageUrls) content.push({ type: 'image_url', image_url: { url } });
    messages.push({ role: 'user', content });
  } else {
    messages.push({ role: 'user', content: userMessage });
  }
  return messages;
}

/** The user-turn text used when the player first approaches (a greeting prompt). */
export function greetingPrompt(profile) {
  return `(The player has just walked up to you. Greet them briefly, in character, and offer to help. No action needed yet.)`;
}