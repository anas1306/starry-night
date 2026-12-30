// The app: holds the state, listens to the person, and asks for one frame at
// a time. Read this file from the bottom: start() sets up, frame() repeats.

import { applyMatrix, bodiesAt, isUp, limitingMagnitude, moonPhase, riseSet, skyMatrix, temperature, toAltAz } from './astro.js';
import { buildCatalogue, readStars, search } from './catalogue.js';
import { meteorsPerHour, nearestPeak, SHOWERS } from './events.js';
import { aboutSight, bestForBody, bestForShower, compass, eventsFor, howToSee, inFists, noteFor, tonight } from './guide.js';
import { createLabels } from './labels.js';
import { lookUp } from './lookup.js';
import { createMeteors } from './meteors.js';
import { drawNight, nextDark, sampleNight, sampleObject } from './night.js';
import { foldGuide, showGuide } from './panel.js';
import { PLACES, parseAngle, zoneFor } from './places.js';
import { clampView, pixelScale, project, unproject, viewMatrix } from './projection.js';
import { createSky } from './sky.js';
import { clock, day, fromLocalInput, noonsAround, toLocalInput, zoneName } from './time.js';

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
  spin: { az: 0, alt: 0 }, // drift left over from a drag
  selected: null,
  note: null,        // why the selected thing is worth a look tonight
  show: { lines: true, names: true, milky: true, ground: true, red: false },
};

let sky, labels, stars, catalogue, namedStars, constellations, deepSky;
const meteors = createMeteors();
let guideKey = '';
let width = 1, height = 1, dpr = 1;
let bodies = [], bodiesTime = NaN, matrix, skyNow, limit = 0;
let night, nightKey = '', track = null, stripKey = '';

// Small memory between visits ------------------------------------------------

function save() {
  try { localStorage.setItem('starry-night', JSON.stringify({ place: state.place, show: state.show })); } catch { /* private window: fine */ }
}

function restore() {
  try {
    const old = JSON.parse(localStorage.getItem('starry-night'));
    if (old && validPlace(old.place)) state.place = old.place;
    if (old?.show) for (const k of Object.keys(state.show)) if (typeof old.show[k] === 'boolean') state.show[k] = old.show[k];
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
  if (best.alt > 5) state.view = clampView({ az: best.az, alt: Math.min(45, Math.max(24, best.alt - 6)), fov: 78 });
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
  $('card').hidden = !object;
  if (!object) return;
  refreshCard();
  $('announce').textContent = `${object.name}. ${$('card-where').textContent}`;
  if (turn) {
    const { alt, az } = toAltAz(whereIs(object));
    state.spin = { az: 0, alt: 0 };
    state.goal = { az, alt, fov: fov ?? Math.min(state.view.fov, object.kind === 'constellation' ? 60 : 45) };
    if (calm.matches) { state.view = clampView(state.goal); state.goal = null; }
  }
}

const PHASES = ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

const DARK_SKY = 6.5; // the faintest star an eye can see far from town, with no Moon

function describe(o, date) {
  const facts = [];
  let kind = '', about = state.note?.night === nightId() ? state.note.text : '';
  if (o.kind === 'body') {
    const b = bodies.find((x) => x.name === o.name);
    kind = { Sun: 'Our star', Moon: 'Our moon' }[o.name] ?? (o.name === 'Pluto' ? 'Dwarf planet' : 'Planet');
    about ||= noteFor(o.name);
    facts.push(['Magnitude', b.mag.toFixed(1)]);
    facts.push(['Distance', o.name === 'Moon' ? `${Math.round(b.au * 149597870.7 / 100) * 100} km`.replace(/\B(?=(\d{3})+ )/, ',') : `${b.au.toFixed(2)} au`]);
    if (o.name === 'Moon') facts.push(['Phase', PHASES[Math.round(moonPhase(date) / 45) % 8]]);
    if (o.name !== 'Sun') facts.push(['Sunlit', `${Math.round(b.lit * 100)}%`]);
  } else if (o.kind === 'star') {
    kind = [o.proper && o.formal, o.constellation && `in ${o.constellation}`].filter(Boolean).join(', ') || 'Star';
    const kelvin = temperature(o.bv);
    facts.push(['Magnitude', o.mag.toFixed(2)]);
    facts.push(['Distance', o.dist ? `${o.dist < 100 ? o.dist.toFixed(1) : Math.round(o.dist).toLocaleString('en-CA')} ly` : 'Not measured']);
    facts.push(['Surface', kelvin ? `about ${(Math.round(kelvin / 100) * 100).toLocaleString('en-CA')} K` : 'Not measured']);
    facts.push(['Type', o.spectrum || 'Not listed']);
  } else if (o.kind === 'shower') {
    const rate = meteorsPerHour(o, date, toAltAz(whereIs(o)).alt, limit), peak = nearestPeak(o, date), zone = state.place.zone;
    kind = 'Meteor shower';
    about ||= 'The ring marks the point the meteors stream away from. They can appear anywhere in the sky.';
    facts.push(['Peak', `${clock(peak, zone)}, ${day(peak, zone).replace(/,? \d{4}$/, '')}`]);
    facts.push(['At this moment', rate < 1 ? 'Fewer than 1 an hour' : `About ${Math.round(rate)} an hour`]);
    facts.push(['Dust from', o.from]);
  } else if (o.kind === 'sight') {
    kind = 'Famous sight';
    about ||= aboutSight(o, state.place);
  } else if (o.kind === 'deep' || o.kind === 'online') {
    kind = o.kind === 'deep' ? [o.type, o.name !== o.id && o.id].filter(Boolean).join(', ') : 'Found online';
    about ||= o.about ?? '';
    facts.push(['Magnitude', o.mag === null ? 'Not listed' : o.mag.toFixed(1)]);
    if (o.dist) facts.push(['Distance', o.dist >= 1e6 ? `${(o.dist / 1e6).toLocaleString('en-CA', { maximumSignificantDigits: 3 })} million ly` : `${o.dist < 100 ? o.dist.toFixed(1) : Math.round(o.dist).toLocaleString('en-CA')} ly`]);
    if (o.spectrum) facts.push(['Type', o.spectrum]);
  } else {
    kind = o.english === o.name ? 'Constellation' : `Constellation, “${o.english}”`;
  }
  const mag = o.kind === 'body' ? bodies.find((x) => x.name === o.name).mag : o.mag;
  facts.push(['To see it', o.name === 'Sun' ? 'Only with eclipse glasses'
    : o.kind === 'shower' || o.kind === 'constellation' ? 'Your eyes alone'
      : typeof mag === 'number' ? howToSee(mag, DARK_SKY, o.size) : 'Unknown: its brightness is not listed']);
  if (o.name === 'Sun') about ||= 'Never look at the Sun directly, and never through binoculars or a telescope.';
  return { kind, facts, about };
}

function refreshCard() {
  const o = state.selected;
  if (!o || !sky) return;
  update();
  const date = new Date(state.time), zone = state.place.zone;
  const { kind, facts, about } = describe(o, date);
  const { alt, az } = toAltAz(whereIs(o)), body = bodies.find((b) => b.name === o.name), up = isUp(body ?? o, alt);
  const { rise, set, always } = riseSet(o, date, state.place);

  // A rise or set can fall on the next day, so say which day when it does.
  const when = (t) => (day(t, zone) === day(date, zone) ? clock(t, zone) : `${clock(t, zone)}, ${day(t, zone).split(',')[0]}`);
  if (o.kind === 'shower') { /* the peak matters, not when the radiant rises */ } else if (always) {
    facts.push(['Rise and set', o.kind === 'body'
      ? (always === 'up' ? 'Up all day' : 'Down all day')
      : (always === 'up' ? 'Never sets here' : 'Never rises here')]);
  } else {
    const rows = [['Rises', rise ? when(rise) : 'Not in the next day'], ['Sets', set ? when(set) : 'Not in the next day']];
    facts.push(...(up ? rows.reverse() : rows));
  }
  $('card-name').textContent = o.name;
  $('card-kind').textContent = kind;
  $('card-where').textContent = up ? `Look ${compass(az)}, ${inFists(alt)}`
    : always === 'down' ? `Below the horizon in the ${compass(az)}`
      : `Below the horizon. Rises ${rise ? when(rise) : 'later than tomorrow'}`;
  $('card-about').textContent = about;
  $('card-source').textContent = o.kind === 'shower' ? (alt > 0 && !calm.matches ? 'Meteors are sped up here so you can see the pattern.' : '') : o.source ? `Details from ${o.source}.` : '';
  $('card-facts').replaceChildren(...facts.map(([k, v]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    row.append(dt, dd);
    return row;
  }));
}

/** The object under a tap: nearest wins, but a bright star beats a faint neighbour. */
function pick(px, py, touch) {
  const slack = touch ? 30 : 18;
  let best = null, bestScore = Infinity;
  const consider = (object, dir, mag, size = 0) => {
    if (state.show.ground && dir[1] < 0) return;
    const p = project(dir, matrix, state.view.fov, width, height);
    // Inside the Sun's or Moon's disc counts as a direct hit.
    const d = Math.max(0, Math.hypot(p.x - px, p.y - py) - size);
    const score = d + mag * 2.5;
    if (!p.behind && d < slack && score < bestScore) { best = object; bestScore = score; }
  };
  for (const b of bodies) if (b.name === 'Sun' || b.name === 'Moon' || b.mag < zoomedLimit()) consider(catalogue.find((o) => o.name === b.name), b.dir, b.mag - 3, discSize(b));
  for (const o of deepSky) if (o.mag < zoomedLimit()) consider(o, applyMatrix(skyNow, o.dir), o.mag);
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
const zoomedLimit = () => Math.min(8.2, limit + Math.max(-0.5, 1.5 * Math.log2(75 / spread())));

/** Brings positions up to date with the state's time and place. */
function update() {
  const date = new Date(state.time);
  // Planets are the slow part, and they do not move visibly within a second.
  if (!(Math.abs(state.time - bodiesTime) < 1000)) {
    bodies = bodiesAt(date, state.place);
    bodiesTime = state.time;
    limit = limitingMagnitude(bodies[0].alt, bodies[1]);
  }
  matrix = viewMatrix(state.view);
  skyNow = skyMatrix(date, state.place);
}

function moveView(dt) {
  const v = state.view;
  if (state.goal) {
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

let last = 0, slow = 0, lastCard = 0;

function frame(ms) {
  requestAnimationFrame(frame);
  const elapsed = (ms - last) / 1000, dt = Math.min(0.1, elapsed);
  last = ms;

  // If frames keep coming late, draw fewer pixels. Smooth beats sharp.
  slow = elapsed > 0.024 && elapsed < 0.3 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 45 && dpr > 0.75) { dpr = Math.max(0.75, dpr * 0.75); slow = 0; resize(); }

  if (state.live) state.time = Date.now();
  else if (state.playing) {
    state.time = Math.min(LATEST, state.time + dt * 1000 * $('speed').value);
    if (state.time === LATEST) setPlaying(false);
  }
  if (state.selected && ms - lastCard > 1000 && (state.playing || state.live)) { lastCard = ms; refreshCard(); }

  moveView(dt);
  update();
  const date = new Date(state.time), { view, show, selected } = state;
  const deep = zoomedLimit();
  const active = SHOWERS.map((s) => ({ shower: s, rate: meteorsPerHour(s, date, toAltAz(applyMatrix(skyNow, s.dir)).alt, limit) })).filter((a) => a.rate >= 3 || (a.shower === selected && a.rate > 0));
  sky.draw({
    skyMatrix: skyNow, view, matrix, bodies, limit: deep, naked: limit, show, seconds: calm.matches ? 0 : ms / 1000, twinkle: !calm.matches,
  });
  labels.draw({
    view, matrix, sky: skyNow, bodies, stars: namedStars, constellations, limit: deep, naked: limit, spread: spread(), show,
    selected: selected && { name: selected.name, now: whereIs(selected), reach: ringSize(selected), faint: selected.kind === 'online' || selected.name === 'Pluto' },
    radiants: active.map((a) => a.shower), smudges: deepSky.filter((o) => o.mag < deep - 0.5),
    meteors: stepMeteors(dt, active),
  });
  drawStrip(date);
  drawGuide();
}

/** Radius on screen, in pixels. Zero for planets, which are points here. */
const discSize = (b) => b.radius * Math.PI / 180 * pixelScale(state.view.fov, width, height);

/** Real showers are slow: one every minute or two. A selected shower is sped up, and its card says so. */
function stepMeteors(dt, active) {
  const top = active.sort((a, b) => (b.shower === state.selected) - (a.shower === state.selected) || b.rate - a.rate)[0];
  if (!top || calm.matches) return meteors.step(dt, 0, null);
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
  return Math.max(16, b ? discSize(b) + 9 : 0);
}

function resize() {
  width = Math.max(1, $('stage').clientWidth);
  height = Math.max(1, $('stage').clientHeight);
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
  state.view = clampView({ ...state.view, az: state.view.az + az, alt: state.view.alt + alt });
  if (dt > 0) {
    const mix = (old, now) => old * 0.6 + (now / dt) * 0.4;
    state.spin = { az: mix(state.spin.az, az), alt: mix(state.spin.alt, alt) };
  }
}

/** Zooms while keeping whatever is under the cursor under the cursor. */
function zoom(factor, px = width / 2, py = height / 2) {
  state.goal = null;
  const before = toAltAz(unproject(px, py, viewMatrix(state.view), state.view.fov, width, height));
  state.view = clampView({ ...state.view, fov: state.view.fov * factor });
  const after = toAltAz(unproject(px, py, viewMatrix(state.view), state.view.fov, width, height));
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
  canvas.addEventListener('pointermove', (e) => {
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
      drag(dx / 2, dy / 2, 0);
      if (pinch && apart) zoom(pinch / apart, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = apart;
    }
    lastMove = e.timeStamp;
  });
  const lift = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = 0;
    if (e.timeStamp - lastMove > 80) state.spin = { az: 0, alt: 0 }; // held still before letting go
    if (e.type === 'pointerup' && travelled < 6) select(pick(e.clientX, e.clientY, e.pointerType === 'touch'));
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 30 : 1;
    zoom(Math.exp(Math.max(-150, Math.min(150, e.deltaY * lines)) * 0.0016), e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const step = state.view.fov / 12, to = state.goal ?? { ...state.view };
    const moves = {
      ArrowLeft: () => { to.az -= step; }, ArrowRight: () => { to.az += step; },
      ArrowUp: () => { to.alt = Math.min(89, to.alt + step); }, ArrowDown: () => { to.alt = Math.max(-89, to.alt - step); },
      '+': () => { to.fov /= 1.25; }, '=': () => { to.fov /= 1.25; }, '-': () => { to.fov *= 1.25; },
    };
    if (!moves[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    moves[e.key]();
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
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanels(); });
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

  for (const key of Object.keys(state.show)) {
    const box = $(`show-${key}`);
    box.checked = state.show[key];
    box.onchange = () => {
      state.show[key] = box.checked;
      document.documentElement.classList.toggle('red', state.show.red);
      save();
    };
  }
  document.documentElement.classList.toggle('red', state.show.red);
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
