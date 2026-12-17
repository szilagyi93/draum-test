// Plasma City: a third-person cyberpunk neighbourhood of plasma lifeforms.
export const game = {
  format: 1,
  name: 'Plasma City',
  main: 'scenes/main.scene.js',
  seed: 7,
  view: [1280, 720],
};

export const input = {
  left: ['KeyA', 'ArrowLeft', 'pad:lx-'],
  right: ['KeyD', 'ArrowRight', 'pad:lx+'],
  forward: ['KeyW', 'ArrowUp', 'pad:ly-'],
  back: ['KeyS', 'ArrowDown', 'pad:ly+'],
  jump: ['Space', 'pad:a'],
  sprint: ['ShiftLeft', 'pad:lt'],
  daynight: ['KeyL'],
  quality: ['KeyQ'],
  talk: ['KeyF', 'pad:x'],
  walkTalk: ['KeyG'],
  voicemic: ['KeyV'],
  siege: ['KeyB'],
  fire: ['mouse:left', 'KeyJ'],
  pulse: ['Digit1'],
  heavy: ['Digit2'],
  broadcast: ['KeyY'],
  release: ['KeyX'],
  districtMap: ['KeyM'],
  observatory: ['KeyO'],
};

export const sounds = {
  jump: [0.9, , 320, 0.02, 0.09, 0.14, , 1.8, 14],
  land: [1.1, , 180, 0.02, 0.08, 0.1, , 0.6, 8],
  step: [1.6, , 520, 0.01, 0.03, 0.04, , 1.2],
  talkOpen: [1.3, , 660, 0.02, 0.06, 0.12, , 1.4, 6],
  talkSend: [1.5, , 880, 0.01, 0.04, 0.07, , 1.2, 4],
  talkReceive: [1.2, , 990, 0.02, 0.07, 0.14, , 1.5, 8],
  actionOk: [1.4, , 720, 0.02, 0.06, 0.12, , 1.6, 10],
  pulseShot: [0.26, 0, 670, 0.005, 0.03, 0.09, 2, 1, -22],
  heavyShot: [0.55, 0, 180, 0.01, 0.09, 0.34, 3, 1, -5, 0, 0, 0, 0, 0.6],
  shatter: [0.52, 0, 96, 0.01, 0.09, 0.42, 4, 1, -2, 0, 0, 0, 0, 1],
  hostile: [0.23, 0, 330, 0.01, 0.04, 0.16, 1, 1, -7],
  actionFail: [1.7, , 200, 0.02, 0.09, 0.16, , 0.5, 5],
};