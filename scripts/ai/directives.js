// Small, deterministic Hungarian commands for common embodied NPC actions.
// Unrecognized text is left to the conversational model.
const normalize = (text) => String(text || '')
  .toLocaleLowerCase('hu-HU')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[.!?,;:]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^(kerlek|legyszi|legy ?szives|megkerlek)\s+/, '')
  .replace(/\s+(kerlek|legyszi|legy ?szives)$/, '');

// A hint carries no consent. Only the character decides whether to act.
const command = (type, params = {}) => ({ type, ...params });

const locations = [
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?piacra$/, 'market'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kertbe$/, 'public_garden'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?parkba$/, 'public_garden'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kavezoba$/, 'charge_cafe_interior'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kavezohoz$/, 'charge_cafe_entrance'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?klinikahoz$/, 'clinic_entrance'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?tesztabarhoz$/, 'noodle_bar'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kavezo tetejere$/, 'charge_cafe_rooftop'],
];

export function parseHungarianDirective(input) {
  const text = normalize(input);
  if (!text) return null;

  // Handle natural, polite Hungarian requests, including mildly noisy STT
  // transcripts. Never infer consent from negated or mixed action requests.
  const negated = /\b(?:nem|ne|soha|sem)\b/.test(text);
  const asksFollow = !negated && /\b(?:szeretnem|kerlek|megkerlek|segit\w*|tudnal|tudnalak)\b/.test(text) &&
    /\bkovet\w*/.test(text) &&
    /\b(?:mutat|megmutat|vezet|elvin|odavezet)\w*/.test(text);
  if (asksFollow || /^(kovess(?: engem)?|kovetnel(?: engem)?|gyere utanam|gyere velem|gyere utanam kerlek)$/.test(text))
    return command('follow_player');
  if (/^(gyere ide|gyere hozzam|gyere kozelebb|idejonnel|ide tudnal jonni|ide tudsz jonni)$/.test(text))
    return command('approach_player');
  if (/^(allj meg|allj|maradj itt|varj|varj itt|varj meg itt)$/.test(text))
    return command('wait', { seconds: 30 });
  if (/^(ne kovess(?: tovabb)?|hagyd abba a kovetest|ne gyere utanam|allj le a kovetessel)$/.test(text))
    return command('stop_following');
  if (/^(folytasd a dolgod|folytasd a dolgodat|mehetsz|szabad vagy)$/.test(text))
    return command('resume_activity');
  if (/^(toltsd fel magad|menj tolteni|menj a toltohoz)$/.test(text))
    return command('use_charging_station');

  const travel = text.replace(/^(elmennel|el tudnal menni|el tudsz menni|menjel|menj oda) /, 'menj ');
  for (const [pattern, target] of locations) {
    if (pattern.test(travel)) return command('move_to', { target });
  }
  return null;
}

// A malformed response, a question or a refusal must never become consent.
export function reconcileDirective(hint, proposal, raw) {
  if (!hint) return proposal;
  const agreed = raw?.accepted === true && ['agree', 'guide'].includes(proposal.intent);
  return { ...proposal, actions: agreed ? [hint] : [] };
}

// Keep conversational questions and compound instructions with the model.
export function parseEnglishDirective(input) {
  const text = normalize(input).replace(/^(?:(?:can|could|would) you )?(?:please )?/, '')
    .replace(/ please$/, '');
  if (/^(follow me|come with me|walk with me)$/.test(text)) return command('follow_player');
  if (/^(come here|come back to me|come closer)$/.test(text)) return command('approach_player');
  if (/^(stop|stop right now|stop here|stay here|wait here|wait for me)$/.test(text))
    return command('wait', { seconds: 30 });
  if (/^(stop following me|don't follow me)$/.test(text)) return command('stop_following');
  const place = /^(?:go|walk) to the (market|garden|public garden|cafe entrance)$/.exec(text);
  if (!place) return null;
  const targets = { market: 'market', garden: 'public_garden', 'public garden': 'public_garden', 'cafe entrance': 'charge_cafe_entrance' };
  return command('move_to', { target: targets[place[1]] });
}
