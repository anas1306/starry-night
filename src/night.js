// The night strip: one day from noon to noon, coloured by how dark the sky
// is, with the Moon's height and the selected object's height drawn on it.
// Dragging along it changes the time.

import { altitudeOf, skyMatrix } from './astro.js';
import { clock, noonsAround } from './time.js';

const STEPS = 144;

const SHADES = [[-18, '#0a0d1f'], [-12, '#17224a'], [-6, '#3b4a7e'], [0, '#c98a72'], [6, '#8fb4d6'], [90, '#a9cbe8']];

function shade(alt) {
  const i = Math.max(1, SHADES.findIndex(([a]) => a >= alt));
  const [a, from] = SHADES[i - 1], [b, to] = SHADES[i];
  const t = Math.max(0, Math.min(1, (alt - a) / (b - a)));
  const mix = (k) => Math.round(parseInt(from.substr(k, 2), 16) * (1 - t) + parseInt(to.substr(k, 2), 16) * t);
  return `rgb(${mix(1)},${mix(3)},${mix(5)})`;
}

/** Samples the day once. main.js keeps the result until the day or place changes. */
export function sampleNight(date, place) {
  const [start, end] = noonsAround(date, place.zone), length = end - start;
  const times = Array.from({ length: STEPS + 1 }, (_, i) => new Date(+start + i * length / STEPS));
  const sun = times.map((t) => altitudeOf('Sun', t, place));
  const moon = times.map((t) => altitudeOf('Moon', t, place));
  const crossing = (level, down) => {
    for (let i = 1; i <= STEPS; i++) {
      const a = sun[i - 1] - level, b = sun[i] - level;
      if (down ? a > 0 && b <= 0 : a <= 0 && b > 0) return new Date(+times[i - 1] + length / STEPS * a / (a - b));
    }
    return null;
  };
  // -0.833: the Sun's top edge on the horizon, with the air bending its light.
  return {
    start, end, times, sun, moon, set: crossing(-0.833, true), rise: crossing(-0.833, false),
    dark: crossing(-18, true), dawn: crossing(-18, false),
  };
}

/** The next moment it is properly dark, or null if that is more than a day or so away. */
export function nextDark(date, place) {
  const tonight = sampleNight(date, place), tomorrow = sampleNight(tonight.end, place);
  for (const { times, sun } of [tonight, tomorrow]) {
    const i = times.findIndex((t, k) => t > date && sun[k] < -14);
    if (i >= 0) return times[i];
  }
  return null;
}

/** Height of the selected object through the same day. */
export function sampleObject(object, night, place) {
  if (object.kind === 'body') return night.times.map((t) => altitudeOf(object.name, t, place));
  return night.times.map((t) => {
    const m = skyMatrix(t, place), [x, y, z] = object.dir;
    return Math.asin(m[3] * x + m[4] * y + m[5] * z) * 180 / Math.PI;
  });
}

export function drawNight(canvas, { night, track, trackName, date, place, red }) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (!w) return;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const x = (t) => (t - night.start) / (night.end - night.start) * w;
  const base = h - 20, top = 6;

  const fill = ctx.createLinearGradient(0, 0, w, 0);
  night.sun.forEach((alt, i) => fill.addColorStop(i / STEPS, shade(alt)));
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, base, 6);
  ctx.fill();
  if (red) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#b01808'; ctx.fillRect(0, 0, w, base); ctx.globalCompositeOperation = 'source-over'; }

  const font = '15px "Alegreya Sans", "Gill Sans", sans-serif';
  const curve = (alts, colour, name, width) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    let peak = 0, pen = false;
    alts.forEach((alt, i) => {
      if (alt < 0) { pen = false; return; }
      if (alt > alts[peak]) peak = i;
      const px = i / STEPS * w, py = base - 1 - alt / 90 * (base - top);
      if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      pen = true;
    });
    ctx.stroke();
    if (alts[peak] <= 0) return null;
    ctx.font = font;
    const tw = ctx.measureText(name).width;
    return { name, colour, x: Math.max(4, Math.min(w - tw - 4, peak / STEPS * w - tw / 2)), y: Math.min(base - 6, base - alts[peak] / 90 * (base - top) + 17), w: tw };
  };
  const names = [curve(night.moon, red ? '#ff8a7a' : '#f3eede', 'Moon', 1.5)];
  if (track && trackName !== 'Moon') names.unshift(curve(track, red ? '#ff5a4d' : '#ffb59a', trackName, 2));
  const [a, b] = names;
  if (a && b && Math.abs(a.y - b.y) < 15 && a.x < b.x + b.w + 6 && b.x < a.x + a.w + 6) b.x = a.x + a.w + 10 < w - b.w ? a.x + a.w + 10 : a.x - b.w - 10;
  for (const n of names) {
    if (!n) continue;
    ctx.fillStyle = n.colour;
    ctx.shadowColor = '#0a0d1f'; ctx.shadowBlur = 4;
    ctx.fillText(n.name, n.x, n.y);
    ctx.shadowBlur = 0;
  }

  // Times under the strip. On a narrow screen, only sunset and sunrise fit.
  ctx.font = font;
  ctx.fillStyle = red ? '#ff5a4d' : '#a6acc6';
  const notes = [[night.set, 'Sunset'], [night.dark, 'Dark from'], [night.dawn, 'Dark until'], [night.rise, 'Sunrise']]
    .filter(([t]) => t).map(([t, word]) => {
      const text = `${word} ${clock(t, place.zone)}`, tw = ctx.measureText(text).width;
      return { text, w: tw, x: Math.max(0, Math.min(w - tw, x(t) - tw / 2)), sun: word.startsWith('Sun') };
    }).sort((p, q) => p.x - q.x);
  const total = notes.reduce((sum, n) => sum + n.w + 12, 0);
  const shown = total < w ? notes : notes.filter((n) => n.sun);
  // Nudge neighbours apart: rightward first, then back from the right edge.
  for (let i = 1; i < shown.length; i++) shown[i].x = Math.max(shown[i].x, shown[i - 1].x + shown[i - 1].w + 12);
  for (let i = shown.length - 1; i >= 0; i--) shown[i].x = Math.min(shown[i].x, (shown[i + 1]?.x - 12 || w) - shown[i].w);
  for (const n of shown) ctx.fillText(n.text, n.x, h - 3);

  const now = x(date);
  ctx.fillStyle = red ? '#ff5a4d' : '#fff';
  ctx.fillRect(now - 1.5, 0, 3, base);
  ctx.beginPath();
  ctx.arc(now, base, 6, 0, 7);
  ctx.fill();
}
