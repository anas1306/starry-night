// The things in the field, built from simple shapes: a telescope, a table, a
// chair, trees, a fence and the observatory. Everything here is invented.
// sky.js draws it with fieldVertex and fieldFragment from shaders.js.

import * as THREE from '../vendor/three.module.js';
import { DOME, hill } from './walk.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Collects coloured shapes into one geometry, so the card draws them all in one go. */
function builder() {
  const position = [], normal = [], colour = [];
  const add = (geometry, hex, at = V(0, 0, 0), turn = null) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);
    if (turn) g.applyQuaternion(turn);
    g.translate(at.x, at.y, at.z);
    position.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) colour.push(c.r, c.g, c.b);
  };
  return {
    add,
    box: (w, h, d, hex, x, y, z) => add(new THREE.BoxGeometry(w, h, d, Math.ceil(w / 0.3), Math.ceil(h / 0.3), Math.ceil(d / 0.3)), hex, V(x, y, z)),
    /** A round bar from a to b. */
    rod: (a, b, r1, r2, hex, sides = 12, open = false) => {
      const way = b.clone().sub(a), long = way.length();
      const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.clone().divideScalar(long));
      add(new THREE.CylinderGeometry(r2, r1, long, sides, Math.max(1, Math.ceil(long / 0.3)), open), hex, a.clone().add(b).multiplyScalar(0.5), turn);
    },
    done: () => {
      const g = new THREE.BufferGeometry();
      for (const [name, list] of [['position', position], ['normal', normal], ['aColor', colour]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), 3));
      return g;
    },
  };
}

/** Rings of ground that get wider with distance. The shader moves them along with you and shapes the hills. */
export function groundGeometry() {
  const rings = 58, sectors = 96, position = [], index = [];
  for (let r = 0; r < rings; r++) for (let s = 0; s < sectors; s++) position.push(s / sectors * 2 * Math.PI, 0.03 * 1.165 ** r, 0);
  for (let r = 0; r < rings - 1; r++) for (let s = 0; s < sectors; s++) {
    const a = r * sectors + s, b = r * sectors + (s + 1) % sectors;
    index.push(a, b, a + sectors, b, b + sectors, a + sectors);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  return g;
}

/** Everything that never moves. */
export function sceneryGeometry() {
  const b = builder(), on = (x, z, y = 0) => V(x, hill(x, z) + y, z);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Spruces in a loose ring, with room left to see the sky.
  for (let i = 0; i < 46; i++) {
    const a = random() * 2 * Math.PI, far = 24 + random() * 34, tall = 3 + random() * 5, at = on(Math.cos(a) * far, Math.sin(a) * far);
    b.rod(at, at.clone().add(V(0, tall * 0.3, 0)), 0.14, 0.1, 0x3a2c22, 6);
    for (let k = 0; k < 4; k++) {
      const low = at.clone().add(V(0, tall * (0.16 + 0.2 * k), 0));
      b.rod(low, low.clone().add(V(0, tall * 0.32, 0)), tall * (0.2 - 0.042 * k), 0.01, 0x1f3a2a, 9);
    }
  }
  // Grass.
  for (let i = 0; i < 2600; i++) {
    const a = random() * 2 * Math.PI, far = 1.2 + 24 * random() ** 1.4, at = on(Math.cos(a) * far, Math.sin(a) * far, -0.02);
    if (Math.hypot(at.x - DOME.x, at.z - DOME.z) < DOME.radius + 0.2) continue;
    const tall = 0.08 + random() * 0.2, lean = random() * 6.3, wide = 0.012 + far * 0.0015;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-wide * Math.cos(lean), 0, -wide * Math.sin(lean), wide * Math.cos(lean), 0, wide * Math.sin(lean), 0.4 * tall * Math.sin(lean), tall, 0.4 * tall * Math.cos(lean)]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    b.add(g, random() < 0.5 ? 0x3c5236 : 0x4b5c38, at);
  }
  // Fence.
  for (let x = -20; x <= 20; x += 2.5) {
    b.rod(on(x, 14), on(x, 14, 1.1), 0.05, 0.045, 0x5a4a3c, 6);
    if (x < 20) for (const h of [0.5, 0.95]) b.rod(on(x, 14, h), on(x + 2.5, 14, h), 0.03, 0.03, 0x5a4a3c, 5);
  }
  // Table, with binoculars, an open logbook and the lantern's frame.
  const t = on(2.68, -0.75);
  b.box(1.3, 0.05, 0.7, 0x6d5540, t.x, t.y + 0.76, t.z);
  for (const dx of [-0.58, 0.58]) for (const dz of [-0.28, 0.28]) b.rod(V(t.x + dx, t.y - 0.1, t.z + dz), V(t.x + dx, t.y + 0.75, t.z + dz), 0.025, 0.025, 0x57412f, 6);
  for (const dx of [-0.045, 0.045]) {
    b.rod(V(t.x - 0.33 + dx, t.y + 0.83, t.z + 0.13), V(t.x - 0.33 + dx, t.y + 0.83, t.z - 0.06), 0.032, 0.022, 0x20242c, 12);
    b.rod(V(t.x - 0.33 + dx, t.y + 0.83, t.z - 0.06), V(t.x - 0.33 + dx, t.y + 0.83, t.z - 0.1), 0.018, 0.018, 0x101216, 10);
  }
  b.box(0.2, 0.012, 0.28, 0xe8e0cc, t.x + 0.22, t.y + 0.795, t.z + 0.08);
  b.box(0.2, 0.012, 0.28, 0xefe8d6, t.x + 0.43, t.y + 0.795, t.z + 0.08);
  b.box(0.012, 0.016, 0.3, 0x7a2e24, t.x + 0.325, t.y + 0.795, t.z + 0.08);
  b.rod(V(t.x, t.y + 0.785, t.z - 0.2), V(t.x, t.y + 0.82, t.z - 0.2), 0.06, 0.06, 0x2a2a2e, 12);
  b.rod(V(t.x, t.y + 0.98, t.z - 0.2), V(t.x, t.y + 1.03, t.z - 0.2), 0.06, 0.02, 0x2a2a2e, 12);
  // Reclining chair.
  const c = on(-2.6, 0.6);
  for (const dx of [-0.3, 0.3]) {
    b.rod(V(c.x + dx, c.y + 0.34, c.z - 0.7), V(c.x + dx, c.y + 0.3, c.z + 0.15), 0.022, 0.022, 0x9aa0a8, 6);
    b.rod(V(c.x + dx, c.y + 0.3, c.z + 0.15), V(c.x + dx, c.y + 0.85, c.z + 0.85), 0.022, 0.022, 0x9aa0a8, 6);
    b.rod(V(c.x + dx, c.y - 0.05, c.z - 0.5), V(c.x + dx, c.y + 0.6, c.z + 0.5), 0.018, 0.018, 0x9aa0a8, 6);
    b.rod(V(c.x + dx, c.y - 0.05, c.z + 0.6), V(c.x + dx, c.y + 0.33, c.z - 0.3), 0.018, 0.018, 0x9aa0a8, 6);
  }
  b.box(0.58, 0.02, 0.85, 0x3d5a78, c.x, c.y + 0.32, c.z - 0.28);
  b.add(new THREE.BoxGeometry(0.58, 0.02, 0.88, 2, 1, 3), 0x3d5a78, V(c.x, c.y + 0.58, c.z + 0.5), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.67));

  // The observatory: floor, a round wall with a doorway, and the pillar its telescope stands on.
  const d = V(DOME.x, hill(DOME.x, DOME.z), DOME.z), r = DOME.radius, open = DOME.doorHalf * Math.PI / 180, door = DOME.door * Math.PI / 180;
  b.add(new THREE.CylinderGeometry(r, r, 0.5, 48, 1), 0x57585c, d.clone().add(V(0, -0.22, 0)));
  for (const [radius, hex] of [[r, 0xb9b5aa], [r - 0.12, 0x6f7480]]) {
    // Three's cylinder starts at south and turns toward east; ours are compass angles.
    b.add(new THREE.CylinderGeometry(radius, radius, DOME.wall + 0.6, 60, 8, true, Math.PI - door + open, 2 * Math.PI - 2 * open), hex, d.clone().add(V(0, DOME.wall / 2 - 0.3, 0)));
  }
  for (const side of [-1, 1]) {
    const a = door + side * open, at = (k, h) => d.clone().add(V(Math.sin(a) * k, h, -Math.cos(a) * k));
    b.rod(at(r - 0.06, -0.3), at(r - 0.06, DOME.wall), 0.08, 0.08, 0xd8d4c8, 8);
  }
  b.rod(d.clone(), d.clone().add(V(0, 1.1, 0)), 0.28, 0.2, 0x4a4d55, 16);
  return b.done();
}

/** The dome, with its slit facing north. sky.js turns it toward the telescope's target. */
export function domeGeometry() {
  const position = [], normal = [], colour = [], r = DOME.radius + 0.06, half = Math.asin(DOME.slit / DOME.radius);
  // Strips run from front to back over the top, so the slit's edges follow the strips.
  const sides = [-1, -0.98, -0.93, -0.86, -0.77, -0.67, -0.56, -0.44, -0.32].map((k) => Math.asin(k)).concat(-half, half, [0.32, 0.44, 0.56, 0.67, 0.77, 0.86, 0.93, 0.98, 1].map((k) => Math.asin(k)));
  const at = (b, a) => [r * Math.sin(b), Math.max(0, r * Math.cos(b) * Math.sin(a)), -r * Math.cos(b) * Math.cos(a)], steps = 32;
  const c = new THREE.Color().setHex(0xc9ccd2, THREE.LinearSRGBColorSpace);
  for (let i = 1; i < sides.length; i++) for (let s = 0; s < steps; s++) {
    const a = s / steps * Math.PI, b = (s + 1) / steps * Math.PI;
    if (sides[i - 1] === -half && -Math.cos((a + b) / 2) < 0.4) continue; // the slit
    const q = [at(sides[i - 1], a), at(sides[i], a), at(sides[i], b), at(sides[i - 1], b)];
    for (const k of [0, 1, 2, 0, 2, 3]) { position.push(...q[k]); normal.push(...q[k].map((v) => v / r)); colour.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list] of [['position', position], ['normal', normal], ['aColor', colour]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), 3));
  return g;
}

/** A telescope tube pointing north (−z), pivoting around the origin. */
export function tubeGeometry() {
  const b = builder(), z = (v) => V(0, 0, v);
  b.rod(z(0.45), z(-0.85), 0.135, 0.135, 0xd9dce2, 24);
  b.rod(z(-0.85), z(-1.0), 0.15, 0.15, 0x2b2f38, 24, true);
  b.rod(z(0.45), z(0.52), 0.135, 0.06, 0x2b2f38, 24);
  b.rod(z(0.52), z(0.66), 0.045, 0.045, 0x16181d, 14);
  b.rod(V(0, 0, 0.64), V(0, 0.12, 0.7), 0.04, 0.03, 0x16181d, 14);
  b.rod(V(0.1, 0.17, 0.3), V(0.1, 0.17, -0.1), 0.028, 0.034, 0x16181d, 12); // finder
  for (const k of [-0.2, 0.2]) b.rod(z(k), z(k + 0.05), 0.15, 0.15, 0xb04a34, 24);
  return b.done();
}

/** The fork and tripod, facing north. */
export function mountGeometry(legs) {
  const b = builder();
  for (const x of [-0.21, 0.21]) b.rod(V(x, -0.32, 0), V(x, 0.06, 0), 0.05, 0.05, 0x3a3f4a, 10);
  b.rod(V(-0.24, -0.34, 0), V(0.24, -0.34, 0), 0.06, 0.06, 0x3a3f4a, 10);
  b.rod(V(0, -0.46, 0), V(0, -0.3, 0), 0.12, 0.1, 0x2b2f38, 16);
  if (legs) for (const a of [0.4, 2.5, 4.6]) b.rod(V(Math.sin(a) * 0.08, -0.42, Math.cos(a) * 0.08), V(Math.sin(a) * 0.5, -1.2, Math.cos(a) * 0.5), 0.035, 0.028, 0x8d929c, 8);
  return b.done();
}
