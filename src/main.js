// The app: holds the state, listens to the person, and asks for one frame at
// a time. Read this file from the bottom: start() sets up, frame() repeats.

import { applyMatrix, bodiesAt, limitingMagnitude, skyMatrix, toAltAz } from './astro.js';
import { buildCatalogue, readStars, search } from './catalogue.js';
import { describe, moreAbout, whereAndWhen } from './details.js';
import { meteorsPerHour, SHOWERS } from './events.js';
import { follow, lagBehind } from './follow.js';
import { bestForBody, bestForShower, compass, eventsFor, inFists, tonight } from './guide.js';
import { createLabels } from './labels.js';
import { lookUp } from './lookup.js';
import { addEntry, asText, heading, isDamaged, readLog, removeEntry } from './logbook.js';
import { createMeteors } from './meteors.js';
import { drawNight, nextDark, sampleNight, sampleObject } from './night.js';
import { buildSwitches, foldGuide, showCard, showGuide, showSwitches } from './panel.js';
import { lookFrom, planetLook, planetRadius } from './planets.js';
import { PLACES, parseAngle, zoneFor } from './places.js';
import { clampView, pixelScale, project, unproject, viewMatrix } from './projection.js';
import { createSky } from './sky.js';
import { clock, day, fromLocalInput, noonsAround, toLocalInput, zoneName } from './time.js';
import { DEFAULTS, TUNING, viewSettings } from './views.js';
import { atHand, blocked, EYE, hill, pathTo, pointedAt, reachable, TOOLS, toward, walk } from './walk.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EARLIEST = Date.UTC(1900, 0, 1), LATEST = Date.UTC(2101, 0, 1);

const state = {
  place: PLACES[0],
  time: Date.now(),
  live: true,        // the sky's clock is the real clock
  playing: false,    // the sky's clock is running fast
  view: { az: 180, alt: 35, fov: 75 },
  goal: null,        // a view we are turning toward
  tracking: false,   // keep the selected thing in the middle
  lag: { az: 0, alt: 0 }, // while tracking: how far off the middle it still is
  spin: { az: 0, alt: 0 }, // drift left over from a drag
  selected: null,
  at: { x: 0, z: 4 }, // where you stand in the field, in metres east and south
  path: [],          // points you are walking to, after choosing a tool or a spot
  then: null,        // the tool to use on arrival
  height: EYE,       // of your eyes: lower in the chair
  seated: false,
  tool: null,        // the telescope or binoculars you are looking through
  before: 75,        // how wide the view was before that
  lamp: true,
  aim: [0, 0.5, -0.866], // where the telescopes point
  note: null,        // why the selected thing is worth a look tonight
  show: { ...DEFAULTS }, // the switches in the View panel
  tune: { ...TUNING },   // the advanced sliders
};

let sky, labels, stars, catalogue, namedStars, constellations, deepSky;
const meteors = createMeteors();
let guideKey = '';
let width = 1, height = 1, dpr = 1;
let bodies = [], bodiesTime = NaN, matrix, skyNow, limit = 0, shown = 0;
let night, nightKey = '', track = null, stripKey = '';

// Small memory between visits ------------------------------------------------

function save() {
  try { localStorage.setItem('starry-night', JSON.stringify({ place: state.place, show: state.show, tune: state.tune })); } catch { /* private window: fine */ }
}

function restore() {
  try {
    const old = JSON.parse(localStorage.getItem('starry-night'));
    if (old && validPlace(old.place)) state.place = old.place;
    if (old?.show) for (const k of Object.keys(state.show)) if (typeof old.show[k] === 'boolean') state.show[k] = old.show[k];
    if (old?.tune) for (const k of Object.keys(TUNING)) if (Number.isFinite(old.tune[k])) state.tune[k] = old.tune[k];
  } catch { /* nothing saved */ }
}

function validPlace(p) {
  if (!p || !(Math.abs(p.lat) <= 90) || !(Math.abs(p.lon) <= 180)) return false;
  try { zoneName(new Date(), p.zone); return typeof p.name === 'string'; } catch { return false; }
}

// Time and place -------------------------------------------------------------

function setTime(ms, { live = false } = {}) {
  state.time = Math.max(EARLIEST, Math.min(LATEST, ms));
  state.live = live;
  if (live) setPlaying(false);
  say('');
  refreshCard();
}

function setPlaying(on) {
  state.playing = on;
  if (on) state.live = false;
  $('play').setAttribute('aria-label', on ? 'Pause time' : 'Play time');
  $('play-icon').setAttribute('d', on ? 'M4 3h4.5v14H4zM11.5 3H16v14h-4.5z' : 'M6 3.5v13l11-6.5z');
}

function setPlace(place) {
  state.place = place;
  bodiesTime = NaN;
  say('');
  save();
  showPlace();
  refreshCard();
}

function showPlace() {
  const { name, lat, lon } = state.place;
  $('place-button').textContent = name;
  $('lat').value = +lat.toFixed(4);
  $('lon').value = +lon.toFixed(4);
  const i = PLACES.findIndex((p) => p.name === name && p.lat === lat && p.lon === lon);
  $('preset').value = i < 0 ? '' : String(i);
}

function customPlace(lat, lon, name) {
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const side = (v, plus, minus) => `${Math.abs(v).toFixed(2)}° ${v < 0 ? minus : plus}`;
  setPlace({ name: name ?? `${side(lat, 'N', 'S')}, ${side(lon, 'E', 'W')}`, lat, lon, zone: name ? own : zoneFor(lon, new Date(state.time), own) });
}

/** By day the first view would be an empty blue sky, so open on tonight and say so. */
function openAtNight() {
  const now = new Date(), dark = nextDark(now, state.place);
  if (!dark || bodiesAt(now, state.place)[0].alt < -10) return;
  setTime(+dark);
  say(`It is not dark in ${state.place.name} yet, so this is tonight at ${clock(dark, state.place.zone)}. Press Now for the sky this minute.`);
}

/** Faces whichever famous constellation is best placed. */
function faceSomethingGood() {
  update();
  const best = ['Ori', 'UMa', 'Cyg', 'Sco', 'Cru', 'Leo']
    .map((id) => toAltAz(applyMatrix(skyNow, constellations.find((c) => c.id === id).dir)))
    .sort((a, b) => Math.abs(a.alt - 42) - Math.abs(b.alt - 42))[0];
  if (state.show.field && state.show.ground) {
    // Look a little lower and stand back, so the telescope is in front of you.
    if (best.alt > 5) state.view = clampView({ az: best.az, alt: 20, fov: 84 });
    const a = (state.view.az - 14) * Math.PI / 180;
    state.at = { x: -Math.sin(a) * 3.4, z: Math.cos(a) * 3.4 };
  } else if (best.alt > 5) state.view = clampView({ az: best.az, alt: Math.min(45, Math.max(24, best.alt - 6)), fov: 78 });
}

// Selecting and describing ---------------------------------------------------

/** Names one night at one place. */
const nightId = () => `${+noonsAround(new Date(state.time), state.place.zone)[0]} ${state.place.lat} ${state.place.lon} ${state.place.zone}`;

/** Where an object is right now, as a local direction. */
function whereIs(o) {
  return o.kind === 'body' ? bodies.find((b) => b.name === o.name).dir : applyMatrix(skyNow, o.dir);
}

function select(object, { turn = false, note = '', fov } = {}) {
  state.selected = object;
  // Advice such as "tonight is the peak" is only true for the night it was written for.
  state.note = { text: note, night: nightId() };
  track = null;
  stripKey = '';
  dirty = true;
  if (state.tool) fov = eyepieceFor(state.tool, object); // stay at the telescope
  $('card').hidden = !object;
  if (!object) { setTracking(false); return; }
  refreshCard();
  setTracking(true, fov ?? (turn ? Math.min(state.view.fov, object.kind === 'constellation' ? 60 : 45) : undefined));
  $('announce').textContent = `${object.name}. ${$('card-where').textContent}`;
}

/**
 * Holds the selected thing in the middle, or lets go. Without this the view
 * stays fixed to the ground, so the turning sky carries the thing away.
 */
function setTracking(on, fov = state.view.fov) {
  if (!on && state.tracking) state.goal = null; // it was only a zoom, from where we used to look
  state.tracking = on && Boolean(state.selected);
  if (state.tracking) state.seated = state.seated && whereIs(state.selected)[1] > 0;
  $('track').setAttribute('aria-pressed', String(state.tracking));
  $('track').textContent = state.tracking ? 'Tracking' : 'Track it';
  if (!state.tracking) return;
  state.spin = { az: 0, alt: 0 };
  state.goal = { ...state.view, fov };
  state.lag = calm.matches ? { az: 0, alt: 0 } : lagBehind(state.view, aim(state.selected));
  if (calm.matches) { state.view.fov = fov; state.goal = null; }
}

function refreshCard() {
  const o = state.selected;
  if (!o || !sky) return;
  update();
  const date = new Date(state.time), { place } = state, body = bodies.find((b) => o.kind === 'body' && b.name === o.name);
  const { alt, az } = toAltAz(whereIs(o));
  const { kind, facts, about } = describe(o, { date, place, bodies, limit, note: state.note?.night === nightId() ? state.note.text : '' });
  const { up, always, rises, facts: times } = whereAndWhen(o, { date, place, alt, radius: body?.radius });
  showCard({
    name: o.name, kind, about, facts: [...facts, ...times],
    more: moreAbout(o, { date, place, bodies, catalogue }),
    now: `Height ${alt.toFixed(1)}°, direction ${az.toFixed(1)}° from north`,
    where: up ? `Look ${compass(az)}, ${inFists(alt)}`
      : always === 'down' ? `Below the horizon in the ${compass(az)}`
        : `Below the horizon. Rises ${rises ?? 'later than tomorrow'}`,
    source: o.kind === 'shower' ? (alt > 0 && !calm.matches && state.show.meteors ? 'Meteors are sped up here so you can see the pattern.' : '') : o.source ? `Details from ${o.source}.` : '',
    link: o.kind === 'shower' || (o.kind === 'star' && !o.proper) ? null : `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(`${o.name}${{ star: ' star', constellation: ' constellation', body: o.name === 'Mercury' ? ' planet' : '' }[o.kind] ?? ''}`)}`,
  });
}

/** The object under a tap: nearest wins, but a bright star beats a faint neighbour. */
function pick(px, py, touch) {
  const slack = touch ? 30 : 18;
  let best = null, bestScore = Infinity;
  const consider = (object, dir, mag, size = 0) => {
    if (dir[1] < 0 && landSolid()) return;
    const p = project(dir, matrix, state.view.fov, width, height);
    // Inside the Sun's or Moon's disc counts as a direct hit.
    const d = Math.max(0, Math.hypot(p.x - px, p.y - py) - size);
    const score = d + mag * 2.5;
    if (!p.behind && d < slack && score < bestScore && !hidden(dir)) { best = object; bestScore = score; }
  };
  if (state.show.planets) for (const b of bodies) if (b.name === 'Sun' || b.name === 'Moon' || b.mag < zoomedLimit()) consider(catalogue.find((o) => o.name === b.name), b.dir, b.mag - 3, discSize(b));
  if (state.show.deep) for (const o of deepSky) if (o.mag < zoomedLimit()) consider(o, applyMatrix(skyNow, o.dir), o.mag);
  for (const o of catalogue) {
    if (o.kind !== 'star') continue;
    if (o.mag > zoomedLimit()) break; // brightest first
    consider(o, applyMatrix(skyNow, o.dir), o.mag);
  }
  return best;
}

// One frame ------------------------------------------------------------------

/** The field of view this would be on a laptop-sized window. Small screens show fewer stars and names. */
const spread = () => state.view.fov * Math.min(2, Math.max(0.6, 700 / Math.min(width, height)));

/** Zooming in works like binoculars: it shows fainter stars. */
const zoomedLimit = () => Math.min(8.2, shown + state.tune.faint + Math.max(-0.5, 1.5 * Math.log2(75 / spread())));

/** Close up, planets show discs and Jupiter its moons. Worked out once a second of sky time. */
let look = null, lookTime = NaN; // in star axes
function closeLook(date) {
  if (state.view.fov > 4) return null;
  if (!(Math.abs(state.time - lookTime) < 1000)) { look = planetLook(date); lookTime = state.time; }
  return lookFrom(look, skyNow, bodies.find((b) => b.name === 'Jupiter').dir);
}

/** Brings positions up to date with the state's time and place. */
function update() {
  const date = new Date(state.time);
  // Planets are the slow part, and they do not move visibly within a second.
  if (!(Math.abs(state.time - bodiesTime) < 1000)) {
    // Kept in star axes too, so the turning sky can carry them along between two of these.
    const m = skyMatrix(date, state.place), back = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
    bodies = bodiesAt(date, state.place).map((b) => ({ ...b, star: applyMatrix(back, b.dir) }));
    bodiesTime = state.time;
    limit = limitingMagnitude(bodies[0].alt, bodies[1]);
  }
  shown = state.show.daylight ? limit : 6.5; // 6.5: a perfectly dark sky
  skyNow = skyMatrix(date, state.place);
  for (const b of bodies) { b.dir = applyMatrix(skyNow, b.star); Object.assign(b, toAltAz(b.dir)); }
}

/** Where to point the view to follow something. On a phone the card covers the lower half, so aim below it. */
function aim(object) {
  const { az, alt } = toAltAz(whereIs(object));
  return { az, alt: Math.max(-89, width < 640 && !isBare() ? alt - state.view.fov * height / width * 0.22 : alt) };
}

function moveView(dt) {
  const v = state.view;
  if (state.tracking) {
    if (state.goal) {
      const fov = v.fov * (state.goal.fov / v.fov) ** (1 - Math.exp(-dt * 5));
      v.fov = fov;
      if (Math.abs(state.goal.fov / fov - 1) < 0.002) state.goal = null;
    }
    const next = follow(v, aim(state.selected), state.lag, dt);
    state.lag = next.lag;
    state.view = clampView(next.view);
  } else if (state.goal) {
    const g = state.goal, k = 1 - Math.exp(-dt * 5);
    const turn = ((g.az - v.az + 540) % 360) - 180; // the short way round
    state.view = clampView({ az: v.az + turn * k, alt: v.alt + (g.alt - v.alt) * k, fov: v.fov * (g.fov / v.fov) ** k });
    if (Math.abs(turn) + Math.abs(g.alt - v.alt) < 0.02 && Math.abs(g.fov / v.fov - 1) < 0.002) state.goal = null;
  } else if (!pointers.size && Math.hypot(state.spin.az, state.spin.alt) > 0.05) {
    state.view = clampView({ ...v, az: v.az + state.spin.az * dt, alt: v.alt + state.spin.alt * dt });
    const fade = Math.exp(-dt * 4.5);
    state.spin.az *= fade;
    state.spin.alt *= fade;
  }
}

// The field ------------------------------------------------------------------

const keys = new Set();
const inField = () => state.show.field && state.show.ground && !state.tool;
const eye = () => ({ x: state.at.x, y: hill(state.at.x, state.at.z) + state.height, z: state.at.z });
const slit = () => toAltAz(state.aim).az;
/** Whether the observatory is between you and a direction. */
const hidden = (dir) => inField() && blocked(eye(), dir, slit());

function moveBody(dt) {
  if (inField()) {
    const on = (...names) => (names.some((k) => keys.has(k)) ? 1 : 0);
    const steps = { forward: on('w') - on('s'), right: on('d') - on('a'), run: keys.has('shift') };
    if (steps.forward || steps.right) {
      state.path = [];
      state.then = null;
      state.seated = false;
      state.at = walk(state.at, steps, state.view.az, dt);
    } else if (state.path.length) {
      const before = state.at;
      ({ at: state.at, path: state.path } = walk.toward(state.at, state.path, dt));
      if (state.path.length && Math.hypot(state.at.x - before.x, state.at.z - before.z) < dt * 0.2) state.path = []; // stuck
      if (!state.path.length && state.then) {
        const tool = state.then;
        state.then = null;
        if (reachable(state.at, tool)) use(tool);
      }
    }
  }
  state.height += ((state.seated ? 0.95 : EYE) - state.height) * (1 - Math.exp(-dt * 6));

  // The telescopes swing toward what you selected, or follow your eye at the eyepiece.
  const up = state.selected && whereIs(state.selected)[1] > 0;
  const want = up ? whereIs(state.selected) : state.tool ? unproject(width / 2, height / 2, viewMatrix(state.view), state.view.fov, width, height) : null;
  if (want && want[1] > -0.05) {
    const k = calm.matches || state.tool ? 1 : 1 - Math.exp(-dt * 1.6), sum = state.aim.map((v, i) => v + (want[i] - v) * k), n = Math.hypot(...sum);
    if (n > 0.01) state.aim = sum.map((v) => v / n);
  }
  const near = inField() && !state.path.length ? (state.seated ? 'Stand up' : atHand(state.at, state.view.az)?.use ?? (nearScope() ? 'Walk to the telescope' : '')) : null;
  const text = state.tool ? 'Step back' : near ?? '';
  if ($('use').textContent !== text) $('use').textContent = text;
}

/** What E or the button does: the thing in front of you, or stop doing what you are doing. */
/** Close enough to the telescope to be offered a walk to it, so a newcomer always has a first thing to try. */
const nearScope = () => Math.hypot(state.at.x - TOOLS[0].x, state.at.z - TOOLS[0].z) < 5;

function useNearest() {
  if (state.tool) return lookThrough(null);
  if (state.seated) { state.seated = false; return undefined; }
  const tool = inField() && atHand(state.at, state.view.az);
  if (tool) use(tool);
  else if (inField() && nearScope()) { state.path = pathTo(state.at, TOOLS[0]); state.then = null; }
  return undefined;
}

function use(tool) {
  if (tool.fov) lookThrough(tool);
  else if (tool.id === 'lantern') { state.lamp = !state.lamp; dirty = true; }
  else if (tool.id === 'log') openLog();
  else if (tool.id === 'chair') {
    state.seated = true;
    state.at = { x: tool.x, z: tool.z };
    setTracking(false);
    state.goal = { az: 0, alt: 62, fov: 95 };
  }
}

/** Planets are tiny, so a telescope gets a stronger eyepiece for them. */
const eyepieceFor = (tool, o) => (tool.id !== 'binoculars' && o?.kind === 'body' && o.name !== 'Moon' && o.name !== 'Sun' ? tool.fov / 5 : tool.fov);

/** Puts your eye to a telescope or binoculars, or takes it away again. */
function lookThrough(tool) {
  if (tool && !state.tool) state.before = state.view.fov;
  const leaving = state.tool;
  state.tool = tool;
  dirty = true;
  keys.clear();
  $('eyepiece').hidden = !tool;
  document.body.classList.toggle('close', Boolean(tool));
  if (tool) {
    const up = state.selected && whereIs(state.selected)[1] > 0;
    // Binoculars go where you look. A telescope already points somewhere.
    const from = tool.id === 'binoculars' ? state.view : toAltAz(state.aim);
    if (up) setTracking(true, eyepieceFor(tool, state.selected));
    else { setTracking(false); state.goal = { ...state.view, az: from.az, alt: from.alt, fov: tool.fov }; }
    // An eye sees about 50 degrees well. Squeezing that into the eyepiece's view gives how much closer things look.
    const closer = Number((50 / (up ? eyepieceFor(tool, state.selected) : tool.fov)).toPrecision(2));
    say(`${tool.name}: about ${closer} times closer. Zoom in for more. ${up ? '' : state.selected ? `${state.selected.name} is below the horizon. ` : 'Pick something, or drag to sweep the sky. '}Press E or Step back to leave.`);
  } else if (leaving) {
    if (state.tracking) setTracking(true, state.before); else state.goal = { ...state.view, alt: Math.min(state.view.alt, 60), fov: state.before };
    say('');
  }
}

/** From the card: walk to the telescope and look at what is selected. */
function seeCloser() {
  const nearest = TOOLS.filter((t) => t.id === 'scope' || t.id === 'big').sort((a, b) => Math.hypot(a.x - state.at.x, a.z - state.at.z) - Math.hypot(b.x - state.at.x, b.z - state.at.z))[0];
  if (state.tool) return;
  if (!inField() || reachable(state.at, nearest)) { lookThrough(nearest); return; }
  state.seated = false;
  state.path = pathTo(state.at, nearest);
  state.then = nearest;
  if (!state.tracking) setTracking(true);
}

function openLog() {
  $('log').showModal();
  showLog();
  $('log-target').value = state.selected?.name ?? '';
  ($('log-target').value ? $('log-note') : $('log-target')).focus();
}

function showLog(list = readLog(localStorage)) {
  $('log-save').hidden = !list.length;
  $('log-list').replaceChildren(...list.map((e) => {
    const li = document.createElement('li'), name = document.createElement('strong'), when = document.createElement('small'), note = document.createElement('p'), tear = document.createElement('button');
    name.textContent = e.target;
    when.textContent = [heading(e), e.tool, e.where].filter(Boolean).join('. ');
    note.textContent = e.note;
    tear.textContent = 'Remove';
    tear.onclick = () => { if (tear.textContent === 'Remove') tear.textContent = 'Really remove?'; else showLog(removeEntry(localStorage, e.id)); };
    li.append(name, when, note, tear);
    return li;
  }));
}

function listenToField() {
  $('use').onclick = () => { useNearest(); if (!$('log').open) $('sky').focus({ preventScroll: true }); };
  $('note').onclick = openLog;
  $('closer').onclick = seeCloser;
  $('log-close').onclick = () => $('log').close();
  $('log').onclose = () => $('sky').focus({ preventScroll: true });
  $('log-form').onsubmit = (e) => {
    e.preventDefault();
    const target = $('log-target').value.trim(), same = state.selected?.name === target;
    if (!target) return;
    const damaged = isDamaged(localStorage);
    let list;
    try {
      list = addEntry(localStorage, {
        target, note: $('log-note').value.trim(), time: state.time, place: state.place.name, zone: state.place.zone,
        tool: state.tool?.name ?? 'Your eyes', where: same ? $('card-where').textContent : '',
      });
    } catch { $('log-status').textContent = 'This browser would not store it. Copy your note somewhere safe.'; return; }
    showLog(list);
    $('log-note').value = '';
    $('log-status').textContent = damaged ? 'Written down. Some older pages could not be read, so they were set aside in this browser, not deleted.' : 'Written down.';
  };
  $('log-save').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([asText(readLog(localStorage))], { type: 'text/plain' }));
    link.download = 'starry-night-logbook.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('log').open || e.target.closest?.('input:not([type=checkbox], [type=range]), select, textarea')) return;
    const k = e.key.toLowerCase();
    if ('wasd'.includes(k) || k === 'shift') keys.add(k);
    if (k === 'e' && !e.repeat) { e.preventDefault(); useNearest(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear()); // a key let go in another window is never reported
}

/** A tap that is not on the sky: walk to a tool and use it, or walk to a spot on the ground. True if it was one. */
function tapField(px, py) {
  if (!inField()) return false;
  const dir = unproject(px, py, matrix, state.view.fov, width, height), from = eye(), tool = pointedAt(from, dir);
  if (tool) {
    state.seated = false;
    if (reachable(state.at, tool)) use(tool);
    else { state.path = pathTo(state.at, tool); state.then = tool; }
    return true;
  }
  if (dir[1] > -0.03 || !landSolid()) return false;
  const far = Math.min(30, state.height / -dir[1] * Math.hypot(dir[0], dir[2])), flat = Math.hypot(dir[0], dir[2]) || 1;
  state.seated = false;
  state.then = null;
  const spot = { x: state.at.x + dir[0] / flat * far, z: state.at.z + dir[2] / flat * far, size: 0 };
  state.path = pathTo(state.at, spot).map((p) => ({ ...p, stop: p.stop && 0.25 }));
  return true;
}

let hover = null; // where the mouse is, to name the tool under it
function toolLabel() {
  if (!inField() || !hover || pointers.size) return null;
  const from = eye(), tool = pointedAt(from, unproject(hover.x, hover.y, matrix, state.view.fov, width, height));
  $('sky').classList.toggle('usable', Boolean(tool));
  if (!tool) return null;
  const { dir, far } = toward(from, tool);
  return { name: tool.name, dir, lift: 10 + Math.atan(tool.size / far) * pixelScale(state.view.fov, width, height) * 0.8 };
}

const showTime = () => { $('when').value = toLocalInput(new Date(state.time), state.place.zone); };

function drawStrip(date) {
  const key = nightId();
  if (key !== nightKey) { night = sampleNight(date, state.place); nightKey = key; track = null; }
  if (state.selected && !track) track = sampleObject(state.selected, night, state.place);
  // Redraw only when something on the strip changed.
  const strip = $('night');
  const drawn = [key, Math.round(state.time / 30000), state.selected?.name, state.show.red, strip.clientWidth, document.fonts.status].join();
  if (drawn === stripKey) return;
  stripKey = drawn;
  drawNight(strip, { night, track: state.selected && track, trackName: state.selected?.name, date, place: state.place, red: state.show.red });
  strip.setAttribute('aria-valuemax', Math.round((night.end - night.start) / 60000));
  strip.setAttribute('aria-valuenow', Math.round((date - night.start) / 60000));
  strip.setAttribute('aria-valuetext', `${clock(date, state.place.zone)}, ${day(date, state.place.zone)}`);
  if (document.activeElement !== $('when')) showTime();
  $('zone').textContent = zoneName(date, state.place.zone);
}

/** Below the horizon the ground turns to glass while you follow something there. 1 is solid. */
let land = 1;
const landSolid = () => state.show.ground && land > 0.6;
function moveLand(dt) {
  const under = state.tracking && whereIs(state.selected)[1] < 0;
  land += ((under ? 0.3 : 1) - land) * (1 - Math.exp(-dt * 4));
}

let last = 0, slow = 0, lastCard = 0, nights = 0, skipped = false, owed = 0, flying = 0;
let drawn = '', dirty = true; // what the last frame showed, and whether something else has changed since

function frame(ms) {
  requestAnimationFrame(frame);
  const elapsed = (ms - last) / 1000, dt = Math.min(0.1, elapsed);
  last = ms;

  // If frames keep coming late, draw fewer pixels. Smooth beats sharp.
  slow = elapsed > 0.024 && elapsed < 0.3 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 45 && dpr > 0.75) { dpr = Math.max(0.75, dpr * 0.75); slow = 0; resize(); }

  if (state.live) state.time = Date.now();
  else if (state.playing) {
    const speed = Number($('speed').value);
    // The fastest speed steps a whole turn of the sky at a time. Smoothly, it would only be a blur.
    nights = speed > 80000 ? nights + dt : 0;
    const add = speed > 80000 ? Math.floor(nights) * speed : dt * speed;
    nights %= 1;
    state.time = Math.min(LATEST, state.time + add * 1000);
    if (state.time === LATEST) setPlaying(false);
  }
  if (state.selected && ms - lastCard > 1000 && (state.playing || state.live)) { lastCard = ms; refreshCard(); }

  update();
  moveView(dt);
  moveBody(dt);
  moveLand(dt);
  // With nothing moving but the twinkling, half as many frames look the same and halve the work.
  const picture = [state.view.az, state.view.alt, state.view.fov, land.toFixed(3), state.live || state.time, state.at.x, state.at.z, state.height.toFixed(3), state.aim.map((v) => v.toFixed(4)), hover?.x, hover?.y].join();
  const still = picture === drawn && !dirty && !flying && elapsed < 0.02;
  owed += dt;
  if (still && (skipped = !skipped)) return;
  drawn = picture;
  dirty = false;
  matrix = viewMatrix(state.view);
  const date = new Date(state.time), { view, show, selected } = state;
  const deep = zoomedLimit();
  const active = SHOWERS.map((s) => ({ shower: s, rate: meteorsPerHour(s, date, toAltAz(applyMatrix(skyNow, s.dir)).alt, limit) })).filter((a) => a.rate >= 3 || (a.shower === selected && a.rate > 0));
  sky.draw({
    skyMatrix: skyNow, view, matrix, bodies, limit: deep, naked: shown, show, seconds: calm.matches ? 0 : ms / 1000, twinkle: show.twinkle && !calm.matches,
    land: show.ground ? land : 0, tune: state.tune, date,
    field: inField() ? { eye: Object.values(eye()), aim: state.aim, lamp: state.lamp } : null,
  });
  const falling = stepMeteors(owed, active);
  flying = falling.length;
  owed = 0;
  labels.draw({
    view, matrix, sky: skyNow, bodies, stars: namedStars, constellations, limit: deep, naked: shown, spread: spread(), show, landSolid: landSolid(), look: closeLook(date), hidden, tool: toolLabel(),
    selected: selected && { name: selected.name, now: whereIs(selected), reach: ringSize(selected), faint: selected.kind === 'online' || selected.name === 'Pluto' },
    radiants: show.meteors && !isBare() ? active.map((a) => a.shower) : [], smudges: !show.deep ? [] : deepSky.filter((o) => o.mag < deep - 0.5),
    meteors: falling,
  });
  drawStrip(date);
  drawGuide();
}

/** Radius on screen, in pixels. Zero for planets, which are points here. */
const discSize = (b) => b.radius * Math.PI / 180 * pixelScale(state.view.fov, width, height);

/** Real showers are slow: one every minute or two. A selected shower is sped up, and its card says so. */
function stepMeteors(dt, active) {
  const top = active.sort((a, b) => (b.shower === state.selected) - (a.shower === state.selected) || b.rate - a.rate)[0];
  if (!top || calm.matches || !state.show.meteors) return meteors.step(dt, 0, null);
  const clockSpeed = state.playing ? Number($('speed').value) : 1;
  const real = top.rate / 3600 * clockSpeed;
  const perSecond = Math.min(4, top.shower === state.selected ? Math.max(real, 0.5 + top.rate / 60) : real);
  const aim = () => unproject(Math.random() * width, Math.random() * height, matrix, state.view.fov, width, height);
  return meteors.step(dt, perSecond, applyMatrix(skyNow, top.shower.dir), aim);
}

/** Refills the guide when the night or place changes, but not on every day that flies past in fast play. */
function drawGuide() {
  if (nightKey === guideKey || state.playing) return;
  guideKey = nightKey;
  const { place } = state, now = Date.now();
  const advice = tonight(night, place, catalogue);
  const events = eventsFor(night.start, new Date(+night.start + 92 * 86400000), place)
    .map((event) => ({ event, night: noonsAround(event.time, place.zone)[0] }))
    .filter((e) => +e.night !== +night.start || !advice.items.some((i) => i.object === e.event.shower)); // already in the list above
  showGuide({
    night, place, events, advice, isTonight: now >= night.start && now < night.end,
    onSight: (item) => goTo(item.time, catalogue.find((o) => o.kind === item.object.kind && o.name === item.object.name) ?? item.object, item.about, item.fov),
    onEvent: goToEvent,
  });
}

function goTo(time, object, note, fov) {
  setPlaying(false);
  setTime(+time);
  select(object, { turn: true, note, fov });
  $('card').focus({ preventScroll: true });
}

function goToEvent(event) {
  const { place } = state, itsNight = sampleNight(event.time, place);
  if (event.kind === 'shower') {
    const item = tonight(itsNight, place, catalogue).items.find((i) => i.object === event.shower);
    const best = item ?? bestForShower(event.shower, itsNight, place);
    goTo(best?.time ?? event.time, event.shower, item?.about ?? 'The Moon, the hour or the low angle spoils this one from here, so expect only a few meteors.', 110);
  } else if (event.target) {
    // Eclipses are about the exact moment. The rest are about a good view that night.
    const exact = event.kind === 'lunar' || event.kind === 'solar';
    const best = exact ? null : bestForBody(event.target, itsNight, place);
    goTo(best?.time ?? event.time, catalogue.find((o) => o.name === event.target), event.about, exact ? 12 : 45);
  } else {
    setPlaying(false);
    select(null);
    setTime(+(nextDark(itsNight.start, place) ?? event.time));
    say(`${event.title}. ${event.about}`);
    $('guide-fold').focus({ preventScroll: true });
  }
}

function ringSize(o) {
  if (o.kind === 'constellation') return 26;
  const b = o.kind === 'body' && bodies.find((x) => x.name === o.name);
  const planet = b ? planetRadius(b, pixelScale(state.view.fov, width, height)) * 2.5 : 0; // 2.5: outside Saturn's rings
  return Math.max(16, b ? Math.max(discSize(b), planet) + 9 : 0);
}

function resize() {
  width = Math.max(1, $('stage').clientWidth);
  height = Math.max(1, $('stage').clientHeight);
  dirty = true; // resizing wipes both canvases
  sky.resize(width, height, dpr);
  labels.resize(width, height, Math.min(2, devicePixelRatio || 1));
}

// Input ----------------------------------------------------------------------

const pointers = new Map();
let travelled = 0, pinch = 0, lastMove = 0;

function drag(dx, dy, dt) {
  const degrees = 180 / Math.PI / pixelScale(state.view.fov, width, height);
  // Near the zenith a sideways drag must turn further to keep up with the finger.
  const az = -dx * degrees / Math.max(0.25, Math.cos(state.view.alt * Math.PI / 180)), alt = dy * degrees;
  state.goal = null;
  if (state.tracking) setTracking(false);
  state.view = clampView({ ...state.view, az: state.view.az + az, alt: state.view.alt + alt });
  if (dt > 0) {
    const mix = (old, now) => old * 0.6 + (now / dt) * 0.4;
    state.spin = { az: mix(state.spin.az, az), alt: mix(state.spin.alt, alt) };
  }
}

/** Your eyes alone cannot zoom in far. The telescopes can. */
const widest = () => state.tool?.fov ?? Infinity;
const closest = () => (state.tool ? state.tool.fov / 8 : 3);

/** Zooms while keeping whatever is under the cursor under the cursor. */
function zoom(factor, px = width / 2, py = height / 2) {
  state.goal = null;
  const before = toAltAz(unproject(px, py, viewMatrix(state.view), state.view.fov, width, height));
  state.view = clampView({ ...state.view, fov: Math.min(widest(), Math.max(closest(), state.view.fov * factor)) });
  const after = toAltAz(unproject(px, py, viewMatrix(state.view), state.view.fov, width, height));
  if (state.tracking) return; // what we follow stays in the middle
  if (Math.abs(state.view.alt) > 75) return; // the shift is unstable close to the zenith
  const turn = ((before.az - after.az + 540) % 360) - 180;
  state.view = clampView({ ...state.view, az: state.view.az + turn, alt: state.view.alt + before.alt - after.alt });
}

function listenToSky() {
  const canvas = $('sky');
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { travelled = 0; state.spin = { az: 0, alt: 0 }; }
    else travelled = Infinity; // two fingers are never a tap
    pinch = 0;
    lastMove = e.timeStamp;
    closePanels();
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointermove', (e) => {
    hover = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    travelled += Math.hypot(dx, dy);
    if (pointers.size === 1) {
      if (travelled > 4) drag(dx, dy, (e.timeStamp - lastMove) / 1000);
    } else {
      const [a, b] = [...pointers.values()], apart = Math.hypot(a.x - b.x, a.y - b.y);
      if (!state.tracking) drag(dx / 2, dy / 2, 0); // zooming does not let go
      if (pinch && apart) zoom(pinch / apart, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = apart;
    }
    lastMove = e.timeStamp;
  });
  const lift = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = 0;
    if (e.timeStamp - lastMove > 80) state.spin = { az: 0, alt: 0 }; // held still before letting go
    if (e.type === 'pointerup' && travelled < 6) {
      const star = pick(e.clientX, e.clientY, e.pointerType === 'touch');
      if (!tapField(e.clientX, e.clientY)) select(star);
    }
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 30 : 1;
    zoom(Math.exp(Math.max(-150, Math.min(150, e.deltaY * lines)) * 0.0016), e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (state.tracking && e.key.startsWith('Arrow')) setTracking(false);
    const step = state.view.fov / 12, to = state.goal ?? { ...state.view };
    const moves = {
      ArrowLeft: () => { to.az -= step; }, ArrowRight: () => { to.az += step; },
      ArrowUp: () => { to.alt = Math.min(89, to.alt + step); }, ArrowDown: () => { to.alt = Math.max(-89, to.alt - step); },
      '+': () => { to.fov /= 1.25; }, '=': () => { to.fov /= 1.25; }, '-': () => { to.fov = Math.min(widest(), to.fov * 1.25); },
    };
    if (!moves[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    moves[e.key]();
    to.fov = Math.max(closest(), to.fov);
    state.goal = clampView(to);
  });
}

function listenToTime() {
  $('play').onclick = () => { say(''); setPlaying(!state.playing); };
  $('now').onclick = () => setTime(Date.now(), { live: true });
  const shift = (days) => {
    // Move the calendar, not 24 hours, so the clock time survives daylight saving.
    const text = toLocalInput(new Date(state.time), state.place.zone);
    const moved = new Date(Date.parse(`${text}Z`) + days * 86400000).toISOString().slice(0, 16);
    setTime(+fromLocalInput(moved, state.place.zone));
  };
  $('earlier').onclick = () => shift(-1);
  $('later').onclick = () => shift(1);
  $('when').addEventListener('change', (e) => {
    const t = fromLocalInput(e.target.value, state.place.zone);
    // While a year is being typed the box passes through 0002, 0020 and so on. Ignore those.
    if (t && t >= EARLIEST && t <= LATEST) { setPlaying(false); setTime(+t); }
  });
  $('when').addEventListener('blur', showTime); // puts back the real time if the text was not usable

  const strip = $('night');
  const scrub = (e) => {
    const box = strip.getBoundingClientRect();
    const t = Math.max(0, Math.min(0.9999, (e.clientX - box.left) / box.width));
    setPlaying(false);
    setTime(+night.start + t * (night.end - night.start));
  };
  strip.addEventListener('pointerdown', (e) => { strip.setPointerCapture(e.pointerId); scrub(e); });
  strip.addEventListener('pointermove', (e) => { if (strip.hasPointerCapture(e.pointerId)) scrub(e); });
  strip.addEventListener('keydown', (e) => {
    const minutes = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -60, PageUp: 60 }[e.key];
    if (!minutes) return;
    e.preventDefault();
    setPlaying(false);
    setTime(state.time + minutes * 60000);
  });
}

function listenToSearch() {
  const box = $('search'), list = $('results');
  let found = [], active = 0, status = '', asking = 0;
  // Not in the built-in list, so ask Wikidata. Only when asked to: this sends the name out.
  const online = async () => {
    const asked = box.value;
    const mine = ++asking;
    status = 'Looking online…';
    render();
    $('announce').textContent = status;
    const { object, problem } = await lookUp(asked);
    if (mine !== asking) return; // they typed something else, or moved on
    if (object) { choose(object); return; }
    status = problem === 'offline' ? 'Could not reach the online database. The built-in list still works.' : 'Nothing by that name with a place in the sky. Check the spelling.';
    render();
    $('announce').textContent = status;
  };
  const close = () => { asking++; list.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const choose = (o) => { select(o, { turn: true }); box.value = ''; close(); $('sky').focus({ preventScroll: true }); };
  const render = () => {
    const items = found.map((o, i) => {
      const li = document.createElement('li'), small = document.createElement('small');
      li.id = `result-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', i === active);
      small.textContent = o.kind === 'sight' ? 'Famous sight' : o.kind === 'deep' ? o.type : o.kind === 'constellation' ? 'Constellation' : o.kind === 'body' ? ({ Sun: 'Star', Moon: 'Moon', Pluto: 'Dwarf planet' }[o.name] ?? 'Planet') : o.proper && o.formal ? o.formal : 'Star';
      li.append(o.name, small);
      li.onpointerdown = (e) => { e.preventDefault(); choose(o); };
      return li;
    });
    // Offer the online search unless the list has exactly what was typed.
    const exact = found[0]?.keys.includes(box.value.trim().toLowerCase());
    if (!exact) {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', active === found.length);
      li.id = `result-${found.length}`;
      li.textContent = status || `Look up “${box.value.trim()}” online`;
      if (!status) li.onpointerdown = (e) => { e.preventDefault(); online(); };
      items.push(li);
    }
    list.replaceChildren(...items);
    list.hidden = !box.value.trim();
    box.setAttribute('aria-expanded', String(!list.hidden));
    box.setAttribute('aria-activedescendant', `result-${active}`);
  };
  box.addEventListener('input', () => { found = search(catalogue, box.value, 6); active = 0; status = ''; asking++; render(); });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { box.value = ''; close(); return; }
    if (list.hidden) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (found[active]) choose(found[active]);
      else if (!status) online();
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.children.length;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      render();
    }
  });
  box.addEventListener('blur', close);
}

function closePanels() {
  for (const name of ['place', 'view']) {
    $(`${name}-panel`).hidden = true;
    $(`${name}-button`).setAttribute('aria-expanded', 'false');
  }
}

function listenToPanels() {
  for (const name of ['place', 'view']) {
    $(`${name}-button`).onclick = () => {
      const open = $(`${name}-panel`).hidden;
      closePanels();
      $(`${name}-panel`).hidden = !open;
      $(`${name}-button`).setAttribute('aria-expanded', String(open));
    };
  }
  $('guide-fold').onclick = () => foldGuide($('guide-body').hidden);
  $('close').onclick = () => { select(null); $('sky').focus({ preventScroll: true }); };

  $('preset').append(new Option('Somewhere else', ''), ...PLACES.map((p, i) => new Option(p.name, i)));
  $('preset').onchange = (e) => { if (e.target.value) { setPlace(PLACES[e.target.value]); $('place-error').textContent = ''; } };
  $('place-panel').onsubmit = (e) => {
    e.preventDefault();
    const lat = parseAngle($('lat').value), lon = parseAngle($('lon').value);
    const problem = !(Math.abs(lat) <= 90) ? 'Latitude goes from 90 S to 90 N.' : !(Math.abs(lon) <= 180) ? 'Longitude goes from 180 W to 180 E.' : '';
    $('place-error').textContent = problem;
    if (problem) return;
    const { place } = state;
    // Unchanged numbers keep the chosen place, with its name and time zone.
    if (Math.abs(lat - place.lat) > 1e-4 || Math.abs(lon - place.lon) > 1e-4) customPlace(lat, lon);
    closePanels();
  };
  const blocked = document.featurePolicy && !document.featurePolicy.allowsFeature('geolocation');
  $('locate').hidden = !navigator.geolocation || blocked;
  $('locate').onclick = () => navigator.geolocation.getCurrentPosition(
    ({ coords }) => { customPlace(coords.latitude, coords.longitude, 'My location'); closePanels(); },
    () => { $('place-error').textContent = 'Your location is not available. Type a latitude and longitude instead.'; },
  );

  $('track').onclick = () => setTracking(!state.tracking);
}

// Switches, named views, full screen -------------------------------------------

/** Call after changing state.show or state.tune. */
function showChanged() {
  dirty = true;
  showSwitches(state.show, state.tune);
  document.documentElement.classList.toggle('red', state.show.red);
  save();
  refreshCard();
}

/** Hides every control, leaving the sky and one small button to bring them back. */
function setBare(on) {
  document.body.classList.toggle('bare', on);
  closePanels();
  if (on) $('sky').focus({ preventScroll: true });
}
const isBare = () => document.body.classList.contains('bare');

function toggleFullScreen() {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  change.catch(() => say('This browser did not allow full screen.'));
}

function listenToView() {
  buildSwitches({
    onView: (view) => { state.show = viewSettings(view, state.show); showChanged(); if (view.bare) setBare(true); },
    onSwitch: (key, on) => { state.show[key] = on; showChanged(); },
    onSlide: (key, value) => { state.tune[key] = value; showChanged(); },
    onReset: () => { state.show = { ...DEFAULTS, red: state.show.red }; state.tune = { ...TUNING }; showChanged(); },
  });
  $('full').hidden = !document.fullscreenEnabled;
  $('full').onclick = toggleFullScreen;
  addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
  $('bare').onclick = () => setBare(true);
  $('unbare').onclick = () => { setBare(false); $('view-button').focus(); };

  const flip = (...keys) => () => { const on = !keys.some((k) => state.show[k]); for (const k of keys) state.show[k] = on; showChanged(); };
  const shortcuts = {
    n: flip('starNames', 'planetNames', 'figureNames'), l: flip('lines'), g: flip('ground'), r: flip('red'),
    h: () => setBare(!isBare()), f: () => document.fullscreenEnabled && toggleFullScreen(),
    t: () => setTracking(!state.tracking), ' ': () => setPlaying(!state.playing),
  };
  addEventListener('keydown', (e) => {
    if ($('log').open) return; // the logbook closes itself
    if (e.key === 'Escape') { // one thing at a time: the open panel or box, then the telescope, then hidden controls
      const panel = [...document.querySelectorAll('.panel')].some((p) => !p.hidden);
      closePanels();
      if (panel || e.target.closest?.('input, select, textarea')) return;
      if (state.tool) lookThrough(null);
      else if (isBare()) setBare(false);
    }
    // Letters typed into a box are text, and Space on a button presses it.
    const busy = e.key === ' ' ? 'input, select, textarea, button, summary, a, label' : 'input:not([type=checkbox], [type=range]), select, textarea';
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.(busy)) return;
    const action = shortcuts[e.key.toLowerCase()];
    if (action) { e.preventDefault(); action(); }
  });
  showChanged();
}

const say = (text) => { $('message').textContent = text; };

// Start ----------------------------------------------------------------------

async function load(path, how) {
  const answer = await fetch(new URL(path, import.meta.url));
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
  return answer[how]();
}

async function start() {
  const [bin, names, figures, messier] = await Promise.all([
    load('../data/stars.bin', 'arrayBuffer'), load('../data/star-names.json', 'json'), load('../data/constellations.json', 'json'), load('../data/messier.json', 'json'),
  ]);
  stars = readStars(bin);
  catalogue = buildCatalogue(stars, names, figures, messier);
  namedStars = catalogue.filter((o) => o.kind === 'star' && (o.proper || o.formal));
  constellations = catalogue.filter((o) => o.kind === 'constellation');
  deepSky = catalogue.filter((o) => o.kind === 'deep' || o.name === 'Andromeda Galaxy');
  try {
    sky = createSky($('sky'), { stars, constellations: figures, milkyWayUrl: new URL('../data/milkyway.png', import.meta.url).href });
  } catch (error) {
    console.error(error);
    document.body.classList.add('stopped'); // hides controls that would do nothing
    say('This sky needs WebGL, which is switched off or missing in this browser. Turn on hardware acceleration in the browser settings, or try another browser.');
    return;
  }
  labels = createLabels($('labels'));
  dpr = Math.min(2, devicePixelRatio || 1);
  restore();
  say('');
  listenToPanels();
  listenToTime();
  listenToSearch();
  listenToSky();
  listenToView();
  listenToField();
  showPlace();
  resize();
  new ResizeObserver(resize).observe($('stage'));
  openAtNight();
  faceSomethingGood();
  requestAnimationFrame(frame);
}

start().catch((error) => {
  console.error(error);
  say('The star data did not load. Check the connection and reload the page.');
});
