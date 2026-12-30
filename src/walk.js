// Walking around the field: where things stand, what stops you, and what you
// can reach. No drawing and no page code, so Node can test it.
//
// Positions are in metres: x east, y up, z south, like the local sky axes.

const RAD = Math.PI / 180;
export const EDGE = 60;       // how far you can wander
export const EYE = 1.7;       // eye height, standing
export const REACH = 2.3;

/** The observatory: a round wall with a door, and a dome with a slit on top. `door` is a compass direction. */
export const DOME = { x: -8, z: -9, radius: 2.8, wall: 1.9, door: 138, doorHalf: 17, slit: 0.6 };

/** `y` is how high the thing is, `size` how big a target it makes, `solid` how close you can stand. */
export const TOOLS = [
  { id: 'scope', name: 'Telescope', use: 'Look through the telescope', x: 0, z: 0, y: 1.1, size: 0.8, solid: 0.6, fov: 1.2 },
  { id: 'big', name: 'Observatory telescope', use: 'Look through the big telescope', x: DOME.x, z: DOME.z, y: 1.7, size: 1.1, solid: 0.8, fov: 0.35 },
  { id: 'binoculars', name: 'Binoculars', use: 'Look through the binoculars', x: 2.35, z: -0.7, y: 0.85, size: 0.25, fov: 5 },
  { id: 'log', name: 'Logbook', use: 'Open the logbook', x: 3.0, z: -0.7, y: 0.82, size: 0.25 },
  { id: 'lantern', name: 'Red lantern', use: 'Switch the lantern', x: 2.68, z: -0.95, y: 0.95, size: 0.16 },
  { id: 'chair', name: 'Reclining chair', use: 'Lie back and look up', x: -2.6, z: 0.6, y: 0.5, size: 0.7, solid: 0.5 },
];
const SOLID = [...TOOLS.filter((t) => t.solid), { x: 2.68, z: -0.75, solid: 0.95 }]; // the last one is the table

/** The ground's height. The same sum is in fieldVertex in shaders.js: change both. */
export const hill = (x, z) => 0.35 * Math.sin(x * 0.07 + 1) + 0.3 * Math.sin(z * 0.09 + 0.5) + 0.18 * Math.sin((x + z) * 0.17);

const fromDome = (p) => ({ far: Math.hypot(p.x - DOME.x, p.z - DOME.z), az: Math.atan2(p.x - DOME.x, -(p.z - DOME.z)) / RAD });
const turn = (a, b) => Math.abs(((a - b + 540) % 360 + 360) % 360 - 180);
const inDoorway = (az, half = DOME.doorHalf) => turn(az, DOME.door) < half;
export const inside = (p) => fromDome(p).far < DOME.radius;

/** One step. `keys` holds forward and right, each from -1 to 1. */
export function walk(at, { forward = 0, right = 0, run = false }, az, dt) {
  const size = Math.hypot(forward, right);
  if (!size) return at;
  const step = (run ? 6 : 2.8) * dt * Math.min(1, size) / size, a = az * RAD;
  return settle(at, {
    x: at.x + (Math.sin(a) * forward + Math.cos(a) * right) * step,
    z: at.z + (-Math.cos(a) * forward + Math.sin(a) * right) * step,
  });
}

/** Moves a step back out of anything solid, so you slide along it. */
function settle(before, to) {
  let { x, z } = to;
  for (const s of SOLID) {
    const dx = x - s.x, dz = z - s.z, far = Math.hypot(dx, dz) || 1e-6;
    if (far < s.solid) { x = s.x + dx / far * s.solid; z = s.z + dz / far * s.solid; }
  }
  const now = fromDome({ x, z }), gap = 0.3; // your shoulders
  const wasIn = fromDome(before).far < DOME.radius;
  const nearWall = wasIn ? now.far > DOME.radius - gap : now.far < DOME.radius + gap;
  if (nearWall && !inDoorway(now.az)) {
    const keep = DOME.radius + (wasIn ? -gap : gap);
    x = DOME.x + (x - DOME.x) / (now.far || 1) * keep;
    z = DOME.z + (z - DOME.z) / (now.far || 1) * keep;
  }
  const out = Math.hypot(x, z);
  return out > EDGE ? { x: x / out * EDGE, z: z / out * EDGE } : { x, z };
}

/** Points to walk through to reach a tool. Going in or out of the observatory means using the door. */
export function pathTo(at, tool) {
  const path = [], door = (far) => ({ x: DOME.x + Math.sin(DOME.door * RAD) * far, z: DOME.z - Math.cos(DOME.door * RAD) * far });
  if (inside(at) !== inside(tool)) path.push(...(inside(at) ? [door(1.6), door(4)] : [door(4), door(1.6)]));
  return [...path, { x: tool.x, z: tool.z, stop: tool.size < 0.5 ? 1.35 : 1.5 }];
}

/** One step along a path. Heads straight for the next point, and around anything solid in the way. */
walk.toward = (at, path, dt) => {
  const [next, ...rest] = path, dx = next.x - at.x, dz = next.z - at.z, far = Math.hypot(dx, dz);
  if (far < (next.stop ?? 0.25)) return rest.length ? walk.toward(at, rest, dt) : { at, path: rest };
  let ux = dx / far, uz = dz / far;
  const walls = [...SOLID, ...(inside(at) || inside(next) || path.length > 1 && far < 1.5 ? [] : [{ ...DOME, solid: DOME.radius + 0.5 }])];
  for (const s of walls) {
    const sx = s.x - at.x, sz = s.z - at.z, ahead = sx * ux + sz * uz, side = sx * uz - sz * ux, room = s.solid + 0.35;
    if (Math.hypot(s.x - next.x, s.z - next.z) < 0.3) continue; // it is what we are walking to
    if (Math.hypot(sx, sz) < s.solid - 0.01) continue; // you are in it, on the chair: settle() moves you out
    if (ahead > -0.2 && ahead < Math.min(far, room + 1.2) && Math.abs(side) < room) {
      const way = side > 0 ? -1 : 1; // pass on the nearer side
      const away = Math.hypot(sx, sz) || 1, push = Math.max(0, 1 - (away - s.solid) / 0.6);
      [ux, uz] = [(sz * way - sx * push) / away, (-sx * way - sz * push) / away]; // sideways, and out a little if too close
      const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
      break;
    }
  }
  const step = Math.min(3.6 * dt, far);
  return { at: settle(at, { x: at.x + ux * step, z: at.z + uz * step }), path };
};

export const reachable = (at, tool) => Math.hypot(at.x - tool.x, at.z - tool.z) < REACH && inside(at) === inside(tool);

/** Direction and distance from your eye to a tool. */
export function toward(eye, tool) {
  const v = [tool.x - eye.x, hill(tool.x, tool.z) + tool.y - eye.y, tool.z - eye.z], far = Math.hypot(...v);
  return { dir: v.map((c) => c / far), far };
}

/** The tool a direction points at, or null. */
export function pointedAt(eye, dir) {
  let best = null, nearest = Infinity;
  for (const tool of TOOLS) {
    const to = toward(eye, tool), cos = dir[0] * to.dir[0] + dir[1] * to.dir[1] + dir[2] * to.dir[2];
    if (inside(eye) !== inside(tool) && !(tool.id === 'big')) continue;
    // Small things get a little extra, so they are not fiddly to hit. From outside, the whole observatory counts.
    const size = tool.id === 'big' && !inside(eye) ? DOME.radius : tool.size + 0.05;
    if (Math.acos(Math.min(1, cos)) < Math.atan(size / to.far) && to.far < nearest) { best = tool; nearest = to.far; }
  }
  return best;
}

/** The reachable tool nearest to where you are looking. */
export function atHand(at, az) {
  let best = null, least = 75;
  for (const tool of TOOLS) {
    const off = turn(Math.atan2(tool.x - at.x, -(tool.z - at.z)) / RAD, az);
    if (reachable(at, tool) && off < least) { best = tool; least = off; }
  }
  return best;
}

/** Whether the observatory hides a direction. `slitAz` is the way its slit faces. */
export function blocked(eye, [dx, dy, dz], slitAz) {
  const x = eye.x - DOME.x, z = eye.z - DOME.z, floor = hill(DOME.x, DOME.z), top = floor + DOME.wall, r = DOME.radius;
  const a = slitAz * RAD, hits = (A, B, C) => { const D = B * B - A * C; return D < 0 || A < 1e-9 ? [] : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A].filter((t) => t > 0.01); };
  for (const t of hits(dx * dx + dz * dz, x * dx + z * dz, x * x + z * z - r * r)) { // the wall
    const y = eye.y + dy * t, az = Math.atan2(x + dx * t, -(z + dz * t)) / RAD;
    if (y < top && y > floor - 1 && !inDoorway(az)) return true;
  }
  const y = eye.y - top;
  for (const t of hits(1, x * dx + y * dy + z * dz, x * x + y * y + z * z - r * r)) { // the dome
    const px = x + dx * t, py = y + dy * t, pz = z + dz * t;
    if (py < 0) continue;
    const ahead = px * Math.sin(a) - pz * Math.cos(a), side = px * Math.cos(a) + pz * Math.sin(a);
    if (Math.abs(side) > DOME.slit || ahead < -0.4 * r) return true;
  }
  return false;
}
