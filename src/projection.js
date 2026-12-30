// Where things land on the screen.
//
// Local directions are unit vectors [x, y, z]: x = east, y = up, z = south.
// (North is -z, so a camera that looks along -z faces north, as in Three.js.)
//
// We use a stereographic projection, not the usual 3D-game perspective one.
// It lets the view open past 120 degrees without stretching the edges, and it
// keeps shapes true, so constellations look the same anywhere on screen.

const RAD = Math.PI / 180;
export const MIN_FOV = 0.05, MAX_FOV = 150;

export function clampView({ az, alt, fov }) {
  return {
    az: ((az % 360) + 360) % 360,
    alt: Math.max(-89.9, Math.min(89.9, alt)),
    fov: Math.max(MIN_FOV, Math.min(MAX_FOV, fov)),
  };
}

/** Unit vector for a compass direction and a height above the horizon. */
export function direction(az, alt) {
  const a = az * RAD, h = alt * RAD;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

/** Rows are the camera's right, up and backward axes, in local coordinates. */
export function viewMatrix({ az, alt }) {
  const f = direction(az, alt), a = az * RAD;
  const r = [Math.cos(a), 0, Math.sin(a)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return [...r, ...u, -f[0], -f[1], -f[2]];
}

/** Pixels per unit on the projection plane. `fov` spans the shorter side. */
export function pixelScale(fov, width, height) {
  return Math.min(width, height) / 2 / (2 * Math.tan(fov * RAD / 4));
}

/** Local direction to screen pixel. `behind` is true near the blind spot opposite the view. */
export function project(d, m, fov, width, height) {
  const x = m[0] * d[0] + m[1] * d[1] + m[2] * d[2];
  const y = m[3] * d[0] + m[4] * d[1] + m[5] * d[2];
  const z = m[6] * d[0] + m[7] * d[1] + m[8] * d[2];
  const len = Math.hypot(x, y, z);
  const k = 2 / (len - z) * pixelScale(fov, width, height);
  return { x: width / 2 + x * k, y: height / 2 - y * k, behind: z / len > 0.8 };
}

/** Screen pixel to local direction: the exact reverse of project(). */
export function unproject(px, py, m, fov, width, height) {
  const s = pixelScale(fov, width, height);
  const x = (px - width / 2) / s, y = (height / 2 - py) / s;
  const r2 = x * x + y * y, k = 4 / (4 + r2);
  const v = [x * k, y * k, (r2 - 4) / (r2 + 4)];
  // m is a rotation, so its transpose undoes it.
  return [0, 1, 2].map((i) => m[i] * v[0] + m[i + 3] * v[1] + m[i + 6] * v[2]);
}
