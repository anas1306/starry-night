// F1 to F7: walking around the field, the tools in it, and looking through them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOME, EDGE, TOOLS, blocked, hill, inside, pathTo, pointedAt, reachable, walk } from '../src/walk.js';
import { addEntry, asText, isDamaged, readLog, removeEntry } from '../src/logbook.js';
import { lookFrom, planetLook } from '../src/planets.js';
import { bodiesAt, skyMatrix } from '../src/astro.js';

const run = (at, keys, az, seconds) => { let p = { ...at }; for (let i = 0; i < seconds * 60; i++) p = walk(p, keys, az, 1 / 60); return p; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('F1: forward goes the way you face, and diagonals are not faster', () => {
  const start = { x: 10, z: 10 };
  const north = run(start, { forward: 1 }, 0, 1), east = run(start, { forward: 1 }, 90, 1);
  assert.ok(north.z < 8 && Math.abs(north.x - 10) < 1e-6);
  assert.ok(east.x > 12 && Math.abs(east.z - 10) < 1e-6);
  assert.ok(Math.abs(dist(run(start, { forward: 1, right: 1 }, 0, 1), start) - dist(north, start)) < 1e-6);
});

test('F1: you cannot walk through the wall, tools or the edge, but the door works', () => {
  for (let az = 0; az < 360; az += 15) {
    const from = { x: DOME.x - Math.sin(az * Math.PI / 180) * 6, z: DOME.z + Math.cos(az * Math.PI / 180) * 6 };
    const end = run(from, { forward: 1 }, az, 2);
    const doorSide = Math.abs(((az + 180 - DOME.door + 540) % 360) - 180) < 14;
    if (!doorSide) assert.ok(!inside(end), `walked through the wall going ${az}`);
  }
  const d = DOME.door * Math.PI / 180, out = { x: DOME.x + Math.sin(d) * 5, z: DOME.z - Math.cos(d) * 5 };
  const within = run(out, { forward: 1 }, (DOME.door + 180) % 360, 3);
  assert.ok(inside(within));
  assert.ok(!inside(run(within, { forward: 1 }, DOME.door, 3)), 'and out again');
  assert.ok(Math.hypot(...Object.values(run({ x: 0, z: 5 }, { forward: 1 }, 180, 120))) <= EDGE + 0.01);
  for (const t of TOOLS.filter((t) => t.solid)) assert.ok(dist(run({ x: t.x + 1.9, z: t.z }, { forward: 1 }, 270, 1), t) >= t.solid - 1e-6, t.id);
});

test('F2: choosing a tool from anywhere walks you to within reach of it', () => {
  for (const tool of TOOLS) for (const from of [{ x: 0, z: 4 }, { x: -15, z: -20 }, { x: 25, z: 9 }, { x: DOME.x + 1, z: DOME.z + 1.3 }]) {
    let p = { ...from }, path = pathTo(p, tool);
    for (let i = 0; i < 60 * 40 && path.length; i++) ({ at: p, path } = walk.toward(p, path, 1 / 60));
    assert.ok(reachable(p, tool), `${tool.id} from ${from.x},${from.z}: ended ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
  }
});

test('F2: pointing at a tool finds it, pointing at the sky does not', () => {
  const eye = { x: 0, y: hill(0, 3) + 1.7, z: 3 }, scope = TOOLS.find((t) => t.id === 'scope');
  const v = [scope.x - eye.x, hill(scope.x, scope.z) + scope.y - eye.y, scope.z - eye.z], n = Math.hypot(...v);
  assert.equal(pointedAt(eye, v.map((c) => c / n))?.id, 'scope');
  assert.equal(pointedAt(eye, [0, 1, 0]), null);
});

test('F3: inside the dome you see out only through the slit', () => {
  const eye = { x: DOME.x, y: hill(DOME.x, DOME.z) + 1.7, z: DOME.z };
  const dir = (az, alt) => [Math.sin(az * Math.PI / 180) * Math.cos(alt * Math.PI / 180), Math.sin(alt * Math.PI / 180), -Math.cos(az * Math.PI / 180) * Math.cos(alt * Math.PI / 180)];
  assert.equal(blocked(eye, dir(120, 45), 120), false);
  assert.equal(blocked(eye, dir(200, 45), 120), true);
  assert.equal(blocked(eye, dir(120, 89), 120), false);
  const far = { x: 3, y: hill(3, 3) + 1.7, z: 3 };
  assert.equal(blocked(far, dir(120, 45), 120), false, 'open field');
});

test('F6: the logbook keeps entries, survives bad storage, and exports as text', () => {
  const box = new Map(), store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  addEntry(store, { target: 'Saturn', time: Date.UTC(2026, 11, 30, 1), place: 'Charlottetown', zone: 'America/Halifax', tool: 'Telescope', where: 'Look south', note: 'Rings <b>nearly</b> edge-on' });
  addEntry(store, { target: 'Vega', time: Date.UTC(2026, 11, 30, 2), place: 'Charlottetown', zone: 'America/Halifax', tool: 'Your eyes', where: '', note: '' });
  assert.equal(readLog(store).length, 2);
  assert.equal(readLog(store)[0].target, 'Vega', 'newest first');
  assert.match(asText(readLog(store)), /Saturn[\s\S]*Dec 29[\s\S]*Telescope[\s\S]*edge-on/);
  box.set('starry-night-log', '{broken');
  assert.deepEqual(readLog(store), []);
  assert.throws(() => addEntry({ getItem: () => null, setItem: () => { throw new Error('full'); } }, { target: 'x' }));
});

test('F5: Jupiter’s moons and Saturn’s rings are where they should be', () => {
  const place = { lat: 46.238, lon: -63.131 }, date = new Date('2026-12-30T04:00:00Z');
  const look = planetLook(date);
  // Farthest each moon can appear from Jupiter, in Jupiter radii.
  for (const [name, reach] of [['Io', 6.1], ['Europa', 9.7], ['Ganymede', 15.4], ['Callisto', 27]]) {
    const m = look.moons.find((x) => x.name === name);
    assert.ok(m.apart < reach, `${name} ${m.apart}`);
  }
  assert.ok(look.moons.some((m) => m.apart > 3));
  // Since the Earth crossed the ring plane in March 2025 we see the southern side.
  assert.ok(look.ringTilt < -4 && look.ringTilt > -9, `${look.ringTilt}`);
  // Jupiter's pole is nearly the sky's pole, so its bands lie near east to west.
  assert.ok(Math.abs(Math.hypot(...look.poles.Jupiter) - 1) < 1e-6);
});

test('F2: from anywhere in the field you can walk to every tool without getting stuck', async () => {
  const { walk: step, pathTo: route, reachable: near, TOOLS: tools } = await import('../src/walk.js');
  for (const tool of tools) for (let x = -30; x <= 30; x += 6) for (let z = -30; z <= 30; z += 6) {
    if (!x && !z) continue; // the telescope's tripod is there
    let at = { x, z }, path = route(at, tool);
    for (let t = 0; path.length && t < 40; t += 0.05) {
      const before = at;
      ({ at, path } = step.toward(at, path, 0.05));
      // The app gives up when a step goes nowhere, so passing a corner must not look like that.
      if (path.length) assert.ok(Math.hypot(at.x - before.x, at.z - before.z) > 0.01, `stuck going to ${tool.id} from ${x}, ${z}`);
    }
    assert.ok(near(at, tool), `${tool.id} from ${x}, ${z}`);
  }
});

test('F2: you can get up from the chair and walk to anything', () => {
  const chair = TOOLS.find((t) => t.id === 'chair');
  for (const tool of TOOLS) if (tool !== chair) {
    let at = { x: chair.x, z: chair.z }, path = pathTo(at, tool);
    const first = walk.toward(at, path, 0.05).at;
    assert.ok(Math.hypot(first.x - at.x, first.z - at.z) > 0.01, `cannot leave for ${tool.id}`);
    for (let t = 0; path.length && t < 40; t += 0.05) ({ at, path } = walk.toward(at, path, 0.05));
    assert.ok(reachable(at, tool), tool.id);
  }
});

test('F5: Jupiter’s moons go with Jupiter when you change place', () => {
  const date = new Date('2026-12-30T04:00:00Z'), look = planetLook(date);
  for (const place of [{ lat: 46.2, lon: -63.1 }, { lat: -33.9, lon: 18.4 }]) {
    const jupiter = bodiesAt(date, place).find((b) => b.name === 'Jupiter').dir;
    for (const m of lookFrom(look, skyMatrix(date, place), jupiter).moons) {
      assert.ok(Math.hypot(...m.dir.map((v, i) => v - jupiter[i])) < 0.004, `${m.name} at ${place.lat}`);
    }
  }
});

test('F6: one bad page never hides, breaks or destroys the others', () => {
  const box = new Map(), store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const page = (target) => ({ target, time: 1.7e12, place: 'Here', zone: 'America/Halifax', tool: 'Your eyes', where: '', note: '' });
  addEntry(store, page('Vega'));
  const good = JSON.parse(box.get('starry-night-log'));
  box.set('starry-night-log', JSON.stringify([null, { ...good[0], zone: 'Not/AZone' }, ...good]));
  assert.deepEqual(readLog(store).map((e) => e.target), ['Vega']);
  assert.ok(isDamaged(store));
  addEntry(store, page('Mars'));
  assert.deepEqual(readLog(store).map((e) => e.target), ['Mars', 'Vega']);
  assert.ok(!isDamaged(store));
  const aside = [...box].filter(([k]) => k.startsWith('starry-night-log-damaged-'));
  assert.equal(aside.length, 1);
  assert.match(aside[0][1], /Not\/AZone/);
});

test('F6: removing a page removes that page, even if another tab added one', () => {
  const box = new Map(), store = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const page = (target) => ({ target, time: 1.7e12, place: 'Here', zone: 'America/Halifax' });
  const shown = addEntry(store, page('Vega')).concat();
  addEntry(store, page('Mars')); // the other tab
  removeEntry(store, shown[0].id);
  assert.deepEqual(readLog(store).map((e) => e.target), ['Mars']);
});
