// Draws the sky with Three.js. It is told what to show by main.js and holds
// no app state: draw() takes everything it needs and paints one frame.

import * as THREE from '../vendor/three.module.js';
import { starColor } from './astro.js';
import { pixelScale } from './projection.js';
import * as shader from './shaders.js';

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// Sky colours by the Sun's altitude: overhead, near the horizon, sunset glow.
const PALETTE = [
  [-18, '#04050e', '#0c1022', '#000000'],
  [-12, '#070b1d', '#151d3a', '#100a10'],
  [-7, '#0f1c42', '#33406b', '#5a2c2c'],
  [-3, '#1f3a72', '#6d7899', '#8a4527'],
  [2, '#3a68a6', '#a9b6c8', '#6b4420'],
  [12, '#3b78bd', '#a6c8e4', '#000000'],
  [90, '#2f6fb8', '#a3c9ea', '#000000'],
].map(([alt, ...colours]) => [alt, ...colours.map((c) => {
  const n = parseInt(c.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
})]);

function palette(sunAlt) {
  const i = Math.max(1, PALETTE.findIndex(([a]) => a >= sunAlt));
  const [a, ...from] = PALETTE[i - 1], [b, ...to] = PALETTE[i];
  const t = Math.max(0, Math.min(1, (sunAlt - a) / (b - a)));
  return from.map((c, k) => c.map((v, j) => v + (to[k][j] - v) * t));
}

/** A made-up skyline of low hills and spruce, one height for every 1/23 degree. */
function skyline() {
  const width = 8192, data = new Uint8Array(width * 4);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const near = new Float32Array(width);
  const wave = (i, ...terms) => terms.reduce((s, [n, size, shift]) => s + size * Math.sin(n * i / width * 2 * Math.PI + shift), 0);
  for (let i = 0; i < width; i++) near[i] = 0.35 + wave(i, [3, 0.25, 1], [7, 0.15, 4], [90, 0.03, 0]);
  for (let n = 0; n < 620; n++) {
    const at = random() * width;
    // Trees gather into woods, with open shore between them.
    if (wave(at, [2, 1, 0.4], [5, 0.7, 2], [11, 0.4, 1]) < random() * 0.7) continue;
    const tall = 1.3 + random() * random() * 3.4, half = tall * (3 + random() * 1.5);
    for (let i = -Math.ceil(half); i <= half; i++) {
      const x = (Math.floor(at) + i + width) % width;
      const slope = 1 - Math.abs(i) / half;
      const branches = 0.12 * tall * Math.abs(((slope * 6) % 1) - 0.5) * (slope < 0.9 ? 1 : 0);
      near[x] = Math.max(near[x], 0.3 + tall * slope - branches);
    }
  }
  for (let i = 0; i < width; i++) {
    const far = 1.0 + wave(i, [2, 0.5, 2], [5, 0.3, 0], [13, 0.12, 3], [31, 0.05, 1]);
    data[4 * i] = Math.max(0, far) / 8 * 255;
    data[4 * i + 1] = Math.max(0, Math.min(8, near[i])) / 8 * 255;
    data[4 * i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, width, 1);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Splits each constellation line into short steps so it follows the sky's curve. */
function linePoints(constellations) {
  const out = [];
  const unit = ([ra, dec]) => {
    const a = ra * Math.PI / 180, d = dec * Math.PI / 180;
    return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
  };
  const gap = 0.012; // stop just short of each star
  for (const { lines } of constellations) {
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const a = unit(line[i - 1]), b = unit(line[i]), angle = a.angleTo(b);
        if (angle < gap * 3) continue;
        const steps = Math.ceil(angle / 0.05);
        const at = (s) => a.clone().lerp(b, gap / angle + (1 - 2 * gap / angle) * s / steps).normalize();
        for (let s = 0; s < steps; s++) out.push(...at(s).toArray(), ...at(s + 1).toArray());
      }
    }
  }
  return new Float32Array(out);
}

export function createSky(canvas, { stars, constellations, milkyWayUrl, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // our colours are already screen colours
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const milkyMap = new THREE.TextureLoader().load(milkyWayUrl, onReady);
  milkyMap.wrapS = THREE.RepeatWrapping;
  milkyMap.minFilter = THREE.LinearFilter; // no mipmaps: they would draw a seam where the map wraps
  milkyMap.generateMipmaps = false;

  // One object per uniform, shared by every shader that names it.
  const u = Object.fromEntries(Object.entries({
    uView: new THREE.Matrix3(), uSky: new THREE.Matrix3(), uHalf: new THREE.Vector2(), uRed: 0,
    uZenith: new THREE.Vector3(), uHorizon: new THREE.Vector3(), uGlow: new THREE.Vector3(),
    uSun: new THREE.Vector3(), uMoon: new THREE.Vector3(), uDay: 0, uDusk: 0, uMilky: 0, uMoonGlow: 0, uMilkyMap: milkyMap,
    uSkyline: skyline(), uFar: new THREE.Vector3(), uNear: new THREE.Vector3(), uDeep: new THREE.Vector3(),
    uPixel: 0, uOpacity: 1, uLimit: 0, uTime: 0, uDpr: 1, uTwinkle: 1, uSize: 1, uStrength: 0,
  }).map(([k, value]) => [k, { value }]));

  const add = (Type, geometry, vertexShader, fragmentShader, options = {}, own = {}) => {
    const material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { ...u, ...own }, depthTest: false, depthWrite: false, transparent: true, ...options,
    });
    const object = new Type(geometry, material);
    object.frustumCulled = false; // our own projection decides what is on screen
    object.renderOrder = scene.children.length; // painted in the order added
    scene.add(object);
    return object;
  };
  const glow = { blending: THREE.AdditiveBlending };
  const points = (position, Type = Float32Array) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Type(position), 3, Type === Int16Array));
    return g;
  };

  const screen = new THREE.PlaneGeometry(2, 2);
  add(THREE.Mesh, screen, shader.fullscreenVertex, shader.skyFragment);
  const lines = add(THREE.LineSegments, points(linePoints(constellations)), shader.lineVertex, shader.lineFragment, glow);

  const starGeometry = points(stars.pos, Int16Array);
  const colours = new Float32Array(stars.count * 3);
  for (let i = 0; i < stars.count; i++) colours.set(starColor(stars.bv(i)), 3 * i);
  starGeometry.setAttribute('aColor', new THREE.BufferAttribute(colours, 3));
  starGeometry.setAttribute('aMag', new THREE.BufferAttribute(stars.mag, 1));
  add(THREE.Points, starGeometry, shader.starVertex, shader.starFragment, glow);

  // Planets use the star shader too, but their positions are already local.
  const TINT = { Mercury: [1, 0.9, 0.8], Venus: [1, 0.97, 0.88], Mars: [1, 0.62, 0.42], Jupiter: [1, 0.93, 0.8], Saturn: [1, 0.88, 0.66], Uranus: [0.7, 0.95, 1], Neptune: [0.6, 0.75, 1] };
  const planetNames = Object.keys(TINT);
  const planetGeometry = points(new Array(planetNames.length * 3).fill(0));
  planetGeometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(Object.values(TINT).flat()), 3));
  planetGeometry.setAttribute('aMag', new THREE.BufferAttribute(new Float32Array(planetNames.length), 1));
  add(THREE.Points, planetGeometry, shader.starVertex, shader.starFragment, glow, {
    uSky: { value: new THREE.Matrix3().set(...IDENTITY) }, uTwinkle: { value: 0 }, uSize: { value: 1.15 },
  });

  const disc = (isSun) => add(THREE.Points, points([0, 0, 0]), shader.discVertex, shader.discFragment, {}, {
    uAt: { value: new THREE.Vector3() }, uRadius: { value: 1 }, uLight: { value: new THREE.Vector3(0, 0, 1) }, uIsSun: { value: isSun },
  }).material.uniforms;
  const sunDisc = disc(1), moonDisc = disc(0);
  add(THREE.Mesh, screen, shader.fullscreenVertex, shader.groundFragment);

  let width = 1, height = 1;
  return {
    resize(w, h, dpr) {
      width = w; height = h;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      u.uDpr.value = dpr;
    },

    /** Paints one frame. `naked` is the faintest star visible without zoom. */
    draw({ skyMatrix: sky, view, matrix, bodies, limit, naked, show, seconds, twinkle }) {
      const scale = pixelScale(view.fov, width, height);
      const [sun, moon] = bodies;
      u.uView.value.set(...matrix);
      u.uSky.value.set(...sky);
      u.uHalf.value.set(width / 2 / scale, height / 2 / scale);
      u.uRed.value = show.red ? 1 : 0;
      u.uTime.value = seconds;
      u.uTwinkle.value = twinkle ? 1 : 0;
      u.uLimit.value = limit;
      u.uPixel.value = 1 / scale;
      u.uSize.value = Math.min(1.25, 0.62 + Math.min(width, height) / 1700);

      const [zenith, horizon, sunset] = palette(sun.alt);
      const day = Math.max(0, Math.min(1, (sun.alt + 4) / 10));
      const moonUp = Math.max(0, Math.min(1, moon.alt / 12)) * moon.lit ** 1.5 * (1 - day);
      u.uZenith.value.set(...zenith);
      u.uHorizon.value.set(...horizon);
      u.uGlow.value.set(...sunset);
      u.uSun.value.set(...sun.dir);
      u.uMoon.value.set(...moon.dir);
      u.uDay.value = day;
      u.uDusk.value = Math.max(0, Math.min(1, (sun.alt + 14) / 7));
      u.uMoonGlow.value = moonUp;
      const dark = Math.max(0, Math.min(1, (naked - 4.4) / 2));
      u.uMilky.value = show.milky ? dark : 0;

      // Land is the horizon colour, much darker, with a hint of green by day.
      const land = (k, green) => horizon.map((v, i) => v * k + [0.10, 0.15, 0.07][i] * green * day + 0.03 * moonUp);
      u.uFar.value.set(...land(0.55, 0.3));
      u.uNear.value.set(...land(0.22, 0.6));
      u.uDeep.value.set(...land(0.12, 0.7));
      u.uOpacity.value = show.ground ? 1 : 0;

      lines.visible = show.lines;
      u.uStrength.value = 0.34 * Math.max(0, Math.min(1, naked / 4)); // no lines without stars

      const at = planetGeometry.attributes.position, mags = planetGeometry.attributes.aMag;
      planetNames.forEach((name, i) => {
        const b = bodies.find((x) => x.name === name);
        at.setXYZ(i, ...b.dir);
        mags.setX(i, b.mag);
      });
      at.needsUpdate = mags.needsUpdate = true;

      // At wide angles the true discs would be a few pixels, so keep a minimum.
      const discRadius = (b) => Math.max(b.radius * Math.PI / 180 * scale, 9);
      sunDisc.uAt.value.set(...sun.dir);
      sunDisc.uRadius.value = discRadius(sun) * 1.05;
      moonDisc.uAt.value.set(...moon.dir);
      moonDisc.uRadius.value = discRadius(moon);
      moonDisc.uLight.value.set(...moonLight(sun, moon, matrix));

      renderer.render(scene, camera);
    },
  };
}

/** Which way sunlight falls on the Moon, in the Moon's own (right, up, toward us) frame on screen. */
function moonLight(sun, moon, m) {
  const V = (d, k = 1) => new THREE.Vector3(...d).multiplyScalar(k);
  const toView = new THREE.Matrix3().set(...m);
  const at = V(moon.dir).applyMatrix3(toView);
  // Use real distances: the Sun is about 390 times farther than the Moon.
  const light = V(sun.dir, sun.au).sub(V(moon.dir, moon.au)).applyMatrix3(toView).normalize();
  // Screen "right" and "up" at the Moon: small steps across the projection.
  const back = (x, y) => {
    const r2 = x * x + y * y;
    return new THREE.Vector3(4 * x, 4 * y, r2 - 4).divideScalar(r2 + 4);
  };
  const x = 2 * at.x / (1 - at.z), y = 2 * at.y / (1 - at.z), e = 1e-3;
  const right = back(x + e, y).sub(at).normalize(), up = back(x, y + e).sub(at).normalize();
  return [light.dot(right), light.dot(up), -light.dot(at)];
}
