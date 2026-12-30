// Where things are and how bright the sky is. No drawing here, so all of it
// can be tested in Node (test/astro.test.js).
//
// Planet and Moon positions come from the astronomy-engine library. Star
// positions come from the catalogue and are turned by skyMatrix().

import {
  Body, DefineStar, Equator, EquatorFromVector, Horizon, Illumination, MakeTime,
  MoonPhase, Observer, RotateVector, Rotation_EQJ_HOR, SearchRiseSet, Vector,
} from '../vendor/astronomy.js';

const RAD = Math.PI / 180;
const KM_PER_AU = 149597870.7;
const BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
const RADIUS_KM = { Sun: 695700, Moon: 1737.4 };

const observer = (place) => new Observer(place.lat, place.lon, 0);

/**
 * The rotation from the star catalogue's fixed axes (J2000) to local axes
 * (east, up, south), as 9 numbers in row order. The whole star field turns by
 * this one matrix, which is why 41,000 stars cost almost nothing to move.
 */
export function skyMatrix(date, place) {
  const time = MakeTime(date);
  const rotation = Rotation_EQJ_HOR(time, observer(place));
  const m = new Array(9);
  for (let col = 0; col < 3; col++) {
    const axis = [0, 0, 0];
    axis[col] = 1;
    // The library answers in north, west, up. We want east, up, south.
    const h = RotateVector(rotation, new Vector(...axis, time));
    m[col] = -h.y;
    m[col + 3] = h.z;
    m[col + 6] = -h.x;
  }
  return m;
}

export const applyMatrix = (m, [x, y, z]) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
];

/** Local direction to altitude (above the horizon) and azimuth (from north), in degrees. */
export function toAltAz([x, y, z]) {
  return {
    alt: Math.atan2(y, Math.hypot(x, z)) / RAD,
    az: (Math.atan2(x, -z) / RAD + 360) % 360,
  };
}

function fromAltAz(alt, az) {
  const h = alt * RAD, a = az * RAD;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

/** Sun, Moon and planets as seen from this place: direction, brightness, distance, lit part. */
export function bodiesAt(date, place) {
  const time = MakeTime(date), obs = observer(place);
  return BODIES.map((name) => {
    // "Topocentric": measured from the ground, not the Earth's centre. For
    // the Moon that shifts it by up to a degree, twice its own width.
    const eq = Equator(Body[name], time, obs, true, true);
    const h = Horizon(time, obs, eq.ra, eq.dec);
    const light = Illumination(Body[name], time);
    return {
      kind: 'body', name, alt: h.altitude, az: h.azimuth, dir: fromAltAz(h.altitude, h.azimuth),
      mag: light.mag, phaseAngle: light.phase_angle, lit: light.phase_fraction, au: eq.dist,
      radius: RADIUS_KM[name] ? Math.asin(RADIUS_KM[name] / (eq.dist * KM_PER_AU)) / RAD : 0,
    };
  });
}

/** 0 = new, 90 = first quarter, 180 = full, 270 = last quarter. */
export const moonPhase = (date) => MoonPhase(MakeTime(date));

/** The Sun's altitude alone: the night strip needs it hundreds of times. */
export function altitudeOf(name, date, place) {
  const time = MakeTime(date), obs = observer(place);
  const eq = Equator(Body[name], time, obs, true, true);
  return Horizon(time, obs, eq.ra, eq.dec).altitude;
}

/**
 * Is it up? Air bends light near the horizon, so things show while still 0.57
 * degrees below it, and the Sun and Moon count from their top edge. Rise and
 * set times use the same rule, so the two never disagree.
 */
export const isUp = (object, alt) => alt > -(34 / 60 + (object.radius ?? 0));

/**
 * The next rise and set after `date`. `always` is 'up' or 'down' when the
 * object does neither in the coming day, which is normal near the poles.
 */
export function riseSet(object, date, place) {
  const time = MakeTime(date), obs = observer(place);
  let body = Body[object.name];
  if (object.kind !== 'body') {
    // A star, or the middle of a constellation: a fixed point in the sky.
    const [x, y, z] = object.dir;
    const eq = EquatorFromVector(new Vector(x, y, z, time));
    DefineStar(Body.Star1, eq.ra, eq.dec, 1000);
    body = Body.Star1;
  }
  const find = (way) => SearchRiseSet(body, obs, way, time, 1.1)?.date ?? null;
  const rise = find(+1), set = find(-1);
  let always = null;
  if (!rise && !set) {
    const eq = Equator(body, time, obs, true, true);
    const { altitude } = Horizon(time, obs, eq.ra, eq.dec);
    const radius = RADIUS_KM[object.name] ? Math.asin(RADIUS_KM[object.name] / (eq.dist * KM_PER_AU)) / RAD : 0;
    always = isUp({ radius }, altitude) ? 'up' : 'down';
  }
  return { rise, set, always };
}

// How dark the sky is ------------------------------------------------------
// Brightness is in microcandela per square metre. Light adds up, so each
// source is worked out on its own and summed.

const NATURAL = 174; // a moonless sky far from any town

// Twilight at the zenith: Sun altitude and sky brightness in mag/arcsec^2
// (larger is darker). Rounded from published twilight measurements.
const TWILIGHT = [[90, 3], [10, 4], [0, 8], [-3, 10.5], [-6, 13.5], [-9, 17], [-12, 20], [-15, 22], [-18, 25]];

const toLuminance = (mag) => 1.08e11 * 10 ** (-0.4 * mag);
const toMagnitude = (lum) => -2.5 * Math.log10(lum / 1.08e11);

function twilight(sunAlt) {
  if (sunAlt <= -18) return 0;
  const i = TWILIGHT.findIndex(([a]) => a <= sunAlt);
  const [a1, m1] = TWILIGHT[Math.max(0, i - 1)], [a2, m2] = TWILIGHT[i];
  const t = a1 === a2 ? 0 : (a1 - sunAlt) / (a1 - a2);
  return toLuminance(m1 + (m2 - m1) * t);
}

/** Moonlight overhead, after Krisciunas and Schaefer (1991). */
function moonlight({ alt, phaseAngle }) {
  if (alt <= 0) return 0;
  const zenithDistance = 90 - alt;
  const airmass = (1 - 0.96 * Math.sin(zenithDistance * RAD) ** 2) ** -0.5;
  const strength = 10 ** (-0.4 * (3.84 + 0.026 * phaseAngle + 4e-9 * phaseAngle ** 4));
  const apart = Math.max(30, zenithDistance);
  const scatter = 10 ** 5.36 * (1.06 + Math.cos(apart * RAD) ** 2) + 10 ** (6.15 - apart / 40);
  const nanolamberts = strength * scatter * 10 ** (-0.4 * 0.172 * airmass) * (1 - 10 ** (-0.4 * 0.172));
  return nanolamberts * 3.183;
}

/** The faintest star magnitude a good eye can see overhead. */
export function limitingMagnitude(sunAlt, moon) {
  const sky = toMagnitude(NATURAL + twilight(sunAlt) + moonlight(moon));
  return 7.93 - 5 * Math.log10(10 ** (4.316 - sky / 5) + 1);
}

// Star colour --------------------------------------------------------------

/** Surface temperature in kelvin from the B-V colour index (Ballesteros 2012). */
export function temperature(bv) {
  if (bv === null) return null;
  return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
}

/** Red, green, blue from 0 to 1 for a glowing body of that colour index. */
export function starColor(bv) {
  if (bv === null) return [1, 1, 1];
  const t = Math.max(2400, Math.min(30000, temperature(Math.max(-0.4, bv)))) / 100;
  // Tanner Helland's fit to the black-body colour curve.
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : 138.5 * Math.log(Math.max(1, t - 10)) - 305;
  return [r, g, b].map((v) => Math.max(0, Math.min(1, v / 255)));
}
