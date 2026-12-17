import { test } from 'draum/test';

// walk-to helper: drives camera-relative WASD toward a world point
const walkTo = (t, tx, tz, tol = 0.55) => {
  t.drive((tree) => {
    const p = tree.find('Player').position;
    const yaw = tree.find('Camera').yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = -fz;
    const rz = fx;
    let dx = tx - p.x;
    let dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < tol) return {};
    dx /= d;
    dz /= d;
    const fwd = dx * fx + dz * fz;
    const rgt = dx * rx + dz * rz;
    const out = {};
    if (fwd > 0.3) out.forward = true;
    else if (fwd < -0.3) out.back = true;
    if (rgt > 0.3) out.right = true;
    else if (rgt < -0.3) out.left = true;
    return out;
  });
};

const legs = async (t, points, within = 20) => {
  for (const [x, z] of points) {
    walkTo(t, x, z);
    await t.until(() => {
      const p = t.find('Player').position;
      return Math.hypot(p.x - x, p.z - z) < 0.7;
    }, { within });
  }
  t.drive(null);
};

test('the plasma player walks the street and jumps', async (t) => {
  const z0 = t.find('Player').position.z;
  t.hold('forward');
  await t.until(() => t.find('Player').position.x > 8, { within: 6 });
  t.press('jump');
  await t.until(() => t.find('Player').position.y > 1.6, { within: 1.5 });
  await t.until(() => t.find('Player').isOnFloor(), { within: 3 });
  const xLanded = t.find('Player').position.x;
  t.release('forward');
  t.hold('back');
  await t.wait(0.8);
  t.expect(t.find('Player').position.x).toBeLessThan(xLanded);
  t.expect(t.find('Player').position.z).toBeCloseTo(z0, 0);
});

test('mouse look turns the chase camera', async (t) => {
  const yaw0 = t.find('Camera').yaw;
  t.pointer(640, 360, { down: true });
  t.pointer(940, 360, { down: true });
  await t.wait(0.2);
  t.pointer(640, 360, { down: false });
  t.expect(t.find('Camera').yaw).not.toBe(yaw0);
});

test('the mouse wheel changes the camera distance', async (t) => {
  const d0 = t.find('Camera').distance;
  t.wheel(240);
  await t.wait(0.1);
  t.expect(t.find('Camera').distance).toBeGreaterThan(d0);
});

test('the café can be entered and left through the door', async (t) => {
  await legs(t, [[-16, -4]]);
  await legs(t, [[-16, -10.5]]);
  t.expect(t.find('Player').position.z).toBeLessThan(-8);
  await legs(t, [[-16, -4]]);
  t.expect(t.find('Player').position.z).toBeGreaterThan(-6);
});

test('the café roof is reachable over the west stairs', async (t) => {
  await legs(t, [[-23.75, -6.6]]);
  await legs(t, [[-23.75, -14.9]], 20);
  await legs(t, [[-23.75, -15.7]]);
  await legs(t, [[-22.0, -15.7]]);
  await legs(t, [[-22.0, -7.2]], 20);
  await legs(t, [[-19, -7.2]]);
  t.expect(t.find('Player').position.y).toBeGreaterThan(7.4);
});

test('the workshop ramp is climbable to its roof', async (t) => {
  await legs(t, [[18.6, -3.4]]);
  await legs(t, [[18.6, -15.8]], 20);
  await legs(t, [[18.4, -16.4]]);
  await legs(t, [[15, -12]]);
  t.expect(t.find('Player').position.y).toBeGreaterThan(6.2);
});

test('the tower stairs reach the roof garden', async (t) => {
  await legs(t, [[2.85, -6.4]]);
  await legs(t, [[2.85, -15.4]], 20);
  await legs(t, [[2.85, -16.4]]);
  await legs(t, [[3.6, -16.3]]);
  await legs(t, [[4.35, -15.8]]);
  await legs(t, [[4.35, -7.8]], 20);
  await legs(t, [[3.6, -6.9]]);
  await legs(t, [[2.85, -7.4]]);
  await legs(t, [[2.85, -15.4]], 20);
  await legs(t, [[2.85, -16.2]]);
  await legs(t, [[0.8, -16.2]]);
  await legs(t, [[0.8, -14.6]]);
  await legs(t, [[-0.5, -12]]);
  t.expect(t.find('Player').position.y).toBeGreaterThan(12.8);
});

test('crates can be pushed along the sidewalk', async (t) => {
  const crate = () => t.find('Crate1').position.z;
  const z0 = crate();
  await legs(t, [[-8, 4.2]]);
  await legs(t, [[-8, 7.2]]);
  await t.wait(0.6);
  t.expect(crate()).toBeGreaterThan(z0 + 0.4);
});

test('plasma NPCs wander on their own', async (t) => {
  const n = t.find('NPCWest');
  const p0 = { x: n.position.x, z: n.position.z };
  await t.wait(8);
  const moved = Math.hypot(n.position.x - p0.x, n.position.z - p0.z);
  t.expect(moved).toBeGreaterThan(0.4);
});

test('the L key flips between night and day', async (t) => {
  t.expect(t.find('City').night).toBe(true);
  t.press('daynight');
  await t.wait(0.2);
  t.expect(t.find('City').night).toBe(false);
  t.press('daynight');
  await t.wait(0.2);
  t.expect(t.find('City').night).toBe(true);
});