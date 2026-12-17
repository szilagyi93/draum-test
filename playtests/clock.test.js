import { test } from 'draum/test';

// Iteration 6 — the district clock and hour-gated shifts.
// Pure-module contracts (time mapping, midnight-crossing shifts, work gating)
// plus the wiring: what the NPC's prompt knows about the time, what the
// Observatory shows, and the honest fallback when the clock is off.
// Deterministic: the clock derives from the game's own tree.time.

const MOCK = { storage: { plasmaMockLlm: '1' } };
const HHMM = /\d{2}:\d{2}/;

test('the district clock maps game seconds to hours and wraps at midnight', async (t) => {
  const { hourAt, clockText, inShiftHours } = await import('../scripts/ai/clock.js');
  // default config: startHour 17, 2 district minutes per real second
  t.expect(hourAt(0)).toBe(17);
  t.expect(hourAt(30)).toBe(18); // 30 s * 2 min = one district hour
  t.expect(clockText(0)).toBe('17:00');
  t.expect(clockText(45)).toBe('18:30');
  t.expect(hourAt(720)).toBe(17); // 12 real minutes = one district day (exact arithmetic)
  // shift membership, including a shift that crosses midnight
  t.expect(inShiftHours([8, 18], 0)).toBe(true); // 17:00 is inside
  t.expect(inShiftHours([8, 18], 60)).toBe(false); // 19:00 is outside
  t.expect(inShiftHours([7, 19], 0)).toBe(true);
  t.expect(inShiftHours([22, 6], 180)).toBe(true); // 23:00
  t.expect(inShiftHours([22, 6], 300)).toBe(true); // 03:00 (crossed midnight)
  t.expect(inShiftHours([22, 6], 570)).toBe(false); // 12:00
  t.expect(inShiftHours(null, 0)).toBe(false); // no schedule at all
});

test('work is gated by the shift: an off-shift citizen never chooses work', async (t) => {
  const { decideActivity } = await import('../scripts/ai/utility.js');
  const npc = t.find('NPCCafe'); // Vireo: shift [8,18), diligence 0.85, has a workLocation
  const needs = { energy: 0.9, stress: 0.1, social: 0.1, curiosity: 0.2 };
  const pos = { x: npc.position.x, y: npc.position.y, z: npc.position.z };
  const on = decideActivity(npc.profile, needs, pos, { onShift: true });
  const off = decideActivity(npc.profile, needs, pos, { onShift: false });
  t.expect(on.activity).toBe('work');
  t.expect(off.activity).not.toBe('work');
});

test('the live NPC shift state agrees with the pure clock', MOCK, async (t) => {
  const { inShiftHours } = await import('../scripts/ai/clock.js');
  const npc = t.find('NPCCafe');
  t.expect(npc.profile.behavior.shiftHours).toEqual([8, 18]);
  t.expect(npc._onShift()).toBe(inShiftHours(npc.profile.behavior.shiftHours, npc.tree.time));
});

test('the prompt tells the model the district time and its shift truth', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCCafe');
  const brain = t.find('Brain');
  dlg.startConversation(npc);
  await t.wait(0.4);
  const sys = brain.mock.lastMessages && brain.mock.lastMessages[0].content;
  t.expect(!!sys).toBe(true);
  t.expect(sys).toContain('District clock');
  t.expect(HHMM.test(sys)).toBe(true);
  t.expect(sys.includes('ON SHIFT')).toBe(npc._onShift());
  dlg.close();
});

test('the Observatory shows the clock and the shift truth per NPC', MOCK, async (t) => {
  const brain = t.find('Brain');
  await t.wait(0.4);
  const st = brain.observatory.getNpcState('vireo');
  t.expect(st).toBeTruthy();
  t.expect(typeof st.clock).toBe('string');
  t.expect(HHMM.test(st.clock)).toBe(true);
  t.expect(st.onShift).toBe(t.find('NPCCafe')._onShift());
});

test('clock off: the old personality default stands and the prompt says nothing', MOCK, async (t) => {
  const { config, setConfig } = await import('../scripts/ai/config.js');
  const npc = t.find('NPCCafe');
  setConfig({ clock: { ...config.clock, enabled: false } });
  t.expect(npc._onShift()).toBe(npc.profile.personality.diligence > 0.6);
  t.expect(npc._clockLine()).toBe('');
  setConfig({ clock: { ...config.clock, enabled: true } });
  t.expect(npc._onShift()).toBe(true); // back on: 17:xx is inside [8,18)
});