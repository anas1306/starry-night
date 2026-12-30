import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skyMatrix, applyMatrix, toAltAz, bodiesAt, riseSet, limitingMagnitude, temperature, starColor } from '../src/astro.js';
import { readStars, buildCatalogue, search } from '../src/catalogue.js';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const reference = JSON.parse(read('./reference.json'));
const bin = read('../data/stars.bin');
const stars = readStars(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
const catalogue = buildCatalogue(stars, JSON.parse(read('../data/star-names.json')), JSON.parse(read('../data/constellations.json')));
const star = (name) => search(catalogue, name)[0];
const PEI = { lat: 46.238, lon: -63.131 };

const rad = Math.PI / 180;
function separation([alt1, az1], [alt2, az2]) {
  const c = Math.sin(alt1 * rad) * Math.sin(alt2 * rad)
    + Math.cos(alt1 * rad) * Math.cos(alt2 * rad) * Math.cos((az1 - az2) * rad);
  return Math.acos(Math.min(1, c)) / rad;
}

for (const c of reference) {
  test(`R1, R3: positions match JPL DE421 within 0.1 degree, ${c.place} ${c.utc}`, () => {
    const date = new Date(c.utc);
    const m = skyMatrix(date, c);
    const bodies = bodiesAt(date, c);
    for (const [name, want] of Object.entries(c.altaz)) {
      const body = bodies.find((b) => b.name === name);
      const dir = body ? body.dir : applyMatrix(m, stars.dir(star(name).index));
      const { alt, az } = toAltAz(dir);
      const off = separation([alt, az], want);
      assert.ok(off < 0.1, `${name} is off by ${off.toFixed(3)} degrees`);
    }
  });
}

test('R1: the catalogue is complete to magnitude 7 and sorted by brightness', () => {
  let n = 0;
  for (let i = 0; i < stars.count; i++) {
    if (stars.mag[i] <= 7) n++;
    if (i) assert.ok(stars.mag[i] >= stars.mag[i - 1]);
  }
  // Counted in the HYG v4.1 source file itself, not in our output.
  assert.equal(n, 15598);
  assert.equal(star('sirius').index, 0);
});

test('R3: the Moon is full on 24 December 2026 and new on 7 January 2027', () => {
  const lit = (d) => bodiesAt(new Date(d), PEI).find((b) => b.name === 'Moon').lit;
  assert.ok(lit('2026-12-24T01:28:00Z') > 0.99);
  assert.ok(lit('2027-01-07T20:24:00Z') < 0.01);
});

test('R6: a star that never sets, one that never rises, and one that does both', () => {
  const now = new Date('2026-12-30T02:00:00Z');
  assert.equal(riseSet(star('Polaris'), now, PEI).always, 'up');
  assert.equal(riseSet(star('Canopus'), now, PEI).always, 'down');
  const { rise, set, always } = riseSet(star('Sirius'), now, PEI);
  assert.equal(always, null);
  assert.ok(rise > now && set > now);
});

test('R6: Sun at the poles reports no rise or set and does not throw', () => {
  const r = riseSet({ kind: 'body', name: 'Sun' }, new Date('2026-12-30T02:00:00Z'), { lat: 90, lon: 0 });
  assert.equal(r.always, 'down');
  const s = riseSet({ kind: 'body', name: 'Sun' }, new Date('2026-12-30T02:00:00Z'), { lat: -90, lon: 0 });
  assert.equal(s.always, 'up');
});

test('R5: longitudes on either side of the date line give the same sky', () => {
  const d = new Date('2026-12-30T02:00:00Z');
  const a = skyMatrix(d, { lat: 10, lon: 180 }), b = skyMatrix(d, { lat: 10, lon: -180 });
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9));
});

test('R8: stars appear in order as the Sun sinks, and moonlight hides faint ones', () => {
  const noMoon = { alt: -30, phaseAngle: 180 }, full = { alt: 60, phaseAngle: 0 };
  const lim = (sunAlt, moon = noMoon) => limitingMagnitude(sunAlt, moon);
  assert.ok(lim(20) < -3, 'no stars by day');
  assert.ok(lim(-6) > -1 && lim(-6) < 3, 'only bright stars at civil dusk');
  assert.ok(lim(-20) > 6.3, 'faint stars in full darkness');
  assert.ok(lim(-20, full) < 5 && lim(-20, full) > 3, 'a full Moon washes out faint stars');
  for (let a = 0; a > -20; a--) assert.ok(lim(a - 1) >= lim(a));
});

test('R1: colour index maps to temperature and tint', () => {
  assert.ok(Math.abs(temperature(0.65) - 5780) < 150, 'Sun-like');
  const [r1, , b1] = starColor(-0.2), [r2, , b2] = starColor(1.8);
  assert.ok(b1 > r1 && r2 > b2);
  assert.equal(temperature(null), null);
});

test('missing distance or colour is null, never a made-up number', () => {
  const noDist = catalogue.find((o) => o.kind === 'star' && stars.dist[o.index] === 0);
  assert.equal(noDist.dist, null);
  for (const o of catalogue) if (o.kind === 'star') assert.ok(o.bv === null || o.bv > -1);
});

test('R7: search finds stars, planets, constellations and Bayer names; nonsense finds nothing', () => {
  assert.equal(star('betel').name, 'Betelgeuse');
  assert.equal(star('jup').name, 'Jupiter');
  assert.equal(star('orion').kind, 'constellation');
  assert.equal(star('alpha lyrae').name, 'Vega');
  assert.equal(star('HIP 32349').name, 'Sirius');
  assert.equal(star('zzzz'), undefined);
  assert.deepEqual(search(catalogue, '  '), []);
});
