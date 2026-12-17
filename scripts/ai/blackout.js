// District 7 • a self-contained case per game session. Only explicit player
// choices advance the case. Generated dialogue can discuss it but never vote.
const witnesses = {
  ash: ['Mi van a piacon?', 'A húgom hangja. Tíz éve meghalt. A piaci archívumban van az egyetlen felvétel, amin még nevet. Ha leáll a hűtés, reggelre elnémul az egész utca.'],
  sable: ['Ki vitte el a cellákat?', 'A saját járőrkódommal engedték ki a teherautót. Három éve leszereltem. A papíron ott a Helix pecsétje. Ezt a kódot még egyszer fel tudjuk használni.'],
  vireo: ['Mit láttál záráskor?', 'Egy mentős hat dupla kávét kért. A pohárra írta a műtő számát, nehogy elfelejtse, hova megy vissza. A klinika már a tartalékot égeti.'],
  quill: ['Mi van a felvételen?', 'Nézd a tükröződést a szélvédőn. A Helix tornyán ég a reklám, pedig a hálózat már halott. A rakomány a torony alatt van. A bejáratnál még él az olvasó.'],
};

export const endings = {
  clinic: { label: 'Áramot a klinikának', reply: 'A műtő újra zöld. A piaci archívum utolsó csomagja egy nevetés volt. Elmentettem neked.', news: 'A műtők működnek. A piac emléktára leállt.', dark: 'MarketGlow', sign: 'SignLightMarket', upset: ['ash', 'quill'] },
  market: { label: 'Áramot a piacnak', reply: 'A hűtés elindult. A mentők közben konvojban viszik át a betegeket a hídon. Hallod őket?', news: 'Az emlékek megmaradtak. A klinikát kiürítették.', dark: 'ClinicGlow', sign: 'SignLightClinic', upset: ['sable', 'vireo'] },
  helix: { label: 'Terheld át a Helixre', reply: 'Megvan mindkét kör. A torony elsötétült. Most jött egy üzenet a régi járőrkódra. „Sable, örülünk, hogy visszatért.”', news: 'A piac és a klinika él. A Helix Sable-t keresi.', dark: 'TowerGlow', sign: 'SignLightTower', upset: ['sable'] },
};

const aftermath = {
  clinic: ['ash', 'A húgod felvételéről…', 'Marlow átküldte azt a három másodpercet. Hallgasd csak. Az elején valaki tüsszent. Én vagyok az. Eddig nem is emlékeztem, hogy ott voltam.'],
  market: ['vireo', 'Átért a konvoj?', 'Öt mentő átért. A hatodik itt áll a kávézó előtt. Bent született egy kislány. Az anyja azt kérte, vegyük fel az első sírását. Van még hely a piacon?'],
  helix: ['sable', 'Mit akar a Helix?', 'Hogy holnap hatkor álljak szolgálatba. Húsz évig vártam, hogy visszahívjanak. Most egyetlen név van a körözési listámon. A tiéd.'],
};

export class Blackout {
  debriefed = false;
  get contact() { return this.ending && !this.debriefed ? aftermath[this.result][0] : null; }
  clues = [];
  override = false;
  ending = null;
  get ready() { return this.clues.length >= 2; }
  get canScan() { return !this.ending && !this.override && this.clues.includes('sable') && this.clues.includes('quill'); }

  context(id) {
    if (this.ending) return this.ending.news;
    const brief = 'District 7: an energy shipment disappeared before midnight. The clinic and the market memory archive share one remaining power supply. Marlow controls the switch.';
    const testimony = this.clues.includes(id) ? witnesses[id][1] : '';
    const access = id === 'marlow' && this.override ? 'The player unlocked the Helix reserve using Sable’s code.' : '';
    return [brief, testimony, access].filter(Boolean).join(' ');
  }

  options(id) {
    if (this.ending) return this.contact === id ? [{ key: 'epilogue', label: aftermath[this.result][1] }] : [];
    if (id === 'marlow' && this.ready) {
      return (this.override ? ['clinic', 'market', 'helix'] : ['clinic', 'market'])
        .map(key => ({ key, label: endings[key].label }));
    }
    if (witnesses[id] && !this.clues.includes(id)) return [{ key: id, label: witnesses[id][0] }];
    return [];
  }

  scan(pos, door) {
    if (!this.canScan || Math.abs(pos.y - door[1]) > 1.5 || Math.hypot(pos.x - door[0], pos.z - door[2]) > 2.4) return false;
    this.override = true;
    return true;
  }

  choose(id, key) {
    if (!this.options(id).some(o => o.key === key)) return null;
    if (key === 'epilogue') {
      this.debriefed = true;
      return aftermath[this.result][2];
    }
    if (id === 'marlow') {
      this.result = key;
      this.ending = endings[key];
      return this.ending.reply;
    }
    this.clues.push(id);
    return witnesses[id][1];
  }

  match(id, text) {
    const clean = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.!?,]/g, '').trim();
    const en = { epilogue: 'what happened afterwards', ash: 'what is at the market', sable: 'who took the cells', vireo: 'what did you see at closing', quill: 'what is on the recording', clinic: 'power the clinic', market: 'power the market', helix: 'use the helix reserve' };
    return this.options(id).find(o => clean(o.label) === clean(text) || en[o.key] === clean(text));
  }
}
