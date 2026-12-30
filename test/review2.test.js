// Bugs found by the review of the tonight guide, kept as tests so they cannot come back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { altitudeOf } from '../src/astro.js';
import { buildCatalogue, readStars, search } from '../src/catalogue.js';
import { eventsBetween } from '../src/events.js';
import { bestForBody, compass, eventsFor, howToSee, inFists, tonight } from '../src/guide.js';
import { lookUp, positionInName } from '../src/lookup.js';
import { sampleNight } from '../src/night.js';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const json = (p) => JSON.parse(read(p));
const bin = read('../data/stars.bin');
const catalogue = buildCatalogue(readStars(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)),
  json('../data/star-names.json'), json('../data/constellations.json'), json('../data/messier.json'));
const PEI = { lat: 46.238, lon: -63.131, zone: 'America/Halifax' };
const LONDON = { lat: 51.507, lon: -0.128, zone: 'Europe/London' };
const SYDNEY = { lat: -33.869, lon: 151.209, zone: 'Australia/Sydney' };
const guide = (iso, place) => tonight(sampleNight(new Date(iso), place), place, catalogue);

test('R19: planet events are listed only when the planet can be seen that night', () => {
  const list = eventsFor(new Date('2027-01-01T00:00Z'), new Date('2027-12-31T00:00Z'), PEI);
  const planets = list.filter((e) => e.kind === 'planet' || e.kind === 'pair');
  assert.ok(planets.length >= 4);
  for (const e of planets) assert.ok(bestForBody(e.target, sampleNight(e.time, PEI), PEI), e.title);
  assert.ok(!planets.some((e) => e.title.startsWith('Mercury') && e.time.getUTCMonth() === 2), 'March 2027 is hopeless from PEI');
  assert.ok(planets.some((e) => e.title === 'Venus farthest from the Sun'));
});

test('R19: an eclipse already under way at moonrise or sunrise is listed, at a moment it can be seen', () => {
  const only = (kind, iso, place) => eventsBetween(new Date(+new Date(iso) - 864e5), new Date(+new Date(iso) + 2 * 864e5), place).find((e) => e.kind === kind);
  for (const [kind, iso, place, name] of [['solar', '2028-01-26', LONDON, 'Sun'], ['solar', '2027-08-02', PEI, 'Sun'], ['lunar', '2033-10-08', PEI, 'Moon']]) {
    const e = only(kind, iso, place);
    assert.ok(e, `${kind} ${iso}`);
    assert.ok(altitudeOf(name, e.time, place) > 0, `${kind} ${iso} below the horizon`);
  }
});

test('R18: a peak in daylight is not called tonight at 3 pm', () => {
  const g = guide('2027-12-15T01:00:00Z', PEI).items.find((i) => i.title.startsWith('Geminid'));
  assert.match(g.about, /daylight/);
  assert.match(guide('2027-01-04T01:00:00Z', PEI).items[0].about, /Tonight is the peak, at 11:30 pm/);
});

test('R18: the summary does not contradict itself or the list', () => {
  assert.doesNotMatch(guide('2027-07-04T22:00:00Z', LONDON).summary, /faint stars show well/);
  const s = guide('2027-01-04T12:00:00Z', SYDNEY);
  if (s.items.some((i) => i.title === 'The Moon')) assert.doesNotMatch(s.summary, /No moonlight/);
});

test('R18: directions and heights are worded correctly', () => {
  assert.deepEqual([0, 44, 90, 135, 180, 245, 270, 359].map(compass), ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north']);
  assert.equal(inFists(3), 'just above the horizon');
  assert.equal(inFists(42), '4 fists above the horizon');
  assert.equal(inFists(85), 'almost overhead');
  // An independent check of "which way to look": JPL puts Saturn at azimuth 245, altitude 23.
  const [alt, az] = json('./reference.json')[0].altaz.Saturn;
  assert.equal(`${compass(az)}, ${inFists(alt)}`, 'south-west, 2 fists above the horizon');
});

test('R23: large faint glows are harder to see than stars of the same magnitude', () => {
  assert.match(howToSee(5.7, 6.5, 71), /Binoculars/);
  assert.match(howToSee(3.4, 6.5, 190), /eyes alone/);
  assert.match(howToSee(5.7, 6.5), /eyes alone/);
});

test('R7: all 110 Messier objects can be found offline, by every name', () => {
  for (let n = 1; n <= 110; n++) for (const q of [`M${n}`, `messier ${n}`]) {
    const o = search(catalogue, q)[0];
    assert.ok(o && (o.keys.includes(q.toLowerCase())), q);
  }
  assert.equal(search(catalogue, 'NGC 224')[0].name, 'Andromeda Galaxy');
});

test('R22: decimal minutes are minutes, and an error answer is not "nothing found"', async () => {
  const [ra, dec] = positionInName('4FGL J0534.5+2201');
  assert.ok(Math.abs(ra - 15 * (5 + 34.5 / 60)) < 1e-9 && Math.abs(dec - (22 + 1 / 60)) < 1e-9);
  const busy = async () => ({ ok: true, json: async () => ({ error: { code: 'ratelimited' } }) });
  assert.equal((await lookUp('TRAPPIST-1', busy)).problem, 'offline');
});
