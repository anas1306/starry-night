import test from 'node:test';
import assert from 'node:assert/strict';
import { viewMatrix, project, unproject, clampView } from '../src/projection.js';
import { fromLocalInput, toLocalInput, clock, zoneName } from '../src/time.js';

test('R2: what is under a screen point projects back to that point', () => {
  for (const view of [{ az: 0, alt: 0, fov: 60 }, { az: 210, alt: 89, fov: 120 }, { az: 359, alt: -40, fov: 4 }]) {
    const m = viewMatrix(view);
    for (const [x, y] of [[400, 300], [0, 0], [790, 20]]) {
      const p = project(unproject(x, y, m, view.fov, 800, 600), m, view.fov, 800, 600);
      assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-6);
    }
  }
});

test('R2: east is to the right when facing north, and up is up', () => {
  const m = viewMatrix({ az: 0, alt: 0, fov: 60 });
  const east = project([0.3, 0, -0.95], m, 60, 800, 600), high = project([0, 0.3, -0.95], m, 60, 800, 600);
  assert.ok(east.x > 400 && Math.abs(east.y - 300) < 1e-6);
  assert.ok(high.y < 300);
});

test('R2: the view cannot tumble over the top or zoom out of range', () => {
  const v = clampView({ az: -10, alt: 120, fov: 500 });
  assert.equal(v.az, 350);
  assert.ok(v.alt <= 90 && v.fov <= 150);
});

test('R4: local times convert both ways across time zones and daylight saving', () => {
  const pei = 'America/Halifax';
  assert.equal(fromLocalInput('2026-12-29T22:00', pei).toISOString(), '2026-12-30T02:00:00.000Z');
  assert.equal(fromLocalInput('2026-07-01T22:00', pei).toISOString(), '2026-07-02T01:00:00.000Z');
  assert.equal(fromLocalInput('2026-12-29T22:00', 'Asia/Kolkata').toISOString(), '2026-12-29T16:30:00.000Z');
  for (const z of [pei, 'Pacific/Auckland', 'UTC']) {
    const d = new Date('2026-10-31T09:15:00Z');
    assert.equal(+fromLocalInput(toLocalInput(d, z), z), +d);
  }
  assert.equal(fromLocalInput('', pei), null);
});

test('R4: a place in another zone shows its own time and names the zone', () => {
  const d = new Date('2026-12-30T02:00:00Z');
  assert.match(clock(d, 'America/Halifax'), /10:00/);
  assert.match(clock(d, 'Asia/Tokyo'), /11:00/);
  assert.ok(zoneName(d, 'America/Halifax').length > 1);
});
