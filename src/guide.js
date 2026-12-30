// Chooses what is worth looking at on one night and says it in plain words.
// tonight() is a pure function: same night and place in, same advice out.

import { applyMatrix, bodiesAt, limitingMagnitude, skyMatrix, toAltAz } from './astro.js';
import { eventsBetween, meteorsPerHour, nearestPeak, SHOWERS } from './events.js';
import { sampleNight } from './night.js';
import { clock } from './time.js';

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (az) => COMPASS[Math.round(az / 45) % 8];

/** Height as something you can measure outside: a fist at arm's length covers about 10 degrees. */
export function inFists(alt) {
  if (alt > 75) return 'almost overhead';
  if (alt < 8) return 'just above the horizon';
  const n = Math.round(alt / 10);
  return `${n} ${n === 1 ? 'fist' : 'fists'} above the horizon`;
}

/** What it takes to see something this faint, under tonight's sky. */
export function howToSee(mag, faintest, size = 0) {
  // A glow spread over a wide patch is harder to see than the same light in one point.
  if (size > 10) mag += 2 * Math.log10(size / 10);
  if (mag < faintest - 0.3) return 'Your eyes alone';
  if (mag < 6) return 'Binoculars, or eyes under a darker sky';
  if (mag < 9) return 'Binoculars';
  if (mag < 12) return 'A telescope';
  return 'A large telescope';
}

const PLANET_NOTES = {
  Venus: 'The brightest thing in the sky after the Moon. People often mistake it for a plane or a UFO.',
  Jupiter: 'Very bright, and it does not twinkle like a star. Steady binoculars show up to four of its moons in a line.',
  Saturn: 'A steady, pale yellow light. The rings need a small telescope.',
  Mars: 'Look for a steady orange light. The colour is rust in its soil.',
  Mercury: 'Low down and only visible for a short time, so many people have never seen it.',
};

const OTHER_NOTES = {
  Uranus: 'Just at the edge of what an eye can see, so it was mistaken for a star until 1781.',
  Neptune: 'Found in 1846 by arithmetic: its pull on Uranus gave away where to look.',
  Pluto: 'Smaller than our Moon and about 6 billion km away. It takes 248 years to go round the Sun. It was called a planet until 2006.',
};

export const noteFor = (name) => PLANET_NOTES[name] ?? OTHER_NOTES[name] ?? '';

const roughly = (n) => (n < 10 ? Math.round(n) : Math.round(n / 5) * 5);

/** The night's half-hours when stars are out, with everything we need to judge them. */
function darkHours(night, place) {
  const out = [];
  for (let i = 0; i < night.times.length; i += 3) {
    if (night.sun[i] > -7) continue;
    const time = night.times[i], bodies = bodiesAt(time, place);
    out.push({ time, sun: night.sun[i], bodies, matrix: skyMatrix(time, place), faintest: limitingMagnitude(bodies[0].alt, bodies[1]) });
  }
  return out;
}

/** The moment with the highest score, with where the thing is then. Ties go to the earlier time. */
function best(hours, where, score) {
  let top = null;
  for (const h of hours) {
    const at = where(h), s = score(at, h);
    if (s > (top?.score ?? 0)) top = { ...at, score: s, time: h.time, faintest: h.faintest };
  }
  return top;
}

const fixed = (dir) => (h) => toAltAz(applyMatrix(h.matrix, dir));
const body = (name) => (h) => h.bodies.find((b) => b.name === name);

/** Expected meteors an hour at each dark half-hour; returns the best of them. */
export function bestForShower(shower, night, place, hours = darkHours(night, place)) {
  return best(hours, fixed(shower.dir), (p, h) => meteorsPerHour(shower, h.time, p.alt, h.faintest));
}

function showerItems(night, place, hours) {
  return SHOWERS.flatMap((s) => {
    const b = bestForShower(s, night, place, hours);
    if (!b || b.score < 4 || b.alt < 9) return [];
    const peak = nearestPeak(s, b.time), tonight = peak >= night.start && peak < night.end;
    const rate = roughly(b.score);
    const at = clock(peak, place.zone), dark = hours.some((h) => Math.abs(h.time - peak) < 1800000);
    const when = !tonight ? '' : dark ? `Tonight is the peak, at ${at}. ` : `This is the best night. The exact peak, ${at}, is in daylight. `;
    return [{
      title: `${s.single} meteor shower`, object: s, time: b.time, alt: b.alt, az: b.az, fov: 110,
      rank: tonight ? 100 : 40 + b.score, // a shower's peak night leads the list
      about: `${when}Expect about ${rate} meteors an hour from a dark place. They can appear anywhere, so lie back and take in as much sky as you can. Give your eyes 20 minutes without a phone.`,
    }];
  });
}

/** People would rather go out at 9 p.m. than 6 a.m. */
const late = (b, hours) => (b.time - hours[0].time) / 3600000 * 1.5;

function planetItems(hours) {
  return Object.entries(PLANET_NOTES).flatMap(([name, about]) => {
    // Prefer the evening: a planet that is well up at 9 p.m. beats one a bit higher at 3 a.m.
    const b = best(hours, body(name), (p, h) => (p.alt > 9 && p.mag < h.faintest ? Math.min(p.alt, 35) - (h.time - hours[0].time) / 3600000 * 2 + 40 : 0));
    if (!b) return [];
    const near = hours.find((h) => h.time === b.time).bodies.filter((o) => o.name !== name && ['Moon', ...Object.keys(PLANET_NOTES)].includes(o.name) && o.alt > 5)
      .map((o) => [o, Math.acos(Math.min(1, o.dir[0] * b.dir[0] + o.dir[1] * b.dir[1] + o.dir[2] * b.dir[2])) * 180 / Math.PI]).find(([, d]) => d < 6);
    const beside = near ? `${near[0].name === 'Moon' ? 'The Moon' : near[0].name} is right beside it tonight. ` : '';
    return [{ title: name, object: { kind: 'body', name }, time: b.time, alt: b.alt, az: b.az, fov: 60, rank: 60 - b.mag * 3 + (near ? 15 : 0) - late(b, hours), about: beside + about }];
  });
}

function sightItems(catalogue, place, hours) {
  // Sights can wait for another night, so only offer ones that are easy this evening.
  const evening = hours.filter((h) => h.time - hours[0].time < 4.5 * 3600000);
  return catalogue.filter((o) => o.kind === 'sight').flatMap((o) => {
    const b = best(evening, fixed(o.dir), (p, h) => (p.alt > 25 && h.faintest > (o.dim ? 5.8 : 3.5) ? p.alt : 0));
    if (!b) return [];
    return [{ title: o.name, object: o, time: b.time, alt: b.alt, az: b.az, fov: o.wide, rank: 30 - o.order, about: aboutSight(o, place) }];
  });
}

/** When a planet, or the Moon, is best placed that night. Null if it is never well up in the dark. */
export function bestForBody(name, night, place) {
  return best(darkHours(night, place), body(name), (p) => (p.alt > 5 ? p.alt : 0));
}

/** Events worth telling someone about: planets only if they can be seen from here that night. */
export function eventsFor(start, end, place) {
  return eventsBetween(start, end, place).filter((e) => {
    if (e.kind !== 'planet' && e.kind !== 'pair' && e.title !== 'Full Moon') return true;
    const night = sampleNight(e.time, place);
    return [e.target, e.also].filter(Boolean).every((name) => bestForBody(name, night, place));
  });
}

export const aboutSight = (o, place) => (place.lat < 0 && o.south) || o.about;

function moonItem(hours) {
  const b = best(hours, body('Moon'), (p, h) => (p.alt > 9 && p.lit > 0.03 ? Math.min(p.alt, 40) - (h.time - hours[0].time) / 3600000 * 2 + 40 : 0));
  if (!b) return [];
  const about = b.lit > 0.95 ? 'Full or nearly so. It rises around sunset and lights up the whole night.'
    : 'With binoculars, look along the line between the bright and dark parts. The low Sun there throws long shadows, so craters stand out.';
  return [{ title: 'The Moon', object: { kind: 'body', name: 'Moon' }, time: b.time, alt: b.alt, az: b.az, fov: 50, rank: 52 - late(b, hours), about }];
}

function summarise(night, place, hours) {
  const at = (t) => clock(t, place.zone);
  if (!hours.length) return 'It does not get dark enough for stars on this night. Pick another date, or a place closer to the equator.';
  const darkest = Math.max(...hours.map((h) => h.faintest));
  if (darkest < 4) return 'The sky stays bright all night, so only the brightest stars and planets show.';
  const fully = night.sun.some((a) => a < -18);
  const span = night.dark && night.dawn && night.dark < night.dawn ? `Fully dark from ${at(night.dark)} to ${at(night.dawn)}.`
    : night.sun.every((a) => a < -18) ? 'Dark right around the clock.' : 'It never gets fully dark on this night, but the bright stars show.';
  const moonUp = hours.filter((h) => h.bodies[1].alt > 0 && h.bodies[1].lit > 0.25);
  if (!moonUp.length) {
    if (!fully) return span;
    const crescent = hours.some((h) => h.bodies[1].alt > 0 && h.bodies[1].lit > 0.03);
    return `${span} ${crescent ? 'The Moon is only a crescent' : 'No moonlight'}, so faint stars show well.`;
  }
  if (moonUp.length > hours.length * 0.85) return `${span} The Moon is up nearly all night and hides fainter stars.`;
  const rising = moonUp[0] !== hours[0];
  // Find the crossing on the finer samples the strip already has.
  const i = night.moon.findIndex((m, k) => k && night.sun[k] < 0 && (rising ? m > 0 && night.moon[k - 1] <= 0 : m <= 0 && night.moon[k - 1] > 0));
  const time = i > 0 ? at(night.times[i]) : at(moonUp[rising ? 0 : moonUp.length - 1].time);
  return rising ? `${span} Go before about ${time}, when the Moon comes up and hides fainter stars.` : `${span} Best after about ${time}, once the Moon has set.`;
}

/** The advice for one night: a sentence or two, and up to six things to look at, best first. */
export function tonight(night, place, catalogue) {
  const hours = darkHours(night, place);
  const items = hours.length ? [...showerItems(night, place, hours), ...planetItems(hours), ...moonItem(hours), ...sightItems(catalogue, place, hours)] : [];
  items.sort((a, b) => b.rank - a.rank);
  return { summary: summarise(night, place, hours), items: items.slice(0, 6) };
}
