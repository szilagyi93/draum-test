import { test } from 'draum/test';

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

test('the café counter blocks the player', async (t) => {
  await legs(t, [[-16, -4]]);
  await legs(t, [[-16, -10]]);
  await legs(t, [[-17.6, -13.2]]);
  // push straight into the counter: the player must stop in front of it
  t.hold('back');
  await t.wait(1.2);
  t.release('back');
  const p = t.find('Player').position;
  t.expect(p.z).toBeGreaterThan(-14.6);
});

test('the player can walk around the café furniture', async (t) => {
  await legs(t, [[-16, -4]]);
  await legs(t, [[-16, -9]]);
  await legs(t, [[-14.5, -12.5]]);
  await legs(t, [[-18.5, -13]]);
  await legs(t, [[-19, -11.5]]);
  await legs(t, [[-19, -8.5]]);
  t.expect(t.find('Player').position.y).toBeCloseTo(0.86, 1);
});

test('the café roof can be walked down again', async (t) => {
  await legs(t, [[-23.75, -6.6]]);
  await legs(t, [[-23.75, -14.9]], 20);
  await legs(t, [[-23.75, -15.8]]);
  await legs(t, [[-22.0, -15.8]]);
  await legs(t, [[-22.0, -7.2]], 20);
  await legs(t, [[-19, -7.2]]);
  t.expect(t.find('Player').position.y).toBeGreaterThan(7.4);
  // back down the same way
  await legs(t, [[-22.0, -7.4]]);
  await legs(t, [[-22.0, -15.4]], 20);
  await legs(t, [[-23.2, -15.8]]);
  await legs(t, [[-23.75, -15.2]]);
  await legs(t, [[-23.75, -6.6]], 20);
  t.expect(t.find('Player').position.y).toBeLessThan(1.2);
});

test('the camera stays usable inside the café', async (t) => {
  await legs(t, [[-16, -4]]);
  await legs(t, [[-16, -10]]);
  const cam = t.find('Camera');
  const p = t.find('Player').position;
  t.pointer(640, 360, { down: true });
  t.pointer(1000, 360, { down: true });
  await t.wait(0.3);
  t.pointer(640, 360, { down: false });
  const d = Math.hypot(cam.position.x - p.x, cam.position.y - p.y, cam.position.z - p.z);
  t.expect(Number.isFinite(cam.position.x)).toBe(true);
  t.expect(d).toBeGreaterThan(0.4);
  t.expect(d).toBeLessThanOrEqual(10.0);
  t.expect(cam.position.z).toBeGreaterThan(-16.5);
});

test('the quality preset cycles and changes rendering', async (t) => {
  const q = t.find('Quality');
  const bloom = t.find('Bloom');
  t.expect(q.level).toBe('high');
  t.expect(bloom.visible).toBe(true);
  t.press('quality');
  await t.wait(0.2);
  t.expect(q.level).toBe('low');
  t.expect(bloom.visible).toBe(false);
  t.press('quality');
  await t.wait(0.2);
  t.expect(q.level).toBe('medium');
  t.expect(bloom.visible).toBe(true);
  t.press('quality');
  await t.wait(0.2);
  t.expect(q.level).toBe('high');
});
