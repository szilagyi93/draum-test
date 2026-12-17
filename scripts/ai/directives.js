// Small, deterministic Hungarian commands for common embodied NPC actions.
// Unrecognized text is left to the conversational model.
const normalize = (text) => String(text || '')
  .toLocaleLowerCase('hu-HU')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[.!?,;:]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^(kerlek|legyszi|legyszives)\s+/, '')
  .replace(/\s+(kerlek|legyszi|legyszives)$/, '');

const command = (speech, type, params = {}) => ({
  speech,
  intent: 'agree',
  accepted: true,
  actions: [{ type, ...params }],
});

const locations = [
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?piacra$/, 'market', 'a piacra'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kertbe$/, 'public_garden', 'a kertbe'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?parkba$/, 'public_garden', 'a parkba'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kavezoba$/, 'charge_cafe_interior', 'a kávézóba'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kavezohoz$/, 'charge_cafe_entrance', 'a kávézóhoz'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?klinikahoz$/, 'clinic_entrance', 'a klinikához'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?tesztabarhoz$/, 'noodle_bar', 'a tésztabárhoz'],
  [/^(?:menj|indulj|setalj)(?: el)? (?:a )?kavezo tetejere$/, 'charge_cafe_rooftop', 'a kávézó tetejére'],
];

export function parseHungarianDirective(input) {
  const text = normalize(input);
  if (!text) return null;

  if (/^(kovess(?: engem)?|gyere utanam|gyere velem)$/.test(text))
    return command('Rendben, követlek.', 'follow_player');

  if (/^(gyere ide|gyere hozzam|gyere kozelebb)$/.test(text))
    return command('Rendben, odamegyek.', 'approach_player');

  if (/^(allj meg|allj|maradj itt|varj itt|ne kovess)$/.test(text))
    return command('Rendben, itt várok.', 'wait', { seconds: 30 });

  if (/^(hagyd abba a kovetest|ne gyere utanam|allj le a kovetessel)$/.test(text))
    return command('Rendben, nem követlek tovább.', 'stop_following');

  if (/^(folytasd a dolgod|folytasd a dolgodat|mehetsz|szabad vagy)$/.test(text))
    return command('Rendben, folytatom a dolgom.', 'resume_activity');

  if (/^(toltsd fel magad|menj tolteni|menj a toltohoz)$/.test(text))
    return command('Keresek egy töltőt.', 'use_charging_station');

  for (const [pattern, target, destination] of locations) {
    if (pattern.test(text))
      return command('Rendben, elindulok ' + destination + '.', 'move_to', { target });
  }

  return null;
}
