import { getLocation } from './locations.js';
import { identityText } from './npc-profiles.js';

// The clue and its evidence belong to the simulation. Only the invitation
// can be rephrased by the local model. No proposals reach the action system.
const leads = {
  sable: ['noir', 'A NOIR pultján hagytam a jelvényem. Megnéznéd, ki vitte el?',
    'A jelvény még ott van. A hátulján egy olvasó villog. Valaki távolról nyit vele ajtókat.'],
  marlow: ['pulse', 'A PULSE ma éjjel visszaküldte a saját szívemet. Megnéznéd a szállítólevelet?',
    'Címzettként Marlow szerepel. A feladó is ő. A dátum holnapi, a csomagból két szívverés hallatszik.'],
  ash: ['byte', 'A BYTE egyik gépén apám tartja a rekordot. Megnéznéd, mikor játszott utoljára?',
    'Az utolsó játék még tart. A pilóta leveszi a sisakot, és azt kérdi, nagyot nőtt-e Ash.'],
  quill: ['koi', 'A KOI FM bemondta a nevem. Megnézed, ki ül a mikrofon mögött?',
    'Üres a stúdió. Az adásban Quill épp téged kér meg, hogy nézz be ide. A felvétel kilencéves.'],
  vireo: ['echo', 'Az ECHO 88-ban van egy lemez a kávézóm nevével. Feltennéd a B oldalt?',
    'Csészék koccannak, aztán öt ismerős hang egyszerre kíván neked boldog születésnapot. Ott voltál.']
};

export class StreetCalls {
  constructor(ui) {
    this.ui = ui;
    this.tree = ui.tree;
    this.el = ui._el('street-call');
    this.next = this.tree.time + 5;
    this.retry = new Map();
    this.trail = new Map();
    this.current = this.pending = null;
  }

  clear() {
    const job = this.pending;
    this.pending = null;
    job?.handle.cancel();
    if (this.current) {
      const { npc, audio } = this.current;
      npc.hailing = false;
      if (audio) this.ui._vm()?.cancelSpeech(npc.profileId);
      this.current = null;
    }
    this.draw('');
  }

  take(npc) {
    const line = this.current?.npc === npc ? this.current.line : '';
    if (line) this.trail.set(npc.profileId, { npc, done: false });
    this.clear();
    return line;
  }

  context(id) {
    const clue = this.trail.get(id);
    if (!clue) return '';
    const [, hint, evidence] = leads[id];
    return 'You called out to the player about this: ' + hint +
      (clue.done ? ' They found: ' + evidence : ' They have not found the evidence yet. Do not invent the result.');
  }

  draw(text) {
    if (this.el && this.el.textContent !== text) this.el.textContent = text;
  }

  blocked() {
    return this.ui.active || this.tree.find('Megacity')?.mapOpen ||
      this.tree.find('ObservatoryUI')?.visible || this.tree.find('EchoFight')?.engaged;
  }

  eligible(n) {
    return !!leads[n.profileId] && !n.social.active && !n.convo.active &&
      !n._commitment && ['navigate', 'idle', 'wander'].includes(n.mode);
  }

  tick() {
    const now = this.tree.time;
    const player = this.tree.find('Player');
    if (!player) return this.clear();
    if (this.blocked()) {
      if (this.current || this.pending) this.clear();
      if (this.ui.walking && !this.tree.find('EchoFight')?.engaged) this.track(player.position, now);
      else this.draw('');
      return;
    }
    const call = this.current || this.pending;
    if (call) {
      if (now >= call.until || !this.eligible(call.npc) ||
          this.ui._nearestNpc(8, n => n === call.npc) !== call.npc) this.clear();
      if (this.current) return;
    }
    this.track(player.position, now);
    if (this.pending || now < this.next || now < this.revealUntil) return;
    this.next = now + 0.6;
    const brain = this.tree.find('Brain');
    const playback = this.ui._vm()?.playback;
    if (playback && [...playback.panners.keys()].some(id => playback.speakerActive(id))) return;
    if (!brain || brain.providerName === 'mock' || brain.queue.pendingCount()) return;
    const npc = this.ui._nearestNpc(6, n => this.eligible(n) &&
      !this.trail.has(n.profileId) && !(now < this.retry.get(n.profileId)));
    if (!npc) return;
    const [id, hint] = leads[npc.profileId];
    this.retry.set(npc.profileId, now + 120);
    this.next = now + 12;
    if (brain.providerName !== 'basalt') return this.show(npc, hint);
    const language = this.ui._vm()?.sttLanguage === 'en' ? 'English' : 'Hungarian';
    const handle = brain.queue.submit({
      npcId: npc.profileId, priority: 'important', maxTokens: 110, reasoning: false,
      temperature: 0.65, onToken: () => {},
      messages: [
        { role: 'system', content: identityText(npc.profile) },
        { role: 'user', content: 'Call out to a passerby in ' + language +
          '. Rephrase this request in character. Keep the facts and exact venue name ' +
          getLocation(id).name + '. Return only plain speech under 150 characters. No actions. ' + hint }
      ]
    });
    const job = this.pending = { npc, handle, until: now + 10 };
    const finish = raw => {
      if (this.pending !== job) return;
      this.pending = null;
      if (raw === null || this.tree.time >= job.until || this.blocked() ||
          !this.eligible(npc) || this.ui._nearestNpc(8, n => n === npc) !== npc) return;
      const line = String(raw || '').trim();
      this.show(npc, line.length <= 165 && !/[{}<>\[\]\n]/.test(line) &&
        line.includes(getLocation(id).name) ? line : hint);
    };
    handle.promise.then(finish, () => finish(''));
  }

  show(npc, line) {
    this.next = this.tree.time + 40;
    npc.hailing = true;
    npc.memory.addConversation('npc', line);
    this.current = { npc, line, until: this.tree.time + 10, audio: this.ui._vm()?.speak(npc, line) };
    this.draw(npc.profile.name + '   /   ÉJFÉLI FREKVENCIA\n' + line + '\nF  válasz     G  hang     •  személyes nyom');
  }

  track(p, now) {
    if (now < this.revealUntil) return this.draw(this.reveal);
    let best = Infinity, label = '', done = 0;
    for (const [key, clue] of this.trail) {
      if (clue.done) { done++; continue; }
      const [id, , evidence] = leads[key];
      const { name, pos } = getLocation(id);
      const distance = Math.hypot(pos[0] - p.x, pos[2] - p.z);
      if (distance < 3.5 && Math.abs(p.y - pos[1]) < 2) {
        clue.done = true;
        clue.npc.memory.addObservation('The player uncovered this at ' + name + '. ' + evidence);
        const count = [...this.trail.values()].filter(c => c.done).length;
        this.reveal = name + '    /    ' + count + '/5\n' + evidence +
          (count === 5 ? '\nA szalag vége. A hatodik hang a tiéd. „Ha elfelejteném őket, küldjetek vissza az utcára.”' : '');
        this.revealUntil = now + 14;
        this.tree.playSound('actionOk');
        return this.draw(this.reveal);
      }
      if (distance < best) {
        best = distance;
        label = clue.npc.profile.name + '   ›   ' + name + '    ' + Math.ceil(best) + ' m    M térkép';
      }
    }
    this.draw(label ? 'ÉJFÉLI FREKVENCIA    ' + done + '/5    •    ' + label : '');
  }
}
