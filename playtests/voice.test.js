import { test } from 'draum/test';

// Iteration 5 — voice communication regression tests.
//
// DETERMINISTIC by construction: the voice service transport is faked
// (injectable wsFactory on the real VoiceServiceClient), the mic is spied or
// virtual, and the LLM is the mock provider (storage plasmaMockLlm=1). These
// tests verify the client-side contract — epochs, barge-in, stale rejection,
// duplicate guards, honest states, text fallback — without any network.
// Real-service behaviour (STT accuracy, TTS audio, Hungarian) is verified by
// the separate integration test (.tools/voice-integration-test.mjs) and the
// live browser scenarios; mocks are labelled and never presented as real.

const MOCK = { storage: { plasmaMockLlm: '1' } };

// ---- fake voice-service transport ------------------------------------------------

const fakeInstances = [];

class FakeWS {
  constructor(url) {
    this.url = url;
    this.readyState = 1;
    this.binaryType = '';
    this.sent = [];
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;
    this.isStt = url.includes('/ws/stt');
    fakeInstances.push(this);
    // microtask, NOT setTimeout: the harness runs timers on game time, and the
    // session 'ready' await must settle without advancing the clock
    Promise.resolve().then(() => {
      this._emit({ type: 'ready', sessionId: 'fake-' + (this.isStt ? 'stt' : 'tts'), engine: 'fake', sampleRate: 16000 });
    });
  }
  _emit(obj) {
    if (this.onmessage) this.onmessage({ data: JSON.stringify(obj) });
  }
  _emitAudio(streamId, seq, seconds = 0.05) {
    const sr = 24000;
    const bytes = new ArrayBuffer(Math.round(sr * seconds) * 2);
    this._emit({ type: 'chunk', streamId, seq, sampleRate: sr, bytes: bytes.byteLength, durationMs: seconds * 1000 });
    if (this.onmessage) this.onmessage({ data: bytes });
    this._emit({ type: 'chunk_done', streamId, seq });
  }
  send(data) {
    this.sent.push(data);
    if (typeof data !== 'string') return;
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg.type === 'speak') {
      this._emitAudio(msg.streamId, msg.seq); // the fake service synthesizes instantly
    } else if (msg.type === 'config') {
      this._emit({ type: 'config_ack', language: msg.language });
    } else if (msg.type === 'cancel' || msg.type === 'cancel_all') {
      this._emit({ type: 'cancel_ack', streamId: msg.streamId ?? null, seq: msg.seq ?? null, gen: msg.gen ?? null });
    }
  }
  close() {
    this.readyState = 3;
    if (this.onclose) this.onclose();
  }
  // test helpers
  emitTranscript(text, meta = {}) {
    this._emit({
      type: 'transcript', sessionId: 'fake', text, final: true, language: meta.language || 'en',
      audioMs: meta.audioMs ?? 1000, sttMs: meta.sttMs ?? 300, latencyMs: meta.latencyMs ?? 400, truncated: false,
    });
  }
  emitVad(state) {
    this._emit({ type: 'vad', state, tMs: 0, prob: 0.9 });
  }
  speakJobs() {
    return this.sent.filter((s) => typeof s === 'string' && s.includes('"speak"')).map((s) => JSON.parse(s));
  }
}

function installFakeTransport(t) {
  const vm = t.find('Voice');
  fakeInstances.length = 0;
  vm.client.wsFactory = (url) => new FakeWS(url);
  vm.client.available = true;
  vm.client.catalog = {
    voices: [
      { id: 'af_heart', gender: 'female', lang: 'en' },
      { id: 'am_onyx', gender: 'male', lang: 'en' },
      { id: 'hu_HU-anna-medium', gender: 'female', lang: 'hu' },
      { id: 'hu_HU-imre-medium', gender: 'male', lang: 'hu' },
    ],
  };
  return vm;
}

const lastStt = () => fakeInstances.filter((w) => w.isStt).pop() || null;
const lastTts = () => fakeInstances.filter((w) => !w.isStt).pop() || null;

async function openConvo(t, npcName) {
  const dlg = t.find('Dialogue');
  const npc = t.find(npcName);
  dlg.startConversation(npc);
  await t.wait(0.3);
  return { dlg, npc };
}

const speakAll = (brain, sentences) => {
  brain.mock.setResponder(() => ({ speech: sentences.join(' '), intent: 'none', accepted: true, actions: [] }));
};

// ---- service availability -----------------------------------------------------------

test('a dead voice service degrades to honest text-only, never a fake state', MOCK, async (t) => {
  const vm = t.find('Voice');
  vm.client.available = false; // probe blocked in headless = service down
  const { dlg, npc } = await openConvo(t, 'NPCCafe');
  await t.wait(0.2);
  t.expect(vm.voice.state).toBe('unavailable');
  const status = document.getElementById('dlg-voicestate');
  t.expect(status.textContent).toContain('connection unavailable');
  // text still works end to end
  speakAll(t.find('Brain'), ['The café is open.']);
  dlg.submit('are you open?');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  t.expect(npc.convo.finalSpeech).toContain('café');
  dlg.close();
});

test('the status line never claims Listening or Speaking while the mic is off', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  vm.setNpcVoiceEnabled(false); // no greeting audio: the status must reflect the MIC only
  const { dlg } = await openConvo(t, 'NPCCafe');
  await t.wait(0.2);
  const status = document.getElementById('dlg-voicestate').textContent;
  t.expect(status.toLowerCase()).not.toContain('listening');
  t.expect(status.toLowerCase()).not.toContain('speaking');
  t.expect(status).toContain('mic off');
  dlg.close();
});

// ---- microphone ---------------------------------------------------------------------

test('a denied microphone is reported honestly and text keeps working', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const deniedMic = {
    active: false,
    setMuted() {},
    async start() {
      throw { kind: 'denied', message: 'Microphone permission was denied.' };
    },
    stop() {
      this.active = false;
    },
  };
  vm.mic = deniedMic;
  vm.voice.mic = deniedMic;
  const { dlg } = await openConvo(t, 'NPCCafe');
  await dlg.toggleMic();
  await t.wait(0.2);
  t.expect(vm.voice.micError.kind).toBe('denied');
  const log = document.getElementById('dlg-log').textContent;
  t.expect(log).toContain('Microphone permission was denied');
  // typing still works
  speakAll(t.find('Brain'), ['Still here.']);
  dlg.submit('hello?');
  const npc = t.find('NPCCafe');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  dlg.close();
});

test('closing the conversation releases the microphone completely', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  let stops = 0;
  const spyMic = {
    active: false,
    setMuted() {},
    async start() {
      this.active = true;
    },
    stop() {
      stops++;
      this.active = false;
    },
  };
  vm.mic = spyMic;
  vm.voice.mic = spyMic;
  const { dlg } = await openConvo(t, 'NPCCafe');
  await vm.setMicEnabled(true);
  await t.wait(0.1);
  t.expect(spyMic.active).toBe(true);
  dlg.close();
  await t.wait(0.1);
  t.expect(stops).toBe(1);
  t.expect(spyMic.active).toBe(false);
});

// ---- speech recognition pipeline ----------------------------------------------------

test('a recognized utterance is submitted through the same path as typed text', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  vm.setNpcVoiceEnabled(false);
  const { dlg, npc } = await openConvo(t, 'NPCWest');
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.2);
  t.expect(lastStt()).toBeTruthy();
  t.expect(vm.voice.state).toBe('listening');

  // spoken channel: the fake service recognizes "go to the market"
  speakAll(brain, ['On my way.']);
  lastStt().emitVad('speech_start');
  t.expect(vm.voice.state).toBe('speech');
  lastStt().emitVad('speech_end');
  lastStt().emitTranscript('go to the market');
  // the utterance-join window (0.9 s) flushes it into the SAME submit path
  await t.until(() => npc.memory.conversation.some((c) => c.role === 'player' && c.text === 'go to the market'), { within: 4 });

  // identical to what typing would have produced
  const playerTurns = npc.memory.conversation.filter((c) => c.role === 'player').map((c) => c.text);
  t.expect(playerTurns).toContain('go to the market');
  // and the model actually received it as the turn's user message
  await t.until(
    () => {
      const m = brain.mock.lastMessages;
      return m && /go to the market/.test(String(m[m.length - 1].content));
    },
    { within: 3 },
  );
  const lastUser = brain.mock.lastMessages[brain.mock.lastMessages.length - 1];
  t.expect(lastUser.content).toContain('go to the market');
  const logText = document.getElementById('dlg-log').textContent;
  t.expect(logText).toContain('[spoken] go to the market');
  dlg.close();
});

test('silence produces no utterance and no submission', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const { dlg, npc } = await openConvo(t, 'NPCCafe');
  npc.memory.conversation.length = 0;
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  // 40 frames of pure silence (rms 0): the service would emit no transcript
  for (let i = 0; i < 40; i++) vm.injectMicFrame(new Int16Array(512), 0);
  await t.wait(0.5);
  t.expect(npc.memory.conversation.filter((c) => c.role === 'player').length).toBe(0);
  const logText = document.getElementById('dlg-log').textContent;
  t.expect(logText).not.toContain('[spoken]');
  dlg.close();
});

test('a duplicate transcript within the guard window is submitted once', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const { dlg, npc } = await openConvo(t, 'NPCWest');
  npc.memory.conversation.length = 0;
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.1);
  speakAll(t.find('Brain'), ['Standing by.']);
  const stt = lastStt();
  stt.emitTranscript('wait here');
  stt.emitTranscript('wait here'); // immediate duplicate: dropped by the join guard
  await t.wait(2.2); // past the 1.6 s utterance-join window
  const playerTurns = npc.memory.conversation.filter((c) => c.role === 'player');
  t.expect(playerTurns.length).toBe(1);
  dlg.close();
});

test('the mic catching the NPC own voice is dropped as an echo, not submitted', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const { dlg, npc } = await openConvo(t, 'NPCWest');
  npc.memory.conversation.length = 0;
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.1);
  // the NPC recently "said" this (spoken aloud through playback)
  vm._recent.set('sable', [{ text: 'I keep an eye on the west end.', t: 0 }]);
  lastStt().emitTranscript('I keep an eye on the west end');
  await t.wait(0.3);
  t.expect(npc.memory.conversation.filter((c) => c.role === 'player').length).toBe(0);
  dlg.close();
});

// ---- TTS + spatial playback ----------------------------------------------------------

test('NPC replies are spoken from the NPC voice identity, sentence by sentence', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  const { dlg } = await openConvo(t, 'NPCCafe');
  speakAll(brain, ['Evening, friend.', 'The kettle is just boiled.', 'What can I get you?']);
  dlg.submit('hello');
  const npc = t.find('NPCCafe');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  await t.wait(0.3);
  const tts = lastTts();
  t.expect(tts).toBeTruthy();
  const jobs = tts.speakJobs();
  // the greeting may already have produced jobs; the reply's are the LAST three
  const replyJobs = jobs.slice(-3);
  // vireo's identity: af_heart, speed 0.97, pitch +0.5 — one job per sentence
  t.expect(replyJobs.length).toBe(3);
  t.expect(replyJobs[0].voice).toBe('af_heart');
  t.expect(replyJobs[0].speed).toBe(0.97);
  t.expect(replyJobs[0].text).toBe('Evening, friend.');
  t.expect(replyJobs[2].text).toBe('What can I get you?');
  // spatial: a panner exists for the speaker
  await t.wait(0.2);
  t.expect(vm.playback.panners.has('vireo')).toBe(true);
  dlg.close();
});

test('streamed speech is spoken sentence by sentence before the reply finishes', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const { dlg } = await openConvo(t, 'NPCCafe');
  const npc = t.find('NPCCafe');
  const tts = lastTts();
  const base = tts.speakJobs().length; // whatever the greeting already spoke
  // drive the incremental pump directly (the mock delivers tokens in one burst):
  // a COMPLETE sentence must reach TTS while the reply is still streaming
  npc.convo.streaming = true;
  npc.convo.streamRaw = '';
  npc._pumpStreamingSpeech();
  t.expect(tts.speakJobs().length).toBe(base);
  npc.convo.streamRaw = '{"speech": "The kettle never sleeps. And the roof seat catches';
  npc._pumpStreamingSpeech();
  let jobs = tts.speakJobs();
  t.expect(jobs.length).toBe(base + 1); // the fragment waits, the sentence goes
  t.expect(jobs[base].text).toBe('The kettle never sleeps.');
  // feeding the same partial again must not duplicate the sentence
  npc._pumpStreamingSpeech();
  t.expect(tts.speakJobs().length).toBe(base + 1);
  // the fragment completes; the final response speaks only the REMAINING tail
  npc.convo.streamRaw += ' the best light in the district.", "intent": "none", "accepted": true, "actions": []}';
  npc.convo.streaming = false;
  npc._onResponse(npc.convo.streamRaw, 'player', npc.convo.epoch);
  jobs = tts.speakJobs();
  t.expect(jobs.length).toBe(base + 2);
  const texts = jobs.map((j) => j.text);
  t.expect(new Set(texts).size).toBe(texts.length); // no sentence spoken twice
  t.expect(jobs[base + 1].text).toContain('best light');
  dlg.close();
});

test('the first sentence of a TTS session survives the socket connect (no first-utterance loss)', MOCK, async (t) => {
  // A real WebSocket is CONNECTING for the first milliseconds, and the first
  // speak batch of a session happens in that same tick — those sentences used
  // to be silently dropped (the greeting was lost). They must be buffered and
  // flushed when the socket opens; a stream cancelled before it was sent must
  // never be synthesized.
  const vm = t.find('Voice');
  fakeInstances.length = 0;
  vm.client.available = true;
  vm.client.catalog = {
    voices: [
      { id: 'af_heart', gender: 'female', lang: 'en' },
      { id: 'am_onyx', gender: 'male', lang: 'en' },
    ],
  };
  vm.client.wsFactory = (url) => {
    const ws = new FakeWS(url);
    if (ws.isStt) return ws;
    // TTS: reopening as CONNECTING; the constructor's 'ready' microtask is
    // swallowed until the socket actually opens (0.5 s of game time)
    ws.readyState = 0;
    ws.sent.length = 0;
    const emit = ws._emit.bind(ws);
    ws._emit = (obj) => {
      if (obj.type === 'ready' && ws.readyState !== 1) return;
      emit(obj);
    };
    setTimeout(() => {
      ws.readyState = 1;
      if (ws.onopen) ws.onopen();
      emit({ type: 'ready', sessionId: 'fake-tts', engine: 'fake' });
    }, 0.5);
    return ws;
  };

  const dlg = t.find('Dialogue');
  const npc = t.find('NPCCafe');
  dlg.startConversation(npc);
  await t.until(() => npc.convo.finalSpeech !== '', { within: 2 }); // the greeting exists...
  const tts = fakeInstances.find((w) => !w.isStt);
  t.expect(tts).toBeTruthy();
  t.expect(tts.readyState).toBe(0); // ...but the socket is still connecting
  t.expect(tts.speakJobs().length).toBe(0); // buffered — not lost, not sent yet
  // cancel before the send: the buffered greeting must be pruned
  vm.cancelSpeech(npc.profileId);
  await t.wait(0.7); // the socket opens, the (now empty) buffer flushes
  t.expect(tts.readyState).toBe(1);
  t.expect(tts.speakJobs().length).toBe(0); // the cancelled stream was never synthesized
  // after the socket is open, speech goes straight through
  vm.speak(npc, 'Second chance.');
  await t.wait(0.1);
  const jobs = tts.speakJobs();
  t.expect(jobs.length).toBe(1);
  t.expect(jobs[0].text).toBe('Second chance.');
  dlg.close();
});

test('the spatial panner uses the configured audible radius and inverse attenuation', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  vm.ensureAudio();
  if (!vm.playback) return; // no Web Audio in this run: nothing to assert
  const brain = t.find('Brain');
  const { dlg } = await openConvo(t, 'NPCCafe');
  speakAll(brain, ['A word.']);
  dlg.submit('speak');
  await t.wait(0.5);
  const p = vm.playback.panners.get('vireo');
  t.expect(p).toBeTruthy();
  t.expect(p.distanceModel).toBe('inverse');
  t.expect(p.maxDistance).toBeGreaterThan(1); // audible radius, not global playback
  t.expect(p.rolloffFactor).toBeGreaterThan(0);
  dlg.close();
});

// ---- barge-in, cancellation, staleness ------------------------------------------------

test('barge-in stops the NPC audio, flags the turn and counts the interruption', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  const { dlg } = await openConvo(t, 'NPCWest');
  speakAll(brain, ['One.', 'Two.', 'Three.', 'Four.']);
  dlg.submit('talk to me'); // sending while the greeting speaks is itself an interruption
  const npc = t.find('NPCWest');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  await t.until(() => vm.voice.npcSpeaking, { within: 2 });
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.1);
  const before = vm.stats.interruptions;
  // sustained loud energy while the NPC speaks → speech barge-in
  for (let i = 0; i < 4; i++) vm.injectMicFrame(new Int16Array(512), 0.5);
  await t.wait(0.1);
  t.expect(vm.playback.speakerActive('sable')).toBe(false);
  t.expect(vm.voice.npcSpeaking).toBe(false);
  t.expect(vm.stats.interruptions).toBe(before + 1);
  t.expect(vm.voice.state).toBe('interrupted');
  const logText = document.getElementById('dlg-log').textContent;
  t.expect(logText).toContain('interrupted');
  dlg.close();
});

test('quiet overlap while the NPC talks is not lost: the pre-roll flushes on resume', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const { dlg } = await openConvo(t, 'NPCWest');
  const npc = t.find('NPCWest');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.until(() => !!vm.voice.sttHandle, { within: 2 });
  // spy on what actually reaches the STT session
  const stt = vm.voice.sttHandle;
  const orig = stt.sendFrame.bind(stt);
  let sent = 0;
  stt.sendFrame = (f) => {
    sent++;
    return orig(f);
  };
  // The gate → inject → flush sequence is SYNCHRONOUS on purpose: the
  // orchestrator syncs npcSpeaking from playback state on ticks, and this
  // test drives the transition directly (no await may run between them).
  // 6 QUIET frames (below the barge-in threshold) while the NPC speaks:
  // echo-gated from STT, kept in the pre-roll ring
  vm.voice.setNpcSpeaking(true);
  for (let i = 0; i < 6; i++) vm.injectMicFrame(new Int16Array(512), 0.05);
  const during = sent;
  t.expect(during).toBe(0); // the echo gate held: nothing forwarded mid-speech
  // the NPC stops talking (natural end): the buffered history must reach STT
  vm.voice.setNpcSpeaking(false);
  stt.sendFrame = orig;
  t.expect(sent).toBe(during + 6); // the first words survive the resume
  t.expect(vm.diagnostics.some((d) => d.kind === 'preroll-resume')).toBe(true);
  await t.wait(0.1);
  dlg.close();
});

test('cancelling speech stops playback and drops the cancelled stream', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  const { dlg } = await openConvo(t, 'NPCCafe');
  speakAll(brain, ['First.', 'Second.']);
  dlg.submit('speak');
  const npc = t.find('NPCCafe');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  await t.wait(0.2);
  const tts = lastTts();
  const jobs = tts.speakJobs();
  t.expect(jobs.length).toBeGreaterThanOrEqual(1);
  vm.cancelSpeech('vireo'); // the barge-in / close path
  await t.wait(0.1);
  // a late chunk for the cancelled stream must not reach playback
  tts._emitAudio(jobs[0].streamId, jobs[0].seq);
  await t.wait(0.1);
  t.expect(vm.playback.speakerActive('vireo')).toBe(false);
  t.expect(vm.playback.queuedCount).toBe(0);
  t.expect(vm.diagnostics.some((d) => d.kind === 'cancel-speech')).toBe(true);
  dlg.close();
});

test('cancelling a turn from the panel also invalidates its queued speech', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  const { dlg } = await openConvo(t, 'NPCCafe');
  speakAll(brain, ['First.', 'Second.']);
  dlg.submit('speak');
  const npc = t.find('NPCCafe');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  await t.wait(0.2);
  const tts = lastTts();
  const jobs = tts.speakJobs();
  t.expect(jobs.length).toBeGreaterThanOrEqual(1);
  dlg.cancel(); // the button/text path: generation AND speech are invalidated
  await t.wait(0.1);
  t.expect(npc.convo.pending).toBe(false);
  tts._emitAudio(jobs[0].streamId, jobs[0].seq); // a late chunk of the cancelled stream
  await t.wait(0.1);
  t.expect(vm.playback.speakerActive('vireo')).toBe(false);
  t.expect(vm.playback.queuedCount).toBe(0);
  t.expect(vm.diagnostics.some((d) => d.kind === 'cancel-speech')).toBe(true);
  dlg.close();
});

test('a transcript from a closed conversation epoch is rejected', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const { dlg } = await openConvo(t, 'NPCWest');
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.2);
  const oldStt = lastStt();
  const epochBefore = vm.voice.epoch;
  dlg.close();
  await t.wait(0.2);
  // new conversation with another citizen: the epoch moves on (open AND close stamp it)
  const { dlg: dlg2, npc: npc2 } = await openConvo(t, 'NPCCafe');
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.2);
  t.expect(vm.voice.epoch > epochBefore).toBe(true);
  npc2.memory.conversation.length = 0;
  // the OLD session emits a transcript: stale, must be dropped
  oldStt.emitTranscript('stale words');
  await t.wait(0.2);
  t.expect(npc2.memory.conversation.filter((c) => c.role === 'player').length).toBe(0);
  // the CURRENT session is accepted (join window flushes it into the convo)
  lastStt().emitTranscript('fresh words');
  const heard = await t.until(() => npc2.memory.conversation.some((c) => c.role === 'player' && c.text === 'fresh words'), { within: 4 }).then(() => true).catch(() => false);
  t.expect(heard).toBe(true);
  dlg2.close();
});

test('a late LLM response from a superseded turn never surfaces', MOCK, async (t) => {
  installFakeTransport(t);
  const { dlg, npc } = await openConvo(t, 'NPCWest');
  const epoch = npc.convo.epoch;
  npc.convo.epoch = epoch + 1; // a newer turn has begun
  npc._onResponse('{"speech": "late words", "intent": "none", "accepted": true, "actions": []}', 'player', epoch);
  await t.wait(0.2);
  t.expect(npc.convo.finalSpeech !== 'late words').toBe(true);
  t.expect(npc.memory.conversation.some((c) => c.text === 'late words')).toBe(false);
  npc.convo.epoch = epoch;
  dlg.close();
});

// ---- voice toggle + identities --------------------------------------------------------

test('the NPC voice toggle mutes speech without breaking the conversation', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  vm.setNpcVoiceEnabled(false);
  const { dlg, npc } = await openConvo(t, 'NPCCafe');
  speakAll(brain, ['Silent words.']);
  const rec = vm.speak(npc, 'Silent words.');
  t.expect(rec).toBeNull();
  dlg.submit('speak');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  await t.wait(0.3);
  const tts = lastTts();
  const jobs = tts ? tts.speakJobs() : [];
  t.expect(jobs.length).toBe(0);
  vm.setNpcVoiceEnabled(true);
  dlg.submit('again');
  await t.wait(0.5);
  const tts2 = lastTts(); // the session opens only once voice is back on
  t.expect(tts2).toBeTruthy();
  t.expect(tts2.speakJobs().length).toBeGreaterThanOrEqual(1);
  dlg.close();
});

test('Hungarian text picks the Hungarian voice; English picks the NPC identity', MOCK, async (t) => {
  const { voiceForSpeech, detectTextLanguage } = await import('../scripts/voice/voice-profiles.js');
  t.expect(detectTextLanguage('Hol van a töltőállomás?')).toBe('hu');
  t.expect(detectTextLanguage('Where is the charging station?')).toBe('en');
  const vireo = { voice: { voiceId: 'af_heart', gender: 'female', speed: 0.97, pitchSemitones: 0.5 } };
  const catalog = { voices: [{ id: 'af_heart' }, { id: 'hu_HU-anna-medium' }, { id: 'hu_HU-imre-medium' }] };
  const hu = voiceForSpeech(vireo, 'Jó estét! Hol tudok tölteni?', catalog);
  t.expect(hu.voiceId).toBe('hu_HU-anna-medium');
  t.expect(hu.lang).toBe('hu');
  const en = voiceForSpeech(vireo, 'Good evening!', catalog);
  t.expect(en.voiceId).toBe('af_heart');
  const marlow = { voice: { voiceId: 'am_onyx', gender: 'male', speed: 1.05, pitchSemitones: -1.5 } };
  const huM = voiceForSpeech(marlow, 'Köszönöm szépen.', catalog);
  t.expect(huM.voiceId).toBe('hu_HU-imre-medium');
});

test('the five citizens have distinct, personality-matched voice identities', MOCK, async (t) => {
  const { allProfiles } = await import('../scripts/ai/npc-profiles.js');
  const profiles = allProfiles();
  t.expect(profiles.length).toBe(5);
  const ids = new Set();
  for (const p of profiles) {
    t.expect(!!p.voice).toBe(true);
    t.expect(!!p.voice.voiceId).toBe(true);
    t.expect(p.voice.speed).toBeGreaterThan(0.8);
    t.expect(p.voice.speed).toBeLessThan(1.2);
    ids.add(p.voice.voiceId + '|' + p.voice.speed + '|' + p.voice.pitchSemitones);
  }
  t.expect(ids.size).toBe(5); // every citizen sounds different
});
test('follow-then-stop: the game-side flow of the live stop request (mock decisions)', MOCK, async (t) => {
  installFakeTransport(t);
  const vm = t.find('Voice');
  const brain = t.find('Brain');
  const { dlg, npc } = await openConvo(t, 'NPCMarket'); // Quill, the eager follower
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.2);

  // 1. spoken follow request → mock agrees with follow_player
  brain.mock.setResponder((messages) => {
    const last = String(messages[messages.length - 1].content || '');
    if (/stop following/i.test(last)) {
      return { speech: "Stopped — I've let go of your tail.", intent: 'agree', accepted: true, actions: [{ type: 'stop_following' }] };
    }
    return { speech: 'Sure, I will follow you.', intent: 'agree', accepted: true, actions: [{ type: 'follow_player' }] };
  });
  lastStt().emitTranscript('Please follow me for a little while.');
  await t.until(() => npc.mode === 'follow' || (npc._commitment && npc._commitment.kind === 'follow'), { within: 5 });
  t.expect(npc.mode === 'follow' || (npc._commitment && npc._commitment.kind === 'follow')).toBe(true);

  // the player moves; the follower physically follows
  const player = t.find('Player');
  player.position.set(player.position.x + 6, 1.2, player.position.z);
  await t.wait(1.5);

  // 2. spoken stop request — the exact flow that returned no reply in the live run
  lastStt().emitTranscript('Stop following me now, thank you.');
  await t.until(() => !(npc._commitment && npc._commitment.kind === 'follow') && npc.mode !== 'follow', { within: 6 });
  t.expect(npc.memory.conversation.some((c) => c.role === 'player' && /stop following/i.test(c.text))).toBe(true);
  dlg.close();
});
