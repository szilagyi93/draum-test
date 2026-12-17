// Plasma City — the district clock (pure, Iteration 6).
//
// Game seconds -> district time, and shift membership for hour-gated schedules.
// Derived from the game's own clock (tree.time), so every run stays repeatable.
// The visual day/night rig stays a manual toggle (L) for now; the clock drives
// schedules and what the NPCs know about the time, nothing else.

import { config } from './config.js';

/** Fractional district hour (0–24) at game seconds t. */
export function hourAt(t) {
  const c = config.clock || {};
  const start = c.startHour != null ? c.startHour : 17;
  const rate = c.minutesPerSecond != null ? c.minutesPerSecond : 2;
  return (start + (t * rate) / 60) % 24;
}

/** "HH:MM" district time at game seconds t. */
export function clockText(t) {
  const h = hourAt(t);
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Is game seconds t inside [start, end) — handles a shift crossing midnight ([22, 6]). */
export function inShiftHours(sh, t) {
  if (!Array.isArray(sh) || sh.length < 2) return false;
  const h = hourAt(t);
  const [a, b] = sh;
  return a <= b ? h >= a && h < b : h >= a || h < b;
}