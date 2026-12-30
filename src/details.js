// Everything the card says about an object. No page code here: it returns
// lists of [label, text] and main.js puts them on the card.

import {
  Body, Constellation, DefineStar, EquatorFromVector, MakeTime, Observer, SearchHourAngle, Vector,
} from '../vendor/astronomy.js';
import { applyMatrix, isUp, moonPhase, riseSet, skyMatrix, temperature, toAltAz } from './astro.js';
import { meteorsPerHour, nearestPeak } from './events.js';
import { aboutSight, howToSee, noteFor } from './guide.js';
import { clock, day } from './time.js';

const RAD = Math.PI / 180;
const DARK_SKY = 6.5; // the faintest star an eye can see far from town, with no Moon
const PHASES = ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

/** Diameter in km, length of a day, length of a year. */
const WORLDS = {
  Sun: [1391400, 'About 25 days at its equator', ''],
  Moon: [3475, '29.5 days from noon to noon', '27.3 days around the Earth'],
  Mercury: [4879, '176 Earth days from noon to noon', '88 Earth days'],
  Venus: [12104, '117 Earth days from noon to noon', '225 Earth days'],
  Mars: [6779, '24 h 40 min', '687 Earth days'],
  Jupiter: [139820, '9 h 56 min', '11.9 Earth years'],
  Saturn: [116460, '10 h 33 min', '29.4 Earth years'],
  Uranus: [50724, '17 h 14 min', '84 Earth years'],
  Neptune: [49244, '16 h 7 min', '165 Earth years'],
  Pluto: [2377, '6.4 Earth days', '248 Earth years'],
};

const commas = (n) => Math.round(n).toLocaleString('en-CA');
/** Two meaningful digits: these are estimates, and more digits would be a false promise. */
const rough = (n) => Number(n.toPrecision(2)).toLocaleString('en-CA', { maximumFractionDigits: 5 });
const two = (n) => String(n).padStart(2, '0');
const lightYears = (d) => (d >= 1e6 ? `${(d / 1e6).toLocaleString('en-CA', { maximumSignificantDigits: 3 })} million ly` : `${d < 100 ? d.toFixed(1) : commas(d)} ly`);

/** Right ascension and declination in degrees, for a direction in star axes. */
export const raDec = ([x, y, z]) => [(Math.atan2(y, x) / RAD + 360) % 360, Math.atan2(z, Math.hypot(x, y)) / RAD];

/** Right ascension is an angle written as a time: 24 hours make a full turn. */
export function formatRa(degrees) {
  const s = Math.round(degrees * 240) % 86400;
  return `${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
}

export function formatDec(degrees) {
  const m = Math.round(Math.abs(degrees) * 60);
  return `${degrees < 0 ? '−' : '+'}${Math.floor(m / 60)}° ${two(m % 60)}′`;
}

const COLOURS = { O: 'Blue', B: 'Blue-white', A: 'White', F: 'Yellow-white', G: 'Yellow', K: 'Orange', M: 'Red', C: 'Deep red', S: 'Red' };

/** What a type like "K1.5III" means: the letter is colour, the Roman numeral is size. */
export function spectralWords(type) {
  if (/^D[ABOQZC]/.test(type)) return 'White dwarf, the core of a dead star';
  const colour = COLOURS[type?.[0]];
  if (!colour) return '';
  const size = type.match(/^[A-Z][\d.]*[^IV]*?(Ia|Ib|III|II|IV|I|V)/)?.[1];
  const word = { I: 'supergiant', Ia: 'supergiant', Ib: 'supergiant', II: 'bright giant', III: 'giant', IV: 'subgiant, starting to swell', V: 'star in the long, steady part of its life' }[size];
  return `${colour} ${word ?? 'star'}`;
}

/** The colours (B−V) each letter can have. Dust reddens many stars, so the upper ends are generous. */
const RANGES = { O: [-0.5, 0.5], B: [-0.5, 0.5], A: [-0.3, 0.6], F: [0.05, 0.95], G: [0.4, 1.4], K: [0.65, 1.9], M: [1.2, 9] };

/** Some catalogue entries are really two stars, or were typed from the fainter one. Their colour gives them away. */
function typeFitsColour({ spectrum, bv }) {
  const range = RANGES[spectrum?.[0]];
  return !/comp/.test(spectrum) && (!range || bv === null || (bv >= range[0] && bv <= range[1]));
}

/** Light output and width compared with the Sun, or null where the data is missing. */
function starSize({ mag, dist, bv, spectrum }) {
  if (!dist) return null;
  const absolute = mag - 5 * Math.log10(dist / 3.26156 / 10), light = 10 ** (0.4 * (4.83 - absolute));
  const kelvin = temperature(bv);
  // The sum below only holds for ordinary stars of a known, single colour.
  if (!kelvin || bv > 1.9 || /^[CNRSW]/.test(spectrum) || !typeFitsColour({ spectrum, bv })) return { absolute, light, width: null };
  // Cool and very hot stars shine mostly in light we cannot see. This curve (Reed 1998) adds it back.
  const t = Math.log10(kelvin) - 4;
  const correction = -8.499 * t ** 4 + 13.421 * t ** 3 - 8.131 * t ** 2 - 3.901 * t - 0.438;
  const all = 10 ** (0.4 * (4.74 - absolute - correction));
  return { absolute, light, width: Math.sqrt(all) * (5772 / kelvin) ** 2 };
}

/** The year light set out. Far distances are less certain, so round more. There is no year 0. */
function yearLeft(date, dist) {
  const step = dist < 100 ? 1 : dist < 1000 ? 10 : 100;
  const year = Math.round((date.getUTCFullYear() + date.getUTCMonth() / 12 - dist) / step) * step;
  if (year > 0) return `About ${year}${year < 1000 ? ' AD' : ''}`;
  return `About ${(-year || 1).toLocaleString('en-CA')} BC`;
}

/** The next time it stands highest, due south or due north, and how high that is. */
export function highest(o, date, place) {
  const time = MakeTime(date);
  let body = Body[o.name];
  if (o.kind !== 'body') {
    const eq = EquatorFromVector(new Vector(...o.dir, time));
    DefineStar(Body.Star1, eq.ra, eq.dec, 1000);
    body = Body.Star1;
  }
  const h = SearchHourAngle(body, new Observer(place.lat, place.lon, 0), 0, time, +1);
  return { time: h.time.date, alt: h.hor.altitude };
}

/** The transpose of the sky matrix turns a local direction back into star axes. */
const toStarAxes = (dir, date, place) => {
  const m = skyMatrix(date, place);
  return applyMatrix([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], dir);
};

/** The main facts, and one or two sentences. */
export function describe(o, { date, place, bodies, limit, note }) {
  const facts = [], b = o.kind === 'body' && bodies.find((x) => x.name === o.name);
  let kind = '', about = note ?? '';
  if (b) {
    kind = { Sun: 'Our star', Moon: 'Our moon', Pluto: 'Dwarf planet' }[o.name] ?? 'Planet';
    about ||= noteFor(o.name);
    facts.push(['Magnitude', b.mag.toFixed(1)]);
    facts.push(['Distance', o.name === 'Moon' ? `${commas(Math.round(b.au * 1495978.707) * 100)} km` : `${b.au.toFixed(2)} au`]);
    if (o.name === 'Moon') facts.push(['Phase', PHASES[Math.round(moonPhase(date) / 45) % 8]]);
    if (o.name !== 'Sun') facts.push(['Sunlit', `${Math.round(b.lit * 100)}%`]);
  } else if (o.kind === 'star') {
    kind = [o.proper && o.formal, o.constellation && `in ${o.constellation}`].filter(Boolean).join(', ') || 'Star';
    const kelvin = temperature(o.bv);
    facts.push(['Magnitude', o.mag.toFixed(2)]);
    facts.push(['Distance', o.dist ? lightYears(o.dist) : 'Not measured']);
    facts.push(['Surface', kelvin ? `About ${commas(Math.round(kelvin / 100) * 100)} K` : 'Not measured']);
    facts.push(['Type', o.spectrum || 'Not listed']);
  } else if (o.kind === 'shower') {
    const { alt } = toAltAz(applyMatrix(skyMatrix(date, place), o.dir));
    const rate = meteorsPerHour(o, date, alt, limit), peak = nearestPeak(o, date);
    kind = 'Meteor shower';
    about ||= 'The ring marks the point the meteors stream away from. They can appear anywhere in the sky.';
    facts.push(['Peak', `${clock(peak, place.zone)}, ${day(peak, place.zone).replace(/,? \d{4}$/, '')}`]);
    facts.push(['At this moment', rate < 1 ? 'Fewer than 1 an hour' : `About ${Math.round(rate)} an hour`]);
    facts.push(['Dust from', o.from]);
  } else if (o.kind === 'sight') {
    kind = 'Famous sight';
    about ||= aboutSight(o, place);
  } else if (o.kind === 'deep' || o.kind === 'online') {
    kind = o.kind === 'deep' ? [o.type, o.name !== o.id && o.id].filter(Boolean).join(', ') : 'Found online';
    about ||= o.about ?? '';
    facts.push(['Magnitude', o.mag === null ? 'Not listed' : o.mag.toFixed(1)]);
    if (o.dist) facts.push(['Distance', lightYears(o.dist)]);
    if (o.spectrum) facts.push(['Type', o.spectrum]);
  } else {
    kind = o.english === o.name ? 'Constellation' : `Constellation, “${o.english}”`;
  }
  const mag = b ? b.mag : o.mag;
  facts.push(['To see it', o.name === 'Sun' ? 'Only with eclipse glasses'
    : o.kind === 'shower' || o.kind === 'constellation' ? 'Your eyes alone'
      : typeof mag === 'number' ? howToSee(mag, DARK_SKY, o.size) : 'Unknown: its brightness is not listed']);
  if (o.name === 'Sun') about ||= 'Never look at the Sun directly, and never through binoculars or a telescope.';
  return { kind, facts, about };
}

/** Which way it is and when it rises, sets and stands highest. */
export function whereAndWhen(o, { date, place, alt, radius }) {
  const { zone } = place, up = isUp({ radius }, alt), { rise, set, always } = riseSet(o, date, place);
  // A rise or set can fall on the next day, so say which day when it does.
  const when = (t) => (day(t, zone) === day(date, zone) ? clock(t, zone) : `${clock(t, zone)}, ${day(t, zone).split(',')[0]}`);
  const facts = [];
  if (o.kind === 'shower') return { up, always, rises: rise && when(rise), facts }; // its peak matters more
  if (always) {
    facts.push(['Rise and set', o.kind === 'body'
      ? (always === 'up' ? 'Up all day' : 'Down all day')
      : (always === 'up' ? 'Never sets here' : 'Never rises here')]);
  } else {
    const rows = [['Rises', rise ? when(rise) : 'Not in the next day'], ['Sets', set ? when(set) : 'Not in the next day']];
    facts.push(...(up ? rows.reverse() : rows));
  }
  if (Math.abs(place.lat) > 89.5) { // the sky turns around the point overhead, so heights do not change
    if (o.kind !== 'body') facts.push(['Highest', `Stays about ${Math.round(alt)}° ${alt < 0 ? 'below the horizon' : 'up'}`]);
    return { up, always, rises: rise && when(rise), facts };
  }
  const top = highest(o, date, place);
  if (top.alt > 0) facts.push(['Highest', `${when(top.time)}, ${Math.round(top.alt)}° up`]);
  return { up, always, rises: rise && when(rise), facts };
}

/** The long list under "More detail". */
export function moreAbout(o, { date, place, bodies, catalogue }) {
  const facts = [], b = o.kind === 'body' && bodies.find((x) => x.name === o.name);
  const dir = b ? toStarAxes(b.dir, date, place) : o.dir, [ra, dec] = raDec(dir);
  if (o.kind === 'star') {
    const words = typeFitsColour(o) ? spectralWords(o.spectrum) : 'Unclear: its listed type and colour disagree', size = starSize(o);
    if (words) facts.push(['Kind of star', words]);
    if (size) {
      facts.push(['Light output', `About ${rough(size.light)} × the Sun`]);
      if (size.width) facts.push(['Real size', `About ${rough(size.width)} × as wide as the Sun`]);
      facts.push(['Absolute magnitude', size.absolute.toFixed(1)]);
      facts.push(['Its light left', yearLeft(date, o.dist)]);
      facts.push(['Distance in parsecs', (o.dist / 3.26156).toFixed(o.dist < 326 ? 2 : 0)]);
    }
    if (o.bv !== null) facts.push(['Colour index, B−V', o.bv.toFixed(2).replace('-', '−')]);
  } else if (b) {
    const [km, spin, year] = WORLDS[o.name];
    const arcsec = 2 * Math.asin(km / 2 / (b.au * 149597870.7)) / RAD * 3600, minutes = b.au * 8.31675;
    facts.push(['Real size', `${commas(km)} km wide, ${o.name === 'Sun' ? '109' : rough(km / 12742)} × the Earth`]);
    facts.push(['Size in the sky', arcsec > 60 ? `${(arcsec / 60).toFixed(1)}′ (arcminutes)` : `${arcsec.toFixed(arcsec < 1 ? 2 : 1)}″ (arcseconds)`]);
    facts.push(['Its light takes', minutes < 1 ? `${(minutes * 60).toFixed(1)} seconds` : minutes < 90 ? `${Math.round(minutes)} minutes` : `${(minutes / 60).toFixed(1)} hours`]);
    if (o.name !== 'Moon') facts.push([o.name === 'Sun' ? 'Turns once in' : 'Its day', spin]); else facts.push(['Its day', spin]);
    if (year) facts.push([o.name === 'Moon' ? 'Its orbit' : 'Its year', year]);
    if (o.name !== 'Sun') {
      const sun = bodies[0].dir, apart = Math.acos(Math.max(-1, Math.min(1, sun[0] * b.dir[0] + sun[1] * b.dir[1] + sun[2] * b.dir[2]))) / RAD;
      facts.push(['Angle from the Sun', `${Math.round(apart)}°`]);
    }
  } else if (o.kind === 'constellation') {
    const own = catalogue.filter((s) => s.kind === 'star' && s.constellation === o.name); // brightest first
    if (own.length) {
      facts.push(['Brightest star', `${own[0].name}, magnitude ${own[0].mag.toFixed(1)}`]);
      facts.push(['Stars you could see', `${own.filter((s) => s.mag <= DARK_SKY).length} from a dark place`]);
      const near = own.filter((s) => s.mag <= 5 && s.dist).sort((p, q) => p.dist - q.dist);
      if (near.length > 1) facts.push(['Not a flat picture', `Its bright stars are ${lightYears(near[0].dist)} to ${lightYears(near.at(-1).dist)} away`]);
    }
  } else if (o.size) {
    facts.push(['Size in the sky', `${o.size}′ (arcminutes). The Moon is about 31′`]);
  }
  if (o.kind !== 'constellation') facts.push(['Constellation', Constellation(ra / 15, dec).name]);
  facts.push(['Right ascension', formatRa(ra)], ['Declination', formatDec(dec)]);
  if (o.hip) facts.push(['Hipparcos number', String(o.hip)]);
  return facts;
}
