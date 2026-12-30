import test from 'node:test';
import assert from 'node:assert/strict';
import { lookUp, positionInName } from '../src/lookup.js';

// Shaped like real Wikidata answers, with the values it returned on 30 December 2026.
const amount = (v, unit) => [{ mainsnak: { datavalue: { value: { amount: v, unit: `http://www.wikidata.org/entity/${unit}` } } } }];
const mag = (v, band) => ({ ...amount(v, '1')[0], qualifiers: { P1227: [{ datavalue: { value: { id: band } } }] } });
const ENTITIES = {
  Q23986556: {
    labels: { mul: { value: 'TRAPPIST-1' } }, descriptions: { en: { value: 'ultra-cool dwarf star in Aquarius constellation' } },
    claims: {
      P6257: amount('+346.62236872857875', 'Q28390'), P6258: amount('-5.04139925051833', 'Q28390'), P2583: amount('+11.9', 'Q12129'),
      P1215: [mag('+14.024', 'Q15987557'), mag('+18.798', 'Q4892529')], P215: [{ mainsnak: { datavalue: { value: 'M7.5e' } } }],
    },
  },
  Q125146266: { labels: { en: { value: 'ZTF J203349.8+322901.1' } }, descriptions: { en: { value: 'double-faced white dwarf star in the constellation Cygnus' } }, claims: {} },
  Q3126158: { labels: { en: { value: "Halley's Comet" } }, descriptions: { en: { value: '1986 video game' } }, claims: {} },
};
const fake = (ids) => async (url) => ({
  ok: true,
  json: async () => (url.includes('wbsearchentities') ? { search: ids.map((id) => ({ id })) } : { entities: Object.fromEntries(ids.map((i) => [i, ENTITIES[i]])) }),
});

test('R22: reads a position out of a survey name', () => {
  const [ra, dec] = positionInName('ZTF J203349.8+322901.1');
  assert.ok(Math.abs(ra - 15 * (20 + 33 / 60 + 49.8 / 3600)) < 1e-9);
  assert.ok(Math.abs(dec - (32 + 29 / 60 + 1.1 / 3600)) < 1e-9);
  const south = positionInName('2MASS J00361617−1821104'); // digits run on without a decimal point
  assert.ok(Math.abs(south[0] - 15 * (36 / 60 + 16.17 / 3600)) < 1e-9);
  assert.ok(Math.abs(south[1] + (18 + 21 / 60 + 10.4 / 3600)) < 1e-9);
  const [r2, d2] = positionInName('PSR J1921+2153');
  assert.ok(Math.abs(r2 - 15 * (19 + 21 / 60)) < 1e-9 && Math.abs(d2 - (21 + 53 / 60)) < 1e-9);
  for (const no of ['TRAPPIST-1', 'HD 209458', 'J999999+999999', 'Jupiter']) assert.equal(positionInName(no), null, no);
});

test('R22: a star found online comes back with its details', async () => {
  const { object } = await lookUp('trappist-1', fake(['Q23986556']));
  assert.equal(object.name, 'TRAPPIST-1');
  assert.equal(object.mag, 18.798, 'the brightness as an eye sees it, not in infrared');
  assert.ok(Math.abs(object.dist - 11.9 * 3.26156) < 0.01, 'parsecs become light-years');
  assert.equal(object.spectrum, 'M7.5e');
  assert.ok(Math.abs(Math.asin(object.dir[2]) * 180 / Math.PI + 5.0414) < 0.001);
});

test('R22: when the online entry has no position, the one in the name is used', async () => {
  const { object } = await lookUp('ZTF J203349.8+322901.1', fake(['Q125146266']));
  assert.match(object.about, /double-faced white dwarf/i);
  assert.ok(object.dir[2] > 0.5);
  assert.equal(object.mag, null);
});

test('R22: offline still works for names that hold a position, and otherwise says so', async () => {
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  assert.ok((await lookUp('ZTF J203349.8+322901.1', offline)).object);
  assert.equal((await lookUp('TRAPPIST-1', offline)).problem, 'offline');
});

test('R22: things that are not in the sky are refused', async () => {
  assert.equal((await lookUp("Halley's Comet", fake(['Q3126158']))).problem, 'none');
  assert.equal((await lookUp('zzzqq', fake([]))).problem, 'none');
});
