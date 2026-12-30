// Draws the sky with Three.js. It is told what to show by main.js and holds
// no app state: draw() takes everything it needs and paints one frame.

import * as THREE from '../vendor/three.module.js';
import { Body, MakeTime, RotationAxis } from '../vendor/astronomy.js';
import { applyMatrix, starColor } from './astro.js';
import { domeGeometry, groundGeometry, mountGeometry, sceneryGeometry, tubeGeometry } from './field.js';
import { drawMoonMap } from './moonmap.js';
import { planetRadius, SMALLEST } from './planets.js';
import { pixelScale } from './projection.js';
import * as shader from './shaders.js';
import { DOME, hill, TOOLS } from './walk.js';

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

/** A ring around an axis, `height` degrees from its middle, as short line segments. */
function ring(height, steps = 120) {
  const out = [], h = height * Math.PI / 180;
  const at = (i) => { const a = i / steps * 2 * Math.PI; return [Math.cos(a) * Math.cos(h), Math.sin(a) * Math.cos(h), Math.sin(h)]; };
  for (let i = 0; i < steps; i++) out.push(...at(i), ...at(i + 1));
  return out;
}

/** Lines of equal height every 10 degrees, and `spokes` lines from pole to pole. The axis is z. */
function grid(spokes) {
  const out = [];
  for (let h = -80; h <= 80; h += 10) out.push(...ring(h));
  for (let s = 0; s < spokes; s++) {
    const a = s / spokes * 2 * Math.PI;
    const at = (h) => [Math.cos(a) * Math.cos(h * Math.PI / 180), Math.sin(a) * Math.cos(h * Math.PI / 180), Math.sin(h * Math.PI / 180)];
    for (let h = -80; h < 80; h += 4) out.push(...at(h), ...at(h + 4));
  }
  return out;
}

export function createSky(canvas, { stars, constellations, milkyWayUrl, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // our colours are already screen colours
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  // No mipmaps on this map: they would draw a seam where it wraps.
  const milky = new THREE.WebGLRenderTarget(4096, 2048, { wrapS: THREE.RepeatWrapping, depthBuffer: false });
  const bake = (raw) => {
    raw.wrapS = THREE.RepeatWrapping;
    raw.minFilter = THREE.LinearFilter;
    raw.generateMipmaps = false;
    const once = new THREE.Scene();
    once.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: shader.milkyBakeVertex, fragmentShader: shader.milkyBakeFragment, uniforms: { uRaw: { value: raw } } })));
    once.children[0].frustumCulled = false;
    renderer.setRenderTarget(milky);
    renderer.render(once, camera);
    renderer.setRenderTarget(null);
    onReady?.();
  };
  new THREE.TextureLoader().load(milkyWayUrl, bake);

  const moonMap = new THREE.CanvasTexture(drawMoonMap());
  moonMap.generateMipmaps = false;
  moonMap.minFilter = THREE.LinearFilter;

  // One object per uniform, shared by every shader that names it.
  const u = Object.fromEntries(Object.entries({
    uView: new THREE.Matrix3(), uSky: new THREE.Matrix3(), uHalf: new THREE.Vector2(), uRed: 0,
    uZenith: new THREE.Vector3(), uHorizon: new THREE.Vector3(), uGlow: new THREE.Vector3(),
    uSun: new THREE.Vector3(), uMoon: new THREE.Vector3(), uDay: 0, uDusk: 0, uMilky: 0, uMoonGlow: 0, uMilkyMap: milky.texture,
    uSkyline: skyline(), uFar: new THREE.Vector3(), uNear: new THREE.Vector3(), uDeep: new THREE.Vector3(),
    uPixel: 0, uOpacity: 1, uLimit: 0, uTime: 0, uDpr: 1, uTwinkle: 1, uSize: 1, uStrength: 0, uBelow: 0, uTint: 1, uInk: new THREE.Vector3(0.56, 0.62, 0.86),
    uEye: new THREE.Vector3(), uModel: new THREE.Matrix4(), uIsGround: 0, uLamp: new THREE.Vector3(), uLampOn: 1,
    uMoonAxes: new THREE.Matrix3(), uMoonMap: moonMap,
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

  const drawn = (list, ink, strength, own = {}) => add(THREE.LineSegments, points(list), shader.lineVertex, shader.lineFragment, glow, {
    uInk: { value: new THREE.Vector3(...ink) }, uStrength: { value: strength }, ...own,
  });
  const radec = drawn([...grid(24), ...ring(0)], [0.35, 0.55, 0.85], 0.24);
  // The same grid stood upright: its axis, z, becomes "up".
  const altaz = drawn([...grid(24), ...ring(0)], [0.45, 0.75, 0.55], 0.24, { uSky: { value: new THREE.Matrix3().set(1, 0, 0, 0, 0, 1, 0, -1, 0) } });
  // The Sun's path is the sky's equator tipped by the Earth's tilt, 23.44 degrees.
  const tilt = 23.4393 * Math.PI / 180, flat = ring(0), path = [];
  for (let i = 0; i < flat.length; i += 3) path.push(flat[i], flat[i + 1] * Math.cos(tilt), flat[i + 1] * Math.sin(tilt));
  const ecliptic = drawn(path, [1, 0.75, 0.4], 0.5);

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
  const planetSize = { value: 1.15 };
  const planets = add(THREE.Points, planetGeometry, shader.starVertex, shader.starFragment, glow, {
    uSky: { value: new THREE.Matrix3().set(...IDENTITY) }, uTwinkle: { value: 0 }, uSize: planetSize,
  });

  const disc = (isSun) => add(THREE.Mesh, screen, shader.discVertex, shader.discFragment, {}, {
    uAt: { value: new THREE.Vector3() }, uRadius: { value: 1 }, uLight: { value: new THREE.Vector3(0, 0, 1) }, uIsSun: { value: isSun },
  });
  const sunDisc = disc(1), moonDisc = disc(0);
  const ground = add(THREE.Mesh, screen, shader.fullscreenVertex, shader.groundFragment);

  // The field. Unlike the sky, near things must cover far ones, so these test depth.
  const solid = { depthTest: true, depthWrite: true, side: THREE.DoubleSide }, field = [];
  const stand = (geometry, own = {}) => {
    const mesh = add(THREE.Mesh, geometry, shader.fieldVertex, shader.fieldFragment, solid, own);
    field.push(mesh);
    return mesh;
  };
  const moving = (geometry) => { const uModel = { value: new THREE.Matrix4() }; stand(geometry, { uModel }); return uModel.value; };
  stand(groundGeometry(), { uIsGround: { value: 1 } });
  stand(sceneryGeometry());
  const dome = moving(domeGeometry()), tube = tubeGeometry();
  const scopes = [[TOOLS.find((t) => t.id === 'scope'), 1, true], [TOOLS.find((t) => t.id === 'big'), 1.7, false]].map(([tool, size, legs]) => ({
    at: new THREE.Vector3(tool.x, hill(tool.x, tool.z) + tool.y + (legs ? 0.1 : 0.15), tool.z), size, tube: moving(tube), mount: moving(mountGeometry(legs)),
  }));
  const lantern = TOOLS.find((t) => t.id === 'lantern');
  u.uLamp.value.set(lantern.x, hill(lantern.x, lantern.z) + lantern.y - 0.04, lantern.z);
  const bulb = new THREE.SphereGeometry(0.045, 12, 8);
  bulb.translate(...u.uLamp.value.toArray());
  bulb.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(bulb.attributes.position.count * 3).map((_, i) => [2, 1, 1][i % 3]), 3));
  stand(bulb);

  /** Stands you at `eye` and turns the telescopes and dome toward `aim`, a local direction. */
  const placeField = ({ eye, aim, lamp }) => {
    u.uEye.value.set(...eye);
    u.uLampOn.value = lamp ? 1 : 0;
    const yaw = Math.atan2(-aim[0], -aim[2]), pitch = Math.asin(aim[1]);
    dome.makeRotationY(yaw).setPosition(DOME.x, hill(DOME.x, DOME.z) + DOME.wall, DOME.z);
    for (const s of scopes) {
      const grow = new THREE.Vector3(s.size, s.size, s.size);
      s.tube.compose(s.at, new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')), grow);
      s.mount.compose(s.at, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), grow);
    }
  };

  let width = 1, height = 1, moonTime = NaN, moonOwn = null;
  return {
    resize(w, h, dpr) {
      width = w; height = h;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      u.uDpr.value = dpr;
    },

    /** Paints one frame. `naked` is the faintest star visible without zoom. */
    draw({ skyMatrix: sky, view, matrix, bodies, limit, naked, show, seconds, twinkle, land, tune, field: spot, date }) {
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
      u.uSize.value = Math.min(1.25, 0.62 + Math.min(width, height) / 1700) * tune.size;
      planetSize.value = u.uSize.value * 1.15;
      u.uTint.value = tune.tint;
      u.uBelow.value = Math.max(0, Math.min(1, (1 - land) / 0.7));

      const sunAlt = show.daylight ? sun.alt : -90; // switched off: as dark as it ever gets
      const [zenith, horizon, sunset] = palette(sunAlt);
      const day = Math.max(0, Math.min(1, (sunAlt + 4) / 10));
      const moonUp = Math.max(0, Math.min(1, moon.alt / 12)) * moon.lit ** 1.5 * (1 - day) * (show.daylight ? 1 : 0);
      u.uZenith.value.set(...zenith);
      u.uHorizon.value.set(...horizon);
      u.uGlow.value.set(...sunset);
      u.uSun.value.set(...sun.dir);
      u.uMoon.value.set(...moon.dir);
      u.uDay.value = day;
      u.uDusk.value = Math.max(0, Math.min(1, (sunAlt + 14) / 7));
      u.uMoonGlow.value = moonUp;
      const dark = Math.max(0, Math.min(1, (naked - 4.4) / 2));
      u.uMilky.value = show.milky ? dark : 0;

      // Land is the horizon colour, much darker, with a hint of green by day.
      const soil = (k, green) => horizon.map((v, i) => v * k + [0.10, 0.15, 0.07][i] * green * day + 0.03 * moonUp);
      u.uFar.value.set(...soil(0.55, 0.3));
      u.uNear.value.set(...soil(0.22, 0.6));
      u.uDeep.value.set(...soil(0.12, 0.7));
      ground.visible = land > 0;
      u.uOpacity.value = land;

      lines.visible = show.lines;
      radec.visible = show.radec;
      altaz.visible = show.altaz;
      ecliptic.visible = show.ecliptic;
      planets.visible = sunDisc.visible = moonDisc.visible = show.planets;
      u.uStrength.value = 0.34 * Math.max(0, Math.min(1, naked / 4)); // no lines without stars

      const at = planetGeometry.attributes.position, mags = planetGeometry.attributes.aMag;
      planetNames.forEach((name, i) => {
        const b = bodies.find((x) => x.name === name);
        at.setXYZ(i, ...b.dir);
        mags.setX(i, planetRadius(b, scale) > SMALLEST ? 99 : b.mag); // close up, planets.js draws a disc instead
      });
      at.needsUpdate = mags.needsUpdate = true;

      // At wide angles the true discs would be a few pixels, so keep a minimum.
      const discRadius = (b) => Math.max(b.radius * Math.PI / 180 * scale, 9);
      sunDisc.material.uniforms.uAt.value.set(...sun.dir);
      sunDisc.material.uniforms.uRadius.value = discRadius(sun) * 1.05;
      moonDisc.material.uniforms.uAt.value.set(...moon.dir);
      moonDisc.material.uniforms.uRadius.value = discRadius(moon);
      const face = screenAxes(moon.dir, matrix);
      moonDisc.material.uniforms.uLight.value.set(...moonLight(sun, moon, face));
      if (!(Math.abs(date - moonTime) < 60000)) { moonOwn = moonAxes(date); moonTime = +date; }
      u.uMoonAxes.value.set(...moonOwn.flatMap((axis) => face(applyMatrix(sky, axis))));

      for (const mesh of field) mesh.visible = Boolean(spot) && land > 0;
      if (spot) placeField(spot);

      renderer.render(scene, camera);
    },
  };
}

/** Turns local directions into (right, up, toward us) as they look on the screen around one point of the sky. */
function screenAxes(dir, m) {
  const toView = new THREE.Matrix3().set(...m), at = new THREE.Vector3(...dir).applyMatrix3(toView);
  // Screen "right" and "up" there: small steps across the projection.
  const back = (x, y) => {
    const r2 = x * x + y * y;
    return new THREE.Vector3(4 * x, 4 * y, r2 - 4).divideScalar(r2 + 4);
  };
  const x = 2 * at.x / (1 - at.z), y = 2 * at.y / (1 - at.z), e = 1e-3;
  const right = back(x + e, y).sub(at).normalize(), up = back(x, y + e).sub(at).normalize();
  return (local) => { const v = new THREE.Vector3(...local).applyMatrix3(toView); return [v.dot(right), v.dot(up), -v.dot(at)]; };
}

/** Which way sunlight falls on the Moon, seen from here. */
function moonLight(sun, moon, face) {
  // Use real distances: the Sun is about 390 times farther than the Moon.
  const way = sun.dir.map((v, i) => v * sun.au - moon.dir[i] * moon.au), n = Math.hypot(...way);
  return face(way.map((v) => v / n));
}

/**
 * The Moon's own axes, in star axes: east, north, and the middle of its near
 * side. It keeps one face to us but rocks a little, which is libration.
 */
function moonAxes(date) {
  const time = MakeTime(date), { north, spin } = RotationAxis(Body.Moon, time);
  const pole = new THREE.Vector3(north.x, north.y, north.z).normalize();
  // Where the pole's own equator crosses the sky's equator, then round by the spin angle.
  const node = new THREE.Vector3(0, 0, 1).cross(pole).normalize(), across = pole.clone().cross(node), a = spin * Math.PI / 180;
  const middle = node.multiplyScalar(Math.cos(a)).add(across.multiplyScalar(Math.sin(a))), east = pole.clone().cross(middle);
  return [east.toArray(), pole.toArray(), middle.toArray()];
}
