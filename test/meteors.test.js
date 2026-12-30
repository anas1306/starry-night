import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeteors, meteorPath } from '../src/meteors.js';

const angle = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));

test('R20: every meteor moves straight away from the radiant', () => {
  const radiant = [0, 0.6, -0.8];
  for (const start of [[1, 0, 0], [0, 1, 0], [0.6, 0.8, 0], [0, 0.8, 0.6]]) {
    const path = meteorPath(start, radiant, 0.3), end = path.at(-1);
    assert.ok(angle(end, radiant) > angle(start, radiant));
    // On one great circle: the two short arcs add up exactly to the long one.
    assert.ok(Math.abs(angle(radiant, start) + angle(start, end) - angle(radiant, end)) < 1e-6);
  }
  assert.equal(meteorPath(radiant, radiant, 0.3), null);
});

test('R20: they appear at the rate asked for, and none without a shower', () => {
  let seed = 1, n = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shower = createMeteors(random), seen = new Set();
  for (let i = 0; i < 60 * 400; i++) for (const m of shower.step(1 / 60, 0.5, [0, 1, 0], () => [0.8, 0.6, 0])) if (!seen.has(m)) { seen.add(m); n++; }
  assert.ok(n > 160 && n < 240, `${n} in 400 seconds at one every two seconds`);
  assert.equal(createMeteors().step(1, 100, null, () => [0.8, 0.6, 0]).length, 0);
});
