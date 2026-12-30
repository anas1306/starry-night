// R24 to R28: tracking, switches, named views and the details card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodiesAt, toAltAz } from '../src/astro.js';
import { buildCatalogue, readStars, search } from '../src/catalogue.js';
import { formatDec, formatRa, describe, highest, moreAbout, raDec, spectralWords, whereAndWhen } from '../src/details.js';
import { follow, lagBehind } from '../src/follow.js';
import { SHOWERS } from '../src/events.js';
import { DEFAULTS, SWITCHES, VIEWS, matchingView, viewSettings } from '../src/views.js';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const json = (p) => JSON.parse(read(p));
const bin = read('../data/stars.bin');
const catalogue = buildCatalogue(readStars(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)),
  json('../data/star-names.json'), json('../data/constellations.json'), json('../data/messier.json'));
const PEI = { lat: 46.238, lon: -63.131, zone: 'America/Halifax' };
const find = (q) => search(catalogue, q)[0];
const at = new Date('2026-12-30T01:00:00Z');
const more = (o) => Object.fromEntries(moreAbout(o, { date: at, place: PEI, bodies: bodiesAt(at, PEI), catalogue }));
const number = (text) => Number(text.replace(/,/g, '').match(/[\d.]+/)[0]);

test('R24: the view glides to the target, then stays exactly on it however fast it moves', () => {
  let view = { az: 350, alt: 10, fov: 60 }, target = { az: 20, alt: 40 };
  let lag = lagBehind(view, target);
  assert.deepEqual(lag, { az: -30, alt: -30 }, 'turns the short way, through north');
  for (let i = 0; i < 180; i++) {
    target = { az: (target.az + 0.25) % 360, alt: target.alt - 0.3 }; // about an hour a second
    ({ view, lag } = follow(view, target, lag, 1 / 60));
  }
  assert.ok(Math.abs(view.az - target.az) < 1e-6 && Math.abs(view.alt - target.alt) < 1e-6);
  assert.ok(view.alt < 0, 'and follows it under the horizon');
  assert.equal(view.fov, 60);
});

test('R25, R26: every view sets only switches that exist, and none touches red light', () => {
  const keys = SWITCHES.flatMap((g) => g.items.map(([k]) => k));
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual([...keys].sort(), Object.keys(DEFAULTS).sort());
  for (const v of VIEWS) {
    for (const k of v.on) assert.ok(keys.includes(k), `${v.name}: ${k}`);
    assert.ok(!v.on.includes('red'));
    assert.equal(viewSettings(v, { ...DEFAULTS, red: true }).red, true);
    assert.equal(matchingView(viewSettings(v, DEFAULTS))?.name, v.name, 'views are all different');
  }
  assert.equal(matchingView({ ...DEFAULTS, lines: !DEFAULTS.lines, ground: false }), undefined);
});

test('R28: positions are written the way astronomers write them', () => {
  assert.equal(formatRa(279.2347), '18h 36m 56s');
  assert.equal(formatRa(359.9999), '0h 00m 00s');
  assert.equal(formatDec(-16.7161), '−16° 43′');
  assert.equal(formatDec(-0.5), '−0° 30′');
  assert.equal(formatDec(89.9999), '+90° 00′');
  const [ra, dec] = raDec(find('vega').dir);
  assert.ok(Math.abs(ra - 279.235) < 0.02 && Math.abs(dec - 38.784) < 0.02);
});

test('R28: estimated star sizes land near measured ones', () => {
  // Interferometer and eclipse measurements, in Suns.
  for (const [name, size] of [['sirius', 1.71], ['vega', 2.5], ['arcturus', 25.4], ['aldebaran', 45], ['pollux', 9.1], ['rigel', 75]]) {
    const text = more(find(name))['Real size'];
    assert.match(text, /^About/);
    assert.ok(number(text) / size > 0.6 && number(text) / size < 1.6, `${name}: ${text}`);
  }
  const sirius = more(find('sirius'));
  assert.ok(Math.abs(number(sirius['Light output']) - 23) < 4, sirius['Light output']);
  assert.match(sirius['Its light left'], /2018/);
});

test('R28: nothing is invented when the data lacks it', () => {
  const lost = catalogue.find((o) => o.kind === 'star' && !o.dist);
  const facts = more(lost);
  assert.equal(facts['Real size'], undefined);
  assert.equal(facts['Light output'], undefined);
  assert.equal(facts['Its light left'], undefined);
  for (const o of [lost, find('m13'), find('orion'), find('saturn'), find('moon'), find('sun'), find('pluto'), find('big dipper')]) {
    for (const [k, v] of Object.entries(more(o))) assert.ok(v && !/NaN|undefined|null|Infinity/.test(v), `${o.name} ${k}: ${v}`);
  }
});

test('R28: spectral types are explained', () => {
  assert.match(spectralWords('A0Vvar'), /^White.*steady part/);
  assert.match(spectralWords('K1.5III'), /^Orange.*giant/);
  assert.match(spectralWords('M2Iab:'), /^Red.*supergiant/);
  assert.match(spectralWords('B8Ia'), /^Blue-white.*supergiant/);
  assert.match(spectralWords('A2IV'), /subgiant/);
  assert.match(spectralWords('DA2'), /white dwarf/i);
  assert.equal(spectralWords(''), '');
  assert.equal(spectralWords('G5'), 'Yellow star');
});

test('R28: the highest point and constellation are right', () => {
  const { time, alt } = highest(find('sirius'), at, PEI);
  assert.ok(Math.abs(alt - (90 - PEI.lat - 16.75)) < 0.3, `${alt}`);
  assert.ok(time > at);
  const bodies = bodiesAt(at, PEI), saturn = bodies.find((b) => b.name === 'Saturn');
  assert.ok(toAltAz(saturn.dir).alt > 0);
  assert.equal(more(find('vega')).Constellation, 'Lyra');
  assert.ok(more(find('saturn')).Constellation);
  assert.match(more(find('orion'))['Brightest star'], /Rigel/);
});

test('R28: a star whose listed type and colour disagree gets no description or size', () => {
  for (const name of ['capella', 'dubhe', 'almach', 'mira']) {
    const facts = more(find(name));
    assert.match(facts['Kind of star'], /disagree/, name);
    assert.equal(facts['Real size'], undefined, name);
  }
  assert.doesNotMatch(spectralWords('B6Vpe'), /like the Sun/);
});

test('R28: no star is given an impossible size', () => {
  const known = catalogue.filter((o) => o.kind === 'star' && o.dist && o.mag < 6.5);
  for (const o of known) {
    const text = more(o)['Real size'];
    if (text) assert.ok(number(text) < 2200, `${o.name}: ${text}`); // the widest stars known
  }
});

test('R28: the year light left is a real year, no more exact than the distance', () => {
  for (const [dist, year] of [[8.6, /^About 2018$/], [2026.95, /^About 1[0]{0,2} (AD|BC)$|^About \d+ BC$/], [2500, /00 BC$/], [900, /0$/]]) {
    const text = more({ ...find('sirius'), dist })['Its light left'];
    assert.match(text, year);
    assert.doesNotMatch(text, /About 0$/);
  }
});

test('R28: at a pole nothing is ever "highest"', () => {
  const pole = { lat: 90, lon: 0, zone: 'UTC' };
  const { facts } = whereAndWhen(find('vega'), { date: at, place: pole, alt: 38.8 });
  assert.ok(facts.some(([k, v]) => k === 'Highest' && /Stays/.test(v)));
});

test('R21: the meteor rate on the card follows the light it is given', () => {
  const perseids = SHOWERS.find((s) => /Perseid/.test(s.name)), date = new Date('2026-08-13T14:00:00Z');
  const rate = (limit) => Object.fromEntries(describe(perseids, { date, place: PEI, bodies: bodiesAt(date, PEI), limit }).facts)['At this moment'];
  assert.match(rate(-5), /Fewer/);
});
