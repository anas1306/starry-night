// Bugs found by the slice 1 review. Each test failed before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyMatrix, bodiesAt, isUp, riseSet, skyMatrix, toAltAz } from '../src/astro.js';
import { buildCatalogue, readStars, search } from '../src/catalogue.js';
import { nextDark, sampleNight } from '../src/night.js';
import { parseAngle, zoneFor } from '../src/places.js';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const bin = read('../data/stars.bin');
const stars = readStars(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
const catalogue = buildCatalogue(stars, JSON.parse(read('../data/star-names.json')), JSON.parse(read('../data/constellations.json')));
const PEI = { lat: 46.238, lon: -63.131, zone: 'America/Halifax' };
const HOUR = 3600000;

test('R6: a star that only grazes the horizon is up, because air bends its light', () => {
  const s = search(catalogue, 'iota andromedae')[0];
  let lowest = { alt: 90 };
  for (let m = 0; m < 1440; m += 2) {
    const t = new Date(Date.UTC(2026, 11, 30) + m * 60000);
    const { alt } = toAltAz(applyMatrix(skyMatrix(t, PEI), s.dir));
    if (alt < lowest.alt) lowest = { alt, t };
  }
  assert.ok(lowest.alt < 0 && lowest.alt > -0.5);
  assert.equal(riseSet(s, lowest.t, PEI).always, 'up');
});

test('R6: the Sun counts as up from the moment it rises until it sets', () => {
  const sun = { kind: 'body', name: 'Sun' };
  const { rise, set } = riseSet(sun, new Date('2026-12-30T05:00:00Z'), PEI);
  const up = (ms) => isUp(bodiesAt(new Date(ms), PEI)[0], bodiesAt(new Date(ms), PEI)[0].alt);
  assert.deepEqual([up(+rise - 60000), up(+rise + 60000), up(+set - 60000), up(+set + 60000)], [false, true, true, false]);
  assert.equal(riseSet(sun, new Date('2027-03-19T12:00:00Z'), { lat: 90, lon: 0 }).always, 'up');
});

test('R5: coordinates can be typed the ways people write them', () => {
  assert.equal(parseAngle('-63.13'), -63.13);
  assert.equal(parseAngle('−63.13'), -63.13);
  assert.equal(parseAngle('63.13 W'), -63.13);
  assert.equal(parseAngle('33,9° s'), -33.9);
  assert.equal(parseAngle('46.2N'), 46.2);
  for (const bad of ['', 'north', '12x', '--4', '1.2.3']) assert.ok(Number.isNaN(parseAngle(bad)), bad);
});

test('R5: a far-off typed place gets a clock that fits its longitude', () => {
  const d = new Date('2026-12-30T02:00:00Z');
  assert.equal(zoneFor(-63.1, d, 'America/Halifax'), 'America/Halifax');
  assert.equal(zoneFor(139.7, d, 'America/Halifax'), 'Etc/GMT-9'); // the Etc names have the sign backwards
  assert.equal(zoneFor(-179.9, d, 'America/Halifax'), 'Etc/GMT+12');
  assert.equal(zoneFor(179.9, d, 'America/Halifax'), 'Etc/GMT-12');
});

test('R7: numbered Bayer names and accents are found the way people type them', () => {
  const first = (q) => search(catalogue, q)[0]?.name;
  assert.equal(first('alpha centauri'), 'Rigil Kentaurus');
  assert.equal(first('alpha crucis'), 'Acrux');
  assert.equal(first('boötes'), 'Bootes');
});

test('R8: opened in the morning, the app finds the coming night', () => {
  for (const utc of ['2026-12-30T11:00:00Z', '2026-12-30T15:59:00Z', '2026-12-30T16:01:00Z']) {
    const now = new Date(utc), dark = nextDark(now, PEI);
    assert.ok(dark > now && dark - now < 13 * HOUR, utc);
    assert.ok(bodiesAt(dark, PEI)[0].alt < -14);
  }
  assert.equal(nextDark(new Date('2026-06-21T12:00:00Z'), { lat: 69.65, lon: 18.96, zone: 'Europe/Oslo' }), null);
});

test('R4: the night strip runs noon to noon on the days the clocks change, and across the date line', () => {
  const hours = (utc, place) => { const n = sampleNight(new Date(utc), place); return [(n.end - n.start) / HOUR, n]; };
  assert.equal(hours('2026-11-01T15:30:00Z', PEI)[0], 25);
  assert.equal(hours('2026-03-08T12:00:00Z', PEI)[0], 23);
  for (const lon of [179.9, -179.9]) {
    const d = new Date('2026-12-30T02:00:00Z');
    const [h, n] = hours(d, { lat: 0, lon, zone: zoneFor(lon, d, 'UTC') });
    assert.equal(h, 24);
    assert.ok(n.start <= d && d < n.end);
    assert.ok(n.set && n.rise && n.set < n.rise, 'the night is inside the strip');
  }
});

test('R6: faint stars keep their spectral type', () => {
  const faint = catalogue.filter((o) => o.kind === 'star' && o.mag > 7);
  assert.ok(faint.filter((o) => o.spectrum && o.constellation).length > 0.95 * faint.length);
});
