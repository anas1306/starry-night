import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodiesAt } from '../src/astro.js';
import { buildCatalogue, readStars, search } from '../src/catalogue.js';
import { SHOWERS, eventsBetween, meteorsPerHour, showerPeak } from '../src/events.js';
import { howToSee, tonight } from '../src/guide.js';
import { sampleNight } from '../src/night.js';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const bin = read('../data/stars.bin');
const catalogue = buildCatalogue(readStars(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)),
  JSON.parse(read('../data/star-names.json')), JSON.parse(read('../data/constellations.json')));
const PEI = { name: 'Charlottetown', lat: 46.238, lon: -63.131, zone: 'America/Halifax' };
const SYDNEY = { name: 'Sydney', lat: -33.869, lon: 151.209, zone: 'Australia/Sydney' };
const HOUR = 3600000;
const shower = (name) => SHOWERS.find((s) => s.name === name);
const near = (date, iso, hours) => assert.ok(Math.abs(date - new Date(iso)) <= hours * HOUR, `${date.toISOString()} is not near ${iso}`);
const events = (from, to, place = PEI) => eventsBetween(new Date(from), new Date(to), place);
const guide = (iso, place = PEI) => tonight(sampleNight(new Date(iso), place), place, catalogue);

test('R19: the Quadrantid peak matches the IMO calendar, 4 January 2027 03:25 UT', () => {
  near(showerPeak(shower('Quadrantids'), 2027), '2027-01-04T03:25:00Z', 0.5);
});

test('R19: other showers peak on the IMO calendar dates for 2027', () => {
  for (const [name, day] of [['Lyrids', '04-23'], ['Eta Aquariids', '05-06'], ['Perseids', '08-13'], ['Orionids', '10-22'], ['Leonids', '11-18'], ['Geminids', '12-14'], ['Ursids', '12-23']]) {
    near(showerPeak(shower(name), 2027), `2027-${day}T12:00:00Z`, 14);
  }
});

test('R19: planet, Moon and season dates agree with JPL DE421', () => {
  const list = events('2027-01-01T00:00Z', '2027-12-31T00:00Z');
  const at = (title) => { const e = list.find((x) => x.title === title); assert.ok(e, title); return e.time; };
  near(at('Mars at its best'), '2027-02-19T15:51:00Z', 24);
  near(at('Jupiter at its best'), '2027-02-11T00:29:00Z', 24);
  near(at('Saturn at its best'), '2027-10-18T00:36:00Z', 24);
  near(at('New Moon'), '2027-01-07T20:24:00Z', 0.1);
  near(at('Full Moon'), '2027-01-22T12:17:00Z', 0.1);
  near(at('Spring equinox'), '2027-03-20T20:25:00Z', 0.1);
  near(at('Venus and Mars close together'), '2027-11-25T00:00:00Z', 36);
  assert.ok(!list.some((e) => e.title === 'Mercury and Venus close together'), 'lost in the Sun, so not listed');
});

test('R19: eclipses are listed only where they can be seen', () => {
  const find = (place, kind) => events('2028-01-01T00:00Z', '2029-01-05T00:00Z', place).filter((e) => e.kind === kind);
  near(find(PEI, 'lunar')[0].time, '2028-01-12T04:13:00Z', 0.2);
  assert.ok(!find(PEI, 'lunar').some((e) => e.time.getUTCMonth() === 11), 'the December 2028 eclipse is below the PEI horizon');
  assert.ok(find(SYDNEY, 'lunar').some((e) => /Total/.test(e.title)));
  assert.ok(find(SYDNEY, 'solar').some((e) => /Total/.test(e.title) && e.time.toISOString().startsWith('2028-07-22')));
});

test('R19: seasons are named for the hemisphere', () => {
  const title = (place) => events('2027-06-01T00:00Z', '2027-07-01T00:00Z', place).find((e) => e.kind === 'season').title;
  assert.equal(title(PEI), 'Summer solstice');
  assert.equal(title(SYDNEY), 'Winter solstice');
});

test('R21: the meteor rate depends on time, height of the centre, and sky', () => {
  const s = shower('Quadrantids'), peak = showerPeak(s, 2027), hours = (h) => new Date(+peak + h * HOUR);
  assert.ok(Math.abs(meteorsPerHour(s, peak, 90, 6.5) - 80) < 1, 'the headline figure needs a perfect sky');
  assert.ok(meteorsPerHour(s, peak, 30, 6.5) < 45);
  assert.ok(meteorsPerHour(s, peak, 90, 4.5) < 25);
  assert.equal(meteorsPerHour(s, peak, -5, 6.5), 0);
  assert.ok(meteorsPerHour(s, hours(24), 90, 6.5) < 5, 'the Quadrantids are brief');
  assert.equal(meteorsPerHour(s, hours(24 * 60), 90, 6.5), 0);
});

test('R18: on the night of January 3 the guide leads with the Quadrantids', () => {
  const g = guide('2027-01-04T01:00:00Z');
  assert.equal(g.items[0].title, 'Quadrantid meteor shower');
  const { time, object } = g.items[0];
  assert.ok(time > new Date('2027-01-04T03:00:00Z') && time < new Date('2027-01-04T10:30:00Z'), 'best after the centre climbs, before dawn');
  assert.equal(object.kind, 'shower');
});

test('R18: every guide item is up, in a dark enough sky, at the time it gives', () => {
  for (const iso of ['2026-12-30T02:00:00Z', '2027-04-10T02:00:00Z', '2027-08-13T02:00:00Z', '2027-10-20T02:00:00Z']) {
    for (const place of [PEI, SYDNEY]) {
      const g = guide(iso, place);
      assert.ok(g.items.length >= 3 && g.items.length <= 6, `${place.name} ${iso}: ${g.items.length}`);
      assert.ok(g.summary.length > 20);
      for (const i of g.items) {
        assert.ok(i.alt > 8, `${i.title} at ${i.alt}`);
        assert.ok(bodiesAt(i.time, place)[0].alt < -5, `${i.title} in daylight`);
        assert.ok(i.about.length > 30);
      }
    }
  }
});

test('R18: with no darkness the guide says so and does not pretend', () => {
  const g = guide('2026-06-21T12:00:00Z', { name: 'Tromsø', lat: 69.649, lon: 18.956, zone: 'Europe/Oslo' });
  assert.match(g.summary, /does not get dark/);
  assert.equal(g.items.length, 0);
});

test('R7: Pluto and famous sights can be found', () => {
  const first = (q) => search(catalogue, q)[0];
  assert.equal(first('pluto').name, 'Pluto');
  const pluto = bodiesAt(new Date('2026-12-30T02:00:00Z'), PEI).find((b) => b.name === 'Pluto');
  assert.ok(pluto.mag > 13.5 && pluto.mag < 15);
  for (const name of ['Big Dipper', 'Pleiades', 'Andromeda Galaxy', 'Summer Triangle']) assert.equal(first(name).name, name);
});

test('R6: the card says what it takes to see something', () => {
  assert.match(howToSee(0.5, 6.4), /eye/i);
  assert.match(howToSee(5.7, 4), /binoculars/i);
  assert.match(howToSee(7.8, 6.4), /binoculars/i);
  assert.match(howToSee(14.4, 6.4), /large telescope/i);
});
