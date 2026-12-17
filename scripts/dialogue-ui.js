import { StreetCalls } from './ai/street-calls.js';
import { Blackout } from './ai/blackout.js';
import { WALK_STOPS, getLocation } from './ai/locations.js';
import { Node3D, Input } from 'draum';
import { extractPartialSpeech } from './ai/llm-contract.js';

/**
 * The conversation interface — typed AND spoken (Iteration 5).
 *
 * The player walks up to an NPC and presses the talk action (F); this opens a
 * cyberpunk dialogue panel, releases the mouse, focuses the text field and
 * streams the NPC's replies (speech only — never the raw JSON or the model's
 * hidden reasoning). With the voice service up, the player can also TALK:
 * V (or the mic button) toggles the microphone, recognized speech is
 * transcribed and submitted through the SAME pipeline as typed text, and the
 * NPC's reply is spoken from its physical position. The player can interrupt
 * mid-speech (barge-in), correct an instruction, switch between typed and
 * spoken input freely, and end the conversation with the X button or Escape —
 * one handler that stops the associated audio, cancels the pending generation
 * and restores the world's controls (CANCEL only interrupts the current
 * response; it never closes the panel).
 *
 * Input focus: while the field is focused its keydown listener stops
 * propagation, so typed keys never reach the engine's action bindings — and
 * typing the letter V inside the field never toggles the microphone (the V
 * binding is only read while the field is NOT focused).
 *
 * Truthful states: the voice status line only shows Listening/Speaking when
 * the corresponding subsystem is actually active; a dead voice service reads
 * "connection unavailable" and the conversation stays fully usable by text.
 */
export class DialogueUI extends Node3D {
  talkRange = 4.5;

  ready() {
    this.active = false;
    this.walking = false;
    this._micVersion = 0;
    this.npc = null;
    this._curNpcDiv = null;
    this._wasLocked = false;
    this._lastSubmit = { text: '', t: -10 }; // duplicate-submission guard
    this._pendingVoice = null; // utterance being assembled (join window)
    this._micOn = false;
    this._voiceOn = true;

    this.story = new Blackout();
    this.calls = new StreetCalls(this);
    this.caseEl = this._el('case-file');
    this.choicesEl = this._el('case-choices');
    this.nextCaseUpdate = 0;
    this.walkEl = this._el('walk-progress');
    this.panel = this._el('dialogue');
    this.nameEl = this._el('dlg-name');
    this.roleEl = this._el('dlg-role');
    this.logEl = this._el('dlg-log');
    this.inputEl = this._el('dlg-input');
    this.sendEl = this._el('dlg-send');
    this.cancelEl = this._el('dlg-cancel');
    this.providerEl = this._el('dlg-provider');
    this.hintEl = this._el('dlg-hint');
    this._focusEl = this._el('npc-focus');
    // voice controls (Iteration 5)
    this.statusEl = this._el('dlg-voicestate');
    this.micEl = this._el('dlg-mic');
    this.voiceEl = this._el('dlg-voice');
    this.volEl = this._el('dlg-volume');
    this.langEl = this._el('dlg-language');
    this.transcriptEl = this._el('dlg-transcript');
    this._focusEl = this._el('npc-focus');

    // the field captures clicks and keystrokes; typed keys must not reach the game
    if (this.inputEl) {
      this.inputEl.addEventListener('keydown', (e) => {
        e.stopPropagation(); // engine never sees it: no movement/jump/quality, no V-mic
        if (e.key === 'Enter') {
          e.preventDefault();
          this.submit(this.inputEl.value, 'text');
        }
      });
    }
    // ESC closes the conversation with ONE press from ANY state: capture phase on
    // the window, so it fires before the field's own listener, before the engine's
    // bindings, and whatever element holds focus. (Pointer lock never coexists
    // with the panel — plasma_camera suppresses capture while it is open — so the
    // browser cannot eat the ESC that releases a lock.) X button = same handler.
    this.closeEl = this._el('dlg-close');
    this.closeEl?.addEventListener('click', () => this.close());
    this._onEsc = (e) => {
      if (e.key !== 'Escape' || !this.active) return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    };
    window.addEventListener('keydown', this._onEsc, true);
    this.sendEl?.addEventListener('click', () => this.submit(this.inputEl ? this.inputEl.value : '', 'text'));
    this.cancelEl?.addEventListener('click', () => this.npc?.cancelGeneration());
    this._el('dlg-walk')?.addEventListener('click', () => this._setWalking(!this.walking));
    this.micEl?.addEventListener('click', () => this.toggleMic());
    this.voiceEl?.addEventListener('change', () => {
      this._voiceOn = !!this.voiceEl.checked;
      this._vm()?.setNpcVoiceEnabled(this._voiceOn);
    });
    this.volEl?.addEventListener('input', () => this._vm()?.setVolume(Number(this.volEl.value) / 100));
    this.langEl?.addEventListener('change', () => this._vm()?.setSttLanguage(this.langEl.value));

    // voice system wiring: utterances, barge-in and state changes
    const vm = this._vm();
    if (vm) {
      vm.onPlayerUtterance = (text, meta) => {
        if (this.transcriptEl) this.transcriptEl.textContent = `heard: "${text}" (${meta.language || '?'}${meta.sttMs ? `, ${Math.round(meta.sttMs)} ms` : ''})`;
        this._joinVoiceUtterance(text);
      };
      vm.onBargeIn = (kind) => {
        this._addMsg('system', kind === 'speech' ? '(interrupted — you started speaking)' : '(interrupted — you sent a new message)');
      };
      vm.onStateChange = () => {}; // the status line is polled in process()
    }
  }

  /**
   * Utterance assembly (Iteration 5): a natural pause inside one sentence can
   * split the recognition into two transcripts. Fragments of the SAME utterance
   * (arriving within ~1.6 s of game time — generous enough for the recognizer's
   * latency variance under load) are joined before submitting, so the NPC
   * receives one message, not a fragment pair. Identical/similar repeats inside
   * the window are dropped (the duplicate guard).
   */
  _joinVoiceUtterance(text) {
    text = String(text || '').trim();
    if (!text) return;
    const now = this.tree.time;
    const p = this._pendingVoice;
    if (p && now - p.t < 1.6) {
      if (this._similar(p.text, text)) return; // duplicate fragment: drop
      p.text = (p.text + ' ' + text).slice(0, 300);
      p.t = now;
      return;
    }
    if (p) this._flushVoice();
    this._pendingVoice = { text, t: now };
    const utterance = this._pendingVoice;
    this.after(1.6, () => {
      if (this._pendingVoice === utterance) this._flushVoice();
    });
  }

  _flushVoice() {
    const p = this._pendingVoice;
    this._pendingVoice = null;
    if (!p) return;
    this.submit(p.text, 'voice');
  }

  /** Token-set similarity for the join window's duplicate guard. */
  _similar(a, b) {
    const norm = (s) => new Set(String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean));
    const ta = norm(a);
    const tb = norm(b);
    if (!ta.size || !tb.size) return false;
    let inter = 0;
    for (const t of ta) if (tb.has(t)) inter++;
    return inter / (ta.size + tb.size - inter) >= 0.8;
  }

  _el(id) {
    return document.getElementById(id);
  }

  _vm() {
    return this.tree.find('Voice') || null;
  }

  _caseHud() {
    if (!this.caseEl || this.tree.time < this.nextCaseUpdate) return;
    this.nextCaseUpdate = this.tree.time + 0.15;
    const player = this.tree.find('Player')?.position;
    if (!player) return;
    const story = this.story;
    const door = getLocation('helix_tower_entrance').pos;
    if ((!this.active || this.walking) && story.scan(player, door)) {
      this.tree.find('NPCEast')?.memory.addObservation('Helix backup access unlocked with Sable’s traceable patrol code.');
    }
    const lines = [];
    if (story.ending) {
      lines.push(story.contact ? 'UTÓHANG  /  F' : 'ADÁS VÉGE', story.ending.news);
    } else {
      lines.push('ÁRAMADÓSSÁG   /   ' + story.clues.length + ' tanú');
      if (!story.ready) lines.push('Éjfél előtt eltűntek az energiacellák.\nKérdezz ki két tanút az F gombbal.');
      else lines.push('Marlow vár. A klinika vagy a piac kap áramot.');
      if (story.override) lines.push('Helix-tartalék feloldva · Sable kódja követhető');
      else if (story.canScan) lines.push('Olvasd be a kódot a Helix ajtajánál.');
      else if (story.ready) lines.push('Másik útért keresd Sable-t és Quillt.');
    }
    if (!story.debriefed) {
      const yaw = this.tree.find('Camera')?.yaw ?? 0;
      const bearing = (name, x, y, z) => {
        const dx = x - player.x, dz = z - player.z;
        const angle = yaw - Math.atan2(-dx, -dz);
        const arrow = ['↑','↗','→','↘','↓','↙','←','↖'][((Math.round(angle * 4 / Math.PI) % 8) + 8) % 8];
        const floor = Math.abs(y - player.y) < 2 ? '' : y > player.y ? ' · fent' : ' · lent';
        return arrow + '  ' + name + '   ' + Math.ceil(Math.hypot(dx, dz)) + ' m' + floor;
      };
      if (story.canScan) lines.push(bearing('Helix', ...door));
      for (const n of this.tree.getNodesInGroup('npc')) {
        if (!story.options(n.profileId).length) continue;
        const { x, y, z } = n.position;
        lines.push(bearing(n.profile.name, x, y, z));
      }
    }
    const label = lines.join('\n');
    if (this.caseEl.textContent !== label) this.caseEl.textContent = label;
  }

  _choices() {
    if (!this.choicesEl) return;
    this.choicesEl.textContent = '';
    for (const option of this.story.options(this.npc.profileId)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label;
      button.addEventListener('click', () => this.submit(option.label));
      this.choicesEl.appendChild(button);
    }
  }

  _caseReply(option, text) {
    const npc = this.npc;
    const answer = this.story.choose(npc.profileId, option.key);
    if (!answer) return;
    this._pendingVoice = null;
    npc.cancelGeneration();
    npc.convo.lastError = null;
    npc.convo.finalSpeech = answer;
    npc.convo.turnCount++;
    npc.memory.addConversation('player', text);
    npc.memory.addConversation('npc', answer);
    npc.memory.addObservation(answer);
    this._curNpcDiv = this._addMsg('npc', answer);
    this.nextCaseUpdate = 0;
    this._choices();
    const ending = this.story.ending;
    if (ending && option.key !== 'epilogue') {
      this.tree.find('City')?.blackout(ending);
      for (const citizen of this.tree.getNodesInGroup('npc')) {
        const upset = ending.upset.includes(citizen.profileId);
        citizen.needs.stress = Math.min(1, Math.max(0, citizen.needs.stress + (upset ? 0.35 : -0.15)));
        citizen.memory.addObservation(ending.news + (upset ? ' Neheztelek a játékosra a döntéséért.' : ' Megkönnyebbültem a döntés után.'));
      }
      this._addMsg('system', ending.news);
    }
    this._vm()?.speak?.(npc, answer);
  }

  _showWalk() {
    if (!this.walkEl) return;
    const player = this.tree.find('Player');
    const lines = [];
    if ((!this.active || this.walking) && player) {
      for (const npc of this.tree.getNodesInGroup('npc')) {
        if (npc.mode !== 'follow' || !npc.walkStops) continue;
        const remaining = WALK_STOPS.filter(id => !npc.walkStops.includes(id));
        const title = npc.profile.name + ' · ' + npc.walkStops.length + '/' + WALK_STOPS.length;
        if (!remaining.length) {
          lines.push(title + '  ✓  Walk complete · F to talk nearby');
          continue;
        }
        const distance = id => {
          const [x, , z] = getLocation(id).pos;
          return Math.hypot(player.position.x - x, player.position.z - z);
        };
        const next = remaining.sort((a, b) => distance(a) - distance(b))[0];
        const d = distance(next);
        const goal = d <= 3.5 ? 'Wait for ' + npc.profile.name : Math.ceil(d) + ' m';
        lines.push(title + '  ·  ' + getLocation(next).name + '  ·  ' + goal);
      }
    }
    const label = lines.join('\n');
    if (label !== this.walkEl.textContent) this.walkEl.textContent = label;
  }

  exitTree() {
    window.removeEventListener('keydown', this._onEsc, true);
    this.calls?.clear();
    this.close();
  }

  process() {
    this.calls.tick();
    this._caseHud();
    this._showWalk();
    const brain = this.tree.find('Brain');
    // V toggles the mic whenever the text field is NOT focused — focus-aware:
    // typing "v" inside the input never reaches here (the field stops
    // propagation), so the letter can be typed freely mid-conversation
    if (!this._typingFocused() && Input.isActionJustPressed('voicemic')) {
      this.toggleMic();
    }
    if (!this.active) {
      const npc = this.calls.current?.npc || this._nearestNpc();
      const district = this.tree.find('Megacity');
      const passerby = npc ? null : district?.nearby(this.tree.find('Player')?.position);
      const voiceStart = Input.isActionJustPressed('walkTalk');
      if (voiceStart || Input.isActionJustPressed('talk')) {
        if (npc) {
          this._oneShotMic = voiceStart && !this._micOn;
          if (this._oneShotMic) this.toggleMic();
          this.startConversation(npc);
          return;
        }
        if (passerby) district.greet(passerby);
      }
      this._setFocus(this.calls.current ? null : npc);
      if (passerby && this._focusEl) {
        this._focusEl.textContent = 'F · Megszólítás  /  ' + passerby.name;
        this._focusEl.style.display = 'block';
      }
      return;
    }
    this._setFocus(null);
    if (this.walking && Input.isActionJustPressed('talk')) {
      this.close();
      return;
    }
    if (this.walking && this.npc) {
      const p = this.tree.find('Player')?.position;
      const n = this.npc.position;
      const gap = p ? Math.hypot(n.x - p.x, n.y - p.y, n.z - p.z) : 0;
      if (gap <= 14) this._farSince = null;
      else this._farSince ??= this.tree.time;
      if (this._farSince != null && this.tree.time - this._farSince > 4) {
        this.close();
        return;
      }
      if (this.hintEl) this.hintEl.textContent = Math.ceil(gap) + ' m · ' +
        (gap > 14 ? 'Hatótávon kívül! Menj közelebb.' : 'WASD · húzd az egeret a nézelődéshez · F / Esc kilépés');
    }

    // provider badge
    if (this.providerEl && brain) {
      const p = brain.providerName;
      const label = p === 'basalt' ? `LLM: ${brain.model || 'basalt'}` : p === 'mock' ? 'LLM: MOCK (test)' : 'LLM: offline';
      this.providerEl.textContent = label;
      this.providerEl.style.color = p === 'basalt' ? '#7ef3ff' : p === 'mock' ? '#ffd36c' : '#ff8a8a';
    }

    // voice status line: truthful runtime states only
    this._renderVoiceState(brain);

    // stream the active NPC's reply into the current message div
    if (this.npc) this._renderNpc(this.npc);
  }

  _typingFocused() {
    return !!this.inputEl && document.activeElement === this.inputEl;
  }

  _renderVoiceState(brain) {
    const el = this.statusEl;
    if (!el) return;
    const vm = this._vm();
    let text = '';
    let color = '#6f93a6';
    const npc = this.npc;
    // physical execution outranks the voice state when an action is running
    if (!this.walking && npc && (npc.mode === 'navigate' || npc.mode === 'charge' || npc.mode === 'follow') && !npc.convo.streaming) {
      text = `executing: ${npc.currentActivity}`;
      color = '#7dffb0';
    } else if (!vm || !vm.available) {
      text = 'voice: connection unavailable (text works)';
      color = '#ff8a8a';
    } else if (!vm.engineReady) {
      text = 'voice: no audio device in this run';
      color = '#ffd36c';
    } else {
      const s = vm.voice ? vm.voice.state : 'idle';
      const micErr = vm.voice ? vm.voice.micError : null;
      switch (s) {
        case 'speaking':
          text = 'speaking…';
          color = '#ffd36c';
          break;
        case 'thinking':
          text = 'thinking…';
          color = '#c3b3ff';
          break;
        case 'transcribing':
          text = 'transcribing…';
          color = '#9ef2ff';
          break;
        case 'speech':
          text = 'speech detected…';
          color = '#9ef2ff';
          break;
        case 'listening':
          text = 'listening…';
          color = '#7dffb0';
          break;
        case 'interrupted':
          text = 'interrupted';
          color = '#ff9ad5';
          break;
        case 'mic-error':
          text = micErr ? `mic: ${micErr.message}` : 'mic unavailable';
          color = '#ff8a8a';
          break;
        case 'unavailable':
          text = 'voice: connection unavailable (text works)';
          color = '#ff8a8a';
          break;
        case 'mic-off':
        default:
          text = this._micOn ? 'mic off' : 'mic off (V to listen)';
          color = '#6f93a6';
      }
    }
    if (el.textContent !== text) el.textContent = text;
    if (el.style.color !== color) el.style.color = color;
    if (this.micEl) {
      const label = this._micOn && vm?.voice?.micActive ? 'MIC ON' : 'MIC OFF';
      if (this.micEl.textContent !== label) this.micEl.textContent = label;
      this.micEl.style.background = this._micOn ? '#0d5035' : '#3a1526';
      this.micEl.style.color = this._micOn ? '#7dffb0' : '#ff9ad5';
    }
  }

  _setWalking(on) {
    this.walking = !!(this.active && on);
    this._farSince = null;
    this.panel?.classList.toggle('walking', this.walking);
    const button = this._el('dlg-walk');
    if (button) button.textContent = this.walking ? 'ÍRÁS' : 'SÉTA';
    if (this.walking) {
      this.inputEl?.blur();
      document.activeElement?.blur?.();
    } else if (this.active) {
      if (this.hintEl) this.hintEl.textContent = 'Enter · Küldés   Esc · Kilépés   SÉTA · Mozgás beszélgetés közben';
      this.inputEl?.focus();
    }
  }

  async _connectMic(vm, operation) {
    const version = ++this._micVersion;
    try {
      await operation();
    } catch {
      if (version !== this._micVersion) return;
      this._addMsg('system', 'A hangkapcsolat megszakadt.');
    }
    if (version !== this._micVersion || !this.active || !this._micOn) return;
    if (!vm.voice?.micActive) {
      this._micOn = false;
      this._setWalking(false);
      this._addMsg('system', vm.voice?.micError?.message || 'A mikrofon nem elérhető. Írásban folytathatod.');
      await vm.setMicEnabled(false);
    }
  }

  async toggleMic() {
    const vm = this._vm();
    if (!vm) return;
    this._micOn = !this._micOn;
    vm.ensureAudio();
    if (this.active) this._setWalking(this._micOn);
    if (!this._micOn) this._pendingVoice = null;
    await this._connectMic(vm, () => vm.setMicEnabled(this._micOn));
  }

  _setFocus(npc) {
    const el = this._focusEl;
    if (!el) return;
    if (npc) {
      el.textContent = `F · beszéd   G · hang és séta   / ${npc.profile.name} — ${npc.profile.role}`;
      el.style.display = 'block';
    } else {
      el.style.display = 'none';
    }
  }

  _nearestNpc(range = this.talkRange, accept = null) {
    const player = this.tree.find('Player');
    if (!player) return null;
    let best = null;
    let bestD = range;
    for (const n of this.tree.getNodesInGroup('npc')) {
      if (accept && !accept(n)) continue;
      const a = player.position, b = n.position;
      if (Math.abs(b.y - a.y) > 2) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
      if (d < bestD && this.tree.physics?.raycast?.(
        [a.x, a.y + 0.6, a.z], [b.x, b.y + 0.6, b.z], { mask: 1 })) continue;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  startConversation(npc) {
    if (this.active || !npc) return;
    const opening = this.calls.take(npc);
    // the player arriving ends any NPC-to-NPC conversation in progress
    if (npc.social && npc.social.active) npc.endSocialConversation('the player arrived', { cancelSpeech: true });
    this.active = true;
    this._lastSubmit = { text: '', t: -10 };
    this.npc = npc;
    this._curNpcDiv = null;

    // release the mouse so the panel is usable; remember it was captured
    this._wasLocked = document.pointerLockElement === this.tree.canvas;
    if (this._wasLocked) {
      try {
        document.exitPointerLock();
      } catch {
        /* headless */
      }
    }

    if (this.panel) this.panel.style.display = 'flex';
    if (this.nameEl) this.nameEl.textContent = npc.profile.name;
    if (this.roleEl) this.roleEl.textContent = npc.profile.role;
    if (this.logEl) this.logEl.innerHTML = '';
    if (this.inputEl) {
      this.inputEl.value = '';
      this.inputEl.disabled = false;
      // focus after the panel is visible so the caret lands
      this._setWalking(this._micOn);
    }
    if (this.transcriptEl) this.transcriptEl.textContent = '';
    if (this.hintEl) this.hintEl.textContent = 'Esc close · V mic · Walk together  “Kövess engem!” / “Follow me!”';
    this._addMsg('system', `${npc.profile.name} — ${npc.profile.role}`);
    this._choices();
    if (npc.profileId === 'marlow' && !this.story.ending) {
      this._addMsg('system', this.story.ready
        ? 'Végleges döntés. A klinika műtői vagy a piac emléktára áll le. A Helix tartaléka mindkettőt megmenti, de elárulja Sable-t.'
        : 'A kapcsolóhoz két tanú vallomása kell.');
    }
    this._curNpcDiv = this._addMsg('npc', opening || '…');
    npc.beginConversation(opening);

    // open the voice side of the conversation (mic only if the player turned it on)
    const vm = this._vm();
    if (vm) {
      vm.ensureAudio();
      this._connectMic(vm, () => vm.openConversation(npc));
      if (this.voiceEl) this._voiceOn = this.voiceEl.checked !== false;
      if (this.volEl && vm.playback) vm.setVolume(Number(this.volEl.value) / 100);
    }
  }

  /**
   * One submission path for BOTH channels (typed and spoken): identical
   * behavior, identical validation, identical memory. Duplicate guard: the
   * same utterance within 1.5 s is submitted once.
   */
  submit(text, channel = 'text') {
    text = String(text || '').trim();
    if (!text) return;
    const vm = this._vm();
    if (!this.active || !this.npc) {
      // an utterance that arrives after the conversation closed: attribute the
      // drop (Observatory voice diagnostics) instead of losing it silently
      vm?.noteDiag?.('dropped-utterance', 0, `no open conversation: "${text.slice(0, 48)}"`);
      return;
    }
    const now = this.tree.time;
    if (text.toLowerCase() === this._lastSubmit.text.toLowerCase() && now - this._lastSubmit.t < 1.5) {
      vm?.noteDiag?.('dropped-duplicate', 0, `"${text.slice(0, 48)}"`);
      return;
    }
    this._lastSubmit = { text, t: now };
    const previous = this._curNpcDiv?.querySelector('.dlg-text');
    if (previous?.textContent === '…') previous.textContent = this.npc.convo.finalSpeech || '(interrupted)';
    // barge-in: sending while the NPC speaks stops its audio + generation first
    if (vm && vm.voice && vm.voice.epoch > 0) vm.voice.typedInterrupt();
    if (this.inputEl) this.inputEl.value = '';
    this._addMsg('player', channel === 'voice' ? `[spoken] ${text}` : text);
    const option = this.story.match(this.npc.profileId, text);
    if (option) {
      this._caseReply(option, text);
      return;
    }
    this._curNpcDiv = this._addMsg('npc', '…');
    this.npc.submitMessage(text);
    if (!this.walking && channel === 'text') this.inputEl?.focus();
  }

  cancel() {
    this.npc?.cancelGeneration();
  }

  /**
   * The ONE close handler — invoked by the X button and by ESC alike. It
   * immediately: ends the conversation, cancels the pending LLM generation and
   * the NPC's queued/playing speech (endConversation → cancelGeneration),
   * stops the mic + STT session + TTS playback (vm.closeConversation), hides
   * the panel and releases the text field. Player movement/mouse/camera gating
   * lifts with `active` (the camera's capture suppression ends with it, so the
   * world is clickable again), background NPC inference resumes on the Brain's
   * next poll, and a late response/utterance can neither reopen the panel nor
   * leak: submit() drops it (attributed diagnostic) and the NPC's epoch guards
   * the response side. NPC memory and already-accepted actions (following the
   * player, a walk in progress) are deliberately preserved.
   */
  close() {
    if (!this.active) return;
    this.active = false;
    this.calls.next = Math.max(this.calls.next, this.tree.time + 15);
    this._micVersion++;
    this._setWalking(false);
    this._pendingVoice = null; // a half-heard fragment must not leak into the next conversation
    // stop the conversation's audio immediately (close = end + silence)
    const vm = this._vm();
    if (vm) vm.closeConversation();
    if (this._oneShotMic && this._micOn) {
      this._micOn = false;
      vm?.setMicEnabled(false);
    }
    this._oneShotMic = false;
    if (this.npc) this.npc.endConversation();
    this.npc = null;
    this._curNpcDiv = null;
    if (this.panel) this.panel.style.display = 'none';
    if (this.inputEl) this.inputEl.blur();
    // mouse capture is restored by the player clicking the world again (existing mechanic)
  }

  _addMsg(role, text) {
    if (!this.logEl) return null;
    const div = document.createElement('div');
    div.className = `dlg-msg dlg-${role}`;
    const who = role === 'player' ? 'You' : role === 'npc' ? (this.npc ? this.npc.profile.name : 'NPC') : '';
    if (who) {
      const s = document.createElement('span');
      s.className = 'dlg-who';
      s.textContent = who + ': ';
      div.appendChild(s);
    }
    const t = document.createElement('span');
    t.className = 'dlg-text';
    t.textContent = text;
    div.appendChild(t);
    this.logEl.appendChild(div);
    this.logEl.scrollTop = this.logEl.scrollHeight;
    return div;
  }

  _renderNpc(npc) {
    const c = npc.convo;
    if (!this._curNpcDiv) return;
    const textEl = this._curNpcDiv.querySelector('.dlg-text');
    if (!textEl) return;
    let text;
    let cls = 'dlg-text';
    if (c.lastError) {
      const brain = this.tree.find('Brain');
      text = `[${npc.profile.name}: ${c.lastError} (provider: ${brain ? brain.providerName : 'unknown'})]`;
      cls += ' dlg-error';
    } else if (c.streaming || c.pending) {
      const partial = c.directive ? '' : extractPartialSpeech(c.streamRaw);
      text = partial && partial.trim() ? partial : '…';
    } else if (c.finalSpeech) {
      text = c.finalSpeech;
    } else {
      text = '(interrupted)';
    }
    if (textEl.textContent !== text) {
      textEl.textContent = text;
      textEl.className = cls;
      if (this.logEl) this.logEl.scrollTop = this.logEl.scrollHeight;
    }
  }
}