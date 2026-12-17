import { test } from 'draum/test';

// Iteration 6 — quick fix: reliably exiting the dialogue window.
//
// The X button and ESC invoke the SAME close handler: the conversation ends
// immediately, pending LLM/STT/TTS operations are cancelled, NPC speech stops,
// the panel closes, player movement/mouse/camera gating lifts, background
// inference resumes — memory and accepted actions (following) survive. ESC
// works with a single press regardless of input focus, mic activity,
// generation state or pointer lock (the camera never captures the mouse while
// the panel is open, so the browser cannot eat the ESC). CANCEL still only
// interrupts the current response. Stale async responses never reopen it.

const MOCK = { storage: { plasmaMockLlm: '1' } };

const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

// a minimal fake voice transport (the same contract as voice.test.js): the STT
// session becomes ready, so mic/gating states are exercised without a network
function installFakeTransport(t) {
  const vm = t.find('Voice');
  vm.client.wsFactory = (url) => {
    const isStt = url.includes('/ws/stt');
    const ws = {
      url,
      readyState: 1,
      binaryType: '',
      onmessage: null,
      onclose: null,
      onerror: null,
      send: () => {},
      close: () => {
        ws.readyState = 3;
      },
    };
    Promise.resolve().then(() => {
      ws.onmessage?.({ data: JSON.stringify({ type: 'ready', sessionId: 'fake-' + (isStt ? 'stt' : 'tts'), engine: 'fake', sampleRate: 16000 }) });
    });
    return ws;
  };
  vm.client.available = true;
  vm.client.catalog = { voices: [{ id: 'bf_alice', gender: 'female', lang: 'en' }] };
  return vm;
}

async function convo(t, npcName = 'NPCWest') {
  installFakeTransport(t);
  const dlg = t.find('Dialogue');
  const npc = t.find(npcName);
  const player = t.find('Player');
  player.position.set(npc.position.x + 1.5, 1.2, npc.position.z);
  await t.wait(0.2);
  dlg.startConversation(npc);
  await t.wait(0.2);
  return { dlg, npc };
}

test('the X button closes the dialogue through the same handler as ESC', MOCK, async (t) => {
  const { dlg, npc } = await convo(t);
  const closeEl = document.getElementById('dlg-close');
  t.expect(!!closeEl).toBe(true); // the button is visible in the panel head
  t.expect(getComputedStyle(closeEl).display).not.toBe('none');
  // let the greeting settle, then X
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  closeEl.click();
  t.expect(dlg.active).toBe(false);
  t.expect(document.getElementById('dialogue').style.display).toBe('none');
  t.expect(npc.convo.active).toBe(false);
  t.expect(npc.convo.pending).toBe(false);
  // ESC after the close is a harmless no-op (the same guard, one handler)
  esc();
  t.expect(dlg.active).toBe(false);
});

test('ESC closes with a single press even when the text field is not focused', MOCK, async (t) => {
  const { dlg, npc } = await convo(t);
  // take focus away from the input (click elsewhere in the page, as a real
  // player would when reaching for the keyboard without touching the field)
  document.body.focus();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  t.expect(document.activeElement === dlg.inputEl).toBe(false);
  esc(); // ONE press
  t.expect(dlg.active).toBe(false);
  t.expect(document.getElementById('dialogue').style.display).toBe('none');
  t.expect(npc.convo.active).toBe(false);
});

test('ESC mid-generation cancels the LLM turn and closes', MOCK, async (t) => {
  const brain = t.find('Brain');
  const { dlg, npc } = await convo(t);
  brain.mock.manual = true; // the reply hangs: generation is pending
  dlg.submit('tell me about the café');
  await t.wait(0.2);
  t.expect(npc.convo.pending).toBe(true);
  esc();
  t.expect(dlg.active).toBe(false);
  t.expect(npc.convo.pending).toBe(false);
  t.expect(npc.convo.streaming).toBe(false);
  t.expect(npc.convo.handle).toBe(null); // the request was cancelled, not left to stall
  brain.mock.manual = false;
});

test('ESC with the mic on stops the microphone and the STT session', MOCK, async (t) => {
  const vm = t.find('Voice');
  const { dlg } = await convo(t);
  vm.setVirtualMic(true);
  await vm.setMicEnabled(true);
  await t.wait(0.1);
  t.expect(vm.voice.micActive).toBe(true);
  esc();
  t.expect(dlg.active).toBe(false);
  t.expect(vm.voice.micActive).toBe(false); // the mic is released
  t.expect(vm.voice.sttHandle).toBe(null); // the STT session is closed
});

test('closing preserves accepted actions and memory: following the player survives ESC', MOCK, async (t) => {
  const { dlg, npc } = await convo(t);
  dlg.submit('follow me');
  await t.until(() => npc.mode === 'follow', { within: 4 });
  t.expect(npc.memory.hasCommitment('follow')).toBe(true);
  const turns = npc.memory.conversation.length;
  esc();
  t.expect(dlg.active).toBe(false);
  t.expect(npc.mode).toBe('follow'); // the accepted action keeps running
  t.expect(npc.memory.hasCommitment('follow')).toBe(true);
  t.expect(npc.memory.conversation.length).toBe(turns); // memory intact
  await t.wait(0.5);
  t.expect(npc.mode).toBe('follow'); // and it stays followed
});

test('a stale response and a late utterance never reopen the dialogue', MOCK, async (t) => {
  const brain = t.find('Brain');
  const vm = t.find('Voice');
  const { dlg, npc } = await convo(t);
  brain.mock.manual = true;
  dlg.submit('what is this place?');
  await t.wait(0.2);
  esc(); // close while the reply is still in flight
  t.expect(dlg.active).toBe(false);
  // the late reply lands on the cancelled turn: it must not surface anywhere
  brain.mock.resolveNext({ speech: 'LATE words that must not reopen anything.', intent: 'none', accepted: true, actions: [] });
  await t.wait(0.4);
  t.expect(dlg.active).toBe(false);
  t.expect(document.getElementById('dialogue').style.display).toBe('none');
  t.expect(npc.convo.finalSpeech).toBe('');
  // a late STT utterance after the close is dropped (attributed), not submitted
  vm.onPlayerUtterance('late words from a closed conversation', { language: 'en' });
  await t.wait(2.2); // past the 1.6 s join window
  t.expect(dlg.active).toBe(false);
  t.expect(npc.memory.conversation.some((c) => c.role === 'player' && c.text.includes('late words'))).toBe(false);
  t.expect(vm.diagnostics.some((d) => d.kind === 'dropped-utterance')).toBe(true);
  brain.mock.manual = false;
});

test('CANCEL interrupts the current response WITHOUT closing the dialogue', MOCK, async (t) => {
  const brain = t.find('Brain');
  const { dlg, npc } = await convo(t);
  brain.mock.manual = true;
  dlg.submit('tell me about the market');
  await t.wait(0.2);
  t.expect(npc.convo.pending).toBe(true);
  document.getElementById('dlg-cancel').click();
  await t.wait(0.2);
  t.expect(dlg.active).toBe(true); // the panel stays open
  t.expect(document.getElementById('dialogue').style.display).not.toBe('none');
  t.expect(npc.convo.pending).toBe(false); // the response was interrupted
  t.expect(npc.convo.streaming).toBe(false);
  // and the conversation is still usable afterwards
  brain.mock.manual = false;
  dlg.submit('again');
  await t.until(() => !npc.convo.pending && npc.convo.finalSpeech !== '', { within: 4 });
  t.expect(npc.convo.finalSpeech).not.toBe('');
  dlg.close();
});

test('the mouse is not captured while the panel is open (ESC stays one press)', MOCK, async (t) => {
  const tree = t.find('Brain').tree;
  const canvas = tree.canvas;
  const { dlg } = await convo(t);
  let lockRequests = 0;
  const orig = canvas.requestPointerLock ? canvas.requestPointerLock.bind(canvas) : null;
  canvas.requestPointerLock = () => {
    lockRequests++;
  };
  try {
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    t.expect(lockRequests).toBe(0); // open panel: the click belongs to the panel
    esc();
    t.expect(dlg.active).toBe(false);
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    t.expect(lockRequests).toBe(1); // closed: capture works again
  } finally {
    if (orig) canvas.requestPointerLock = orig;
    else delete canvas.requestPointerLock;
  }
});

test('player movement and camera controls are restored after the dialogue closes', MOCK, async (t) => {
  const player = t.find('Player');
  const { dlg } = await convo(t);
  player.position.set(0, 1.2, 0);
  await t.wait(0.3);
  const p0 = player.position.clone();
  t.hold('forward');
  await t.wait(0.6);
  t.release('forward');
  t.expect(player.position.distanceTo(p0)).toBeLessThan(0.2); // gated while open
  esc();
  t.expect(dlg.active).toBe(false);
  const p1 = player.position.clone();
  t.hold('forward');
  await t.wait(0.6);
  t.release('forward');
  t.expect(player.position.distanceTo(p1)).toBeGreaterThan(0.5); // restored after ESC
});

test('background NPC inference resumes after the conversation ends', MOCK, async (t) => {
  const brain = t.find('Brain');
  const { dlg } = await convo(t);
  // a background reflection submitted DURING the conversation is suspended...
  const during = brain.queue.submit({ npcId: 'NPCEast', priority: 'background', messages: [{ role: 'user', content: 'think' }] });
  t.expect(during.id).toBe(0); // skipped: player conversation active
  brain.mock.manual = true;
  const pl = brain.queue.submit({ npcId: 'NPCWest', priority: 'player', messages: [{ role: 'user', content: 'talk' }] });
  brain.queue.pump();
  t.expect(brain.queue.activeRequest().priority).toBe('player');
  pl.cancel();
  brain.mock.manual = false;
  esc();
  await t.wait(0.3); // the Brain's next poll clears the suspension
  t.expect(brain.queue.playerConvoActive).toBe(false);
  const after = brain.queue.submit({ npcId: 'NPCEast', priority: 'background', messages: [{ role: 'user', content: 'think' }] });
  t.expect(after.id).not.toBe(0); // background inference runs again
  after.cancel();
});
test('voice walk releases WASD, writing captures it again and Escape releases the mic', MOCK, async t => {
  const { dlg, npc } = await convo(t);
  const player = t.find('Player');
  const vm = t.find('Voice');
  vm.setVirtualMic(true);
  await dlg.toggleMic();
  t.expect(vm.voice.micActive).toBe(true);
  t.expect(dlg.walking).toBe(true);
  player.position.set(0, 1.2, 0);
  await t.wait(0.3);
  const start = player.position.clone();
  t.hold('forward');
  await t.wait(0.6);
  t.release('forward');
  t.expect(player.position.distanceTo(start)).toBeGreaterThan(0.5);
  document.getElementById('dlg-walk').click();
  t.expect(dlg.walking).toBe(false);
  t.expect(player._talking()).toBe(true);
  t.expect(dlg.npc === npc).toBe(true);
  esc();
  t.expect(vm.voice.micActive).toBe(false);
});

test('a street invitation is optional and continues without a second greeting', MOCK, async t => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  const vm = installFakeTransport(t);
  vm.setNpcVoiceEnabled(false);
  const line = 'A NOIR pultján hagytam a jelvényem.';
  dlg.calls.show(npc, line);
  t.expect(dlg.active).toBe(false);
  t.expect(vm.voice.micActive).toBe(false);
  dlg.startConversation(npc);
  t.expect(npc.convo.finalSpeech).toBe(line);
  t.expect(npc.convo.pending).toBe(false);
  t.expect(npc.hailing).toBe(false);
  t.expect(dlg.calls.trail.has(npc.profileId)).toBe(true);
  esc();
});
