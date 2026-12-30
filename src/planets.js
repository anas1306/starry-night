// Planets through a telescope: discs with the right size, tilt and phase,
// Saturn's rings, and Jupiter's four big moons where they really are.
// planetLook() works it out; drawPlanets() paints it on the labels canvas.

import { Body, GeoVector, JupiterMoons, MakeTime, RotationAxis } from '../vendor/astronomy.js';
import { applyMatrix } from './astro.js';

const KM_PER_AU = 149597870.7;
const RADIUS = { Mercury: 2440, Venus: 6052, Mars: 3396, Jupiter: 71492, Saturn: 60268, Uranus: 25559, Neptune: 24764 };
const INK = { Mercury: [190, 180, 168], Venus: [250, 243, 222], Mars: [222, 138, 92], Jupiter: [236, 214, 182], Saturn: [234, 212, 164], Uranus: [178, 224, 228], Neptune: [132, 166, 238] };
/** Jupiter's dark belts: middle and half-width in parts of its radius, north up. */
const BELTS = [[0.26, 0.09, '#a4754f'], [-0.24, 0.11, '#9c6b48'], [0.56, 0.04, '#b99a78'], [-0.55, 0.05, '#b99a78']];

const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };

/** Which way each planet's north pole points, and how far each moon is from Jupiter's middle. In star axes, so it holds for any place. */
export function planetLook(date) {
  const time = MakeTime(date), poles = {};
  for (const name of Object.keys(RADIUS)) {
    const { north } = RotationAxis(Body[name], time);
    poles[name] = [north.x, north.y, north.z];
  }
  const j = GeoVector(Body.Jupiter, time, true), away = Math.hypot(j.x, j.y, j.z);
  // We see the moons as they were when their light left, half an hour or more ago.
  const then = JupiterMoons(time.AddDays(-away * 499.005 / 86400));
  const middle = unit([j.x, j.y, j.z]);
  const moons = ['Io', 'Europa', 'Ganymede', 'Callisto'].map((name) => {
    const s = then[name.toLowerCase()], v = unit([j.x + s.x, j.y + s.y, j.z + s.z]);
    const offset = v.map((x, i) => x - middle[i]);
    const apart = Math.hypot(...offset) * away * KM_PER_AU / RADIUS.Jupiter;
    return { name, offset, apart, behind: s.x * j.x + s.y * j.y + s.z * j.z > 0 };
  });
  // How far Saturn's north pole leans toward us. Below zero, we see the rings from the south.
  const s = GeoVector(Body.Saturn, time, true), toSaturn = unit([s.x, s.y, s.z]), pole = poles.Saturn;
  const ringTilt = -Math.asin(pole[0] * toSaturn[0] + pole[1] * toSaturn[1] + pole[2] * toSaturn[2]) * 180 / Math.PI;
  return { poles, moons, ringTilt };
}

/** The same, in local axes, for how the sky is turned right now. The moons hang on Jupiter, so they cannot drift off it. */
export function lookFrom(look, sky, jupiter) {
  const poles = Object.fromEntries(Object.entries(look.poles).map(([name, v]) => [name, applyMatrix(sky, v)]));
  const moons = look.moons.map((moon) => ({ ...moon, dir: unit(applyMatrix(sky, moon.offset).map((x, i) => x + jupiter[i])) }));
  return { ...look, poles, moons };
}

/** The planet's width on screen in pixels is twice this. */
export const planetRadius = (b, pixel) => (RADIUS[b.name] ? RADIUS[b.name] / (b.au * KM_PER_AU) * pixel : 0);
/** Below this many pixels a planet is drawn as a point of light. */
export const SMALLEST = 1.6;

/** `at` turns a local direction into a screen position. Returns the moons' places, for their names. */
export function drawPlanets(ctx, { bodies, look, pixel, at, red }) {
  const sun = bodies[0].dir, moonsAt = [];
  for (const b of bodies) {
    const r = planetRadius(b, pixel);
    if (r < SMALLEST) continue;
    const p = at(b.dir);
    if (p.behind || p.x < -9 * r || p.y < -9 * r || p.x > ctx.canvas.width + 9 * r || p.y > ctx.canvas.height + 9 * r) continue;
    /** The screen angle of a direction, seen from the planet. */
    const angle = (dir) => { const q = at(unit(b.dir.map((v, i) => v + dir[i] * 1e-3))); return Math.atan2(q.y - p.y, q.x - p.x); };
    const [cr, cg, cb] = red ? [255, 90, 77] : INK[b.name], ink = (k, alpha = 1) => `rgba(${cr * k | 0},${cg * k | 0},${cb * k | 0},${alpha})`;
    const north = angle(look.poles[b.name]) + Math.PI / 2; // turn the page so north is up

    if (b.name === 'Jupiter') for (const m of look.moons) {
      const q = at(m.dir);
      if (m.behind && Math.hypot(q.x - p.x, q.y - p.y) < r) continue; // hidden by the planet
      ctx.fillStyle = red ? '#ff5a4d' : '#fff4e2';
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1.3, r * 0.03), 0, 7); ctx.fill();
      moonsAt.push({ name: m.name, dir: m.dir });
    }
    const rings = (front) => {
      if (b.name !== 'Saturn') return;
      const flat = Math.abs(Math.sin(look.ringTilt * Math.PI / 180)), low = look.ringTilt > 0; // tipped toward us: the near side hangs below
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(north); ctx.scale(1, Math.max(flat, 0.02));
      for (const [inner, outer, shade] of [[1.24, 1.52, 0.45], [1.53, 1.95, 0.95], [2.03, 2.27, 0.7]]) {
        ctx.strokeStyle = ink(shade); ctx.lineWidth = (outer - inner) * r;
        ctx.beginPath(); ctx.arc(0, 0, (inner + outer) / 2 * r, front === low ? 0 : Math.PI, front === low ? Math.PI : 2 * Math.PI); ctx.stroke();
      }
      ctx.restore();
    };
    rings(false);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(north);
    const squash = { Jupiter: 0.935, Saturn: 0.902 }[b.name] ?? 1; // fast spinners bulge at the middle
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * squash, 0, 0, 7); ctx.clip();
    const ball = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    ball.addColorStop(0, ink(1)); ball.addColorStop(0.7, ink(0.94)); ball.addColorStop(1, ink(0.62));
    ctx.fillStyle = ball; ctx.fillRect(-r, -r, 2 * r, 2 * r);
    if (b.name === 'Jupiter') for (const [mid, half, colour] of BELTS) {
      ctx.globalAlpha = 0.55; ctx.fillStyle = red ? ink(0.5) : colour;
      ctx.fillRect(-r, (-mid - half) * r, 2 * r, 2 * half * r);
      ctx.globalAlpha = 1;
    }
    ctx.rotate(-north); ctx.rotate(angle(sun)); // now the Sun is to the right
    if (b.lit < 0.995) {
      // The night side: a half circle on the left, and an ellipse where day meets night.
      const edge = (2 * b.lit - 1) * r;
      ctx.fillStyle = 'rgba(6,7,16,.93)';
      ctx.beginPath(); ctx.arc(0, 0, r + 1, Math.PI / 2, -Math.PI / 2);
      ctx.ellipse(0, 0, Math.abs(edge), r + 1, 0, -Math.PI / 2, Math.PI / 2, edge > 0);
      ctx.fill();
    }
    ctx.restore();
    rings(true);
  }
  return moonsAt;
}
