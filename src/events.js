// What happens in the sky and when: meteor showers, eclipses, Moon phases,
// planets at their best. No drawing and no page here.

import {
  AngleBetween, Body, GeoVector, MakeTime, NextLunarEclipse, NextLocalSolarEclipse, NextMoonQuarter,
  Observer, SearchLocalSolarEclipse, SearchLunarEclipse, SearchMaxElongation, SearchMoonQuarter,
  SearchRelativeLongitude, SearchSunLongitude, Seasons,
} from '../vendor/astronomy.js';
import { altitudeOf } from './astro.js';

const HOUR = 3600000, DAY = 24 * HOUR;

// Meteor showers -------------------------------------------------------------

const fromDegrees = (ra, dec) => {
  const a = ra * Math.PI / 180, d = dec * Math.PI / 180;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
};

// sun:   how far round its orbit the Earth is at the peak, as the Sun's longitude
// at:    the radiant, the point the meteors stream away from (RA, Dec)
// zhr:   meteors an hour under a perfect sky with the radiant overhead
// grow:  how much more common faint meteors are than ones a magnitude brighter
// half:  hours for the rate to halve either side of the peak
// The first four are from the International Meteor Organization's 2027
// calendar. `half` is our own rough figure: real showers vary year to year.
export const SHOWERS = [
  { name: 'Quadrantids', single: 'Quadrantid', sun: 283.15, at: [230, 49], zhr: 80, grow: 2.1, half: 3, from: 'the asteroid 2003 EH1' },
  { name: 'Lyrids', single: 'Lyrid', sun: 32.32, at: [271, 34], zhr: 18, grow: 2.1, half: 20, from: 'Comet Thatcher' },
  { name: 'Eta Aquariids', single: 'Eta Aquariid', sun: 45.5, at: [338, -1], zhr: 50, grow: 2.4, half: 72, from: 'Halley’s Comet' },
  { name: 'Southern Delta Aquariids', single: 'Southern Delta Aquariid', sun: 128, at: [340, -16], zhr: 25, grow: 2.5, half: 72, from: 'Comet Machholz, probably' },
  { name: 'Perseids', single: 'Perseid', sun: 140.0, at: [48, 58], zhr: 110, grow: 2.2, half: 26, from: 'Comet Swift–Tuttle' },
  { name: 'Orionids', single: 'Orionid', sun: 208, at: [95, 16], zhr: 20, grow: 2.5, half: 60, from: 'Halley’s Comet' },
  { name: 'Leonids', single: 'Leonid', sun: 235.27, at: [152, 22], zhr: 15, grow: 2.5, half: 18, from: 'Comet Tempel–Tuttle' },
  { name: 'Geminids', single: 'Geminid', sun: 262.2, at: [112, 33], zhr: 150, grow: 2.6, half: 14, from: 'the asteroid Phaethon' },
  { name: 'Ursids', single: 'Ursid', sun: 270.7, at: [217, 76], zhr: 10, grow: 2.8, half: 12, from: 'Comet Tuttle' },
].map((s) => ({ ...s, kind: 'shower', dir: fromDegrees(...s.at) }));

const peaks = new Map();

/**
 * When a shower peaks. The Earth crosses the same trail of dust at the same
 * point of its orbit each year, so we search for that point, not for a date.
 */
export function showerPeak(shower, year) {
  const key = `${shower.name} ${year}`;
  if (!peaks.has(key)) {
    // The calendar counts from the equinox of 2000, which has drifted since.
    const drift = 0.01397 * (year - 2000);
    peaks.set(key, SearchSunLongitude((shower.sun + drift) % 360, new Date(Date.UTC(year, 0, 1)), 370).date);
  }
  return peaks.get(key);
}

export function nearestPeak(shower, date) {
  const year = date.getUTCFullYear();
  return [year - 1, year, year + 1].map((y) => showerPeak(shower, y))
    .reduce((a, b) => (Math.abs(b - date) < Math.abs(a - date) ? b : a));
}

/** Meteors an hour one person might count, given the radiant's height and the faintest visible star. */
export function meteorsPerHour(shower, date, radiantAlt, faintest) {
  if (radiantAlt <= 0) return 0;
  const hours = Math.abs(date - nearestPeak(shower, date)) / HOUR;
  if (hours > 14 * 24) return 0;
  return shower.zhr * 0.5 ** (hours / shower.half)
    * Math.sin(radiantAlt * Math.PI / 180) * shower.grow ** Math.min(0, faintest - 6.5);
}

// Everything else --------------------------------------------------------------

/** Runs a "find the next one" search repeatedly until `end`. */
function* repeat(first, next, when, end) {
  for (let e = first; e && when(e) < end; e = next(e)) yield e;
}

function moons(start, end) {
  const out = [];
  for (const q of repeat(SearchMoonQuarter(start), NextMoonQuarter, (x) => x.time.date, end)) {
    if (q.quarter === 0) out.push({ kind: 'moon', title: 'New Moon', time: q.time.date, about: 'No moonlight all night: the best few days of the month for faint things like the Milky Way.' });
    if (q.quarter === 2) out.push({ kind: 'moon', title: 'Full Moon', time: q.time.date, target: 'Moon', about: 'The Moon is up all night and hides most stars. Good for a moonlit walk, poor for stargazing.' });
  }
  return out;
}

/** The moment closest to an eclipse's peak when it is above the horizon, or null. Eclipses often begin or end below it. */
function nearestUp(name, peak, before, after, place) {
  for (let m = 0; m < Math.max(before, after); m += 5) {
    for (const shift of [m, -m]) {
      const time = new Date(+peak + shift * 60000);
      if (shift < after && -shift < before && altitudeOf(name, time, place) > 1) return time;
    }
  }
  return null;
}

function eclipses(start, end, place) {
  const out = [], observer = new Observer(place.lat, place.lon, 0);
  for (const e of repeat(SearchLunarEclipse(start), (x) => NextLunarEclipse(x.peak), (x) => x.peak.date, end)) {
    // The faintest kind, penumbral, looks like an ordinary full Moon.
    const minutes = e.sd_partial; // from the first bite to the peak
    const time = e.kind !== 'penumbral' && nearestUp('Moon', e.peak.date, minutes, minutes, place);
    if (!time) continue;
    const total = e.kind === 'total';
    out.push({
      kind: 'lunar', title: `${total ? 'Total' : 'Partial'} eclipse of the Moon`, time, target: 'Moon',
      about: total ? 'The Moon passes through the Earth’s shadow and turns copper red. Safe to watch with your eyes.' : 'The Earth’s shadow takes a bite out of the Moon. Safe to watch with your eyes.',
    });
  }
  for (const e of repeat(SearchLocalSolarEclipse(start, observer), (x) => NextLocalSolarEclipse(x.peak.time, observer), (x) => x.peak.time.date, end)) {
    const peak = e.peak.time.date, before = (peak - e.partial_begin.time.date) / 60000, after = (e.partial_end.time.date - peak) / 60000;
    const time = nearestUp('Sun', peak, before, after, place);
    if (!time) continue;
    const kind = e.kind[0].toUpperCase() + e.kind.slice(1);
    out.push({
      kind: 'solar', title: `${kind} eclipse of the Sun`, time, target: 'Sun',
      about: `The Moon covers ${+time === +peak ? '' : 'up to '}${Math.round(e.obscuration * 100)}% of the Sun${+time === +peak ? ' from here' : ', but the deepest part is below the horizon from here'}. Never look at the Sun without proper eclipse glasses.`,
    });
  }
  return out;
}

function seasons(start, end, place) {
  const out = [], names = ['Spring equinox', 'Summer solstice', 'Autumn equinox', 'Winter solstice'];
  for (let y = start.getUTCFullYear(); y <= end.getUTCFullYear(); y++) {
    const s = Seasons(y);
    [s.mar_equinox, s.jun_solstice, s.sep_equinox, s.dec_solstice].forEach((t, i) => {
      const title = names[place.lat < 0 ? (i + 2) % 4 : i];
      out.push({
        kind: 'season', title, time: t.date,
        about: { Spr: 'Day and night are about equal, and days are getting longer.', Sum: 'The shortest night of the year.', Aut: 'Day and night are about equal, and nights are getting longer.', Win: 'The longest night of the year.' }[title.slice(0, 3)],
      });
    });
  }
  return out;
}

function planets(start, end) {
  const out = [];
  for (const name of ['Mars', 'Jupiter', 'Saturn']) {
    const again = (t) => SearchRelativeLongitude(Body[name], 0, t);
    for (const t of repeat(again(start), (x) => again(x.AddDays(30)), (x) => x.date, end)) {
      out.push({ kind: 'planet', title: `${name} at its best`, time: t.date, target: name, about: `The Earth passes between ${name} and the Sun, so ${name} is close, bright and up all night.` });
    }
  }
  for (const name of ['Mercury', 'Venus']) {
    const again = (t) => SearchMaxElongation(Body[name], t);
    for (const e of repeat(again(start), (x) => again(x.time.AddDays(10)), (x) => x.time.date, end)) {
      out.push({
        kind: 'planet', title: `${name} farthest from the Sun`, time: e.time.date, target: name,
        about: `${name} stays near the Sun, so this is the easiest time to catch it: look ${e.visibility === 'morning' ? 'east before sunrise' : 'west after sunset'}.`,
      });
    }
  }
  return out;
}

const PAIRED = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];

/** Days when two bright planets come within 2 degrees of each other, away from the Sun's glare. */
function pairings(start, end) {
  const out = [], days = [];
  for (let t = +start - DAY; t <= +end + DAY; t += DAY) {
    const time = MakeTime(new Date(t));
    days.push({ t, at: Object.fromEntries([...PAIRED, 'Sun'].map((n) => [n, GeoVector(Body[n], time, true)])) });
  }
  PAIRED.forEach((a, i) => PAIRED.slice(i + 1).forEach((b) => {
    const apart = days.map((d) => AngleBetween(d.at[a], d.at[b]));
    for (let k = 1; k < days.length - 1; k++) {
      const closest = apart[k] < 2 && apart[k] <= apart[k - 1] && apart[k] < apart[k + 1];
      if (!closest || AngleBetween(days[k].at[a], days[k].at.Sun) < 15) continue;
      out.push({ kind: 'pair', title: `${a} and ${b} close together`, time: new Date(days[k].t), target: b, also: a, about: `Two planets about ${apart[k].toFixed(1)}° apart. A finger held at arm’s length is about 1° wide.` });
    }
  }));
  return out;
}

/** All events between two dates that matter from this place, in order. */
export function eventsBetween(start, end, place) {
  const showers = [];
  for (let y = start.getUTCFullYear(); y <= end.getUTCFullYear(); y++) {
    for (const s of SHOWERS) {
      if (Math.abs(place.lat - s.at[1]) > 85) continue; // its radiant never gets above 5 degrees
      showers.push({ kind: 'shower', title: `${s.single} meteor shower`, time: showerPeak(s, y), shower: s });
    }
  }
  return [...showers, ...moons(start, end), ...eclipses(start, end, place), ...seasons(start, end, place), ...planets(start, end), ...pairings(start, end)]
    .filter((e) => e.time >= start && e.time <= end)
    .sort((a, b) => a.time - b.time);
}
