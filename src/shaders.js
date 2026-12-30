// The programs that run on the graphics card. Each one works on a single
// point or pixel at a time, for all of them at once.

// Shared by every shader: the same projection as projection.js, in GLSL.
const COMMON = /* glsl */ `
  uniform mat3 uView;    // local axes -> camera axes
  uniform vec2 uHalf;    // half the screen, in projection units
  uniform float uRed;    // 1 when red night mode is on
  uniform float uBelow;  // 1 when we can see through the ground
  vec4 place(vec3 local) {
    vec3 v = uView * local;
    if (v.z > 0.9) return vec4(9.0, 9.0, 0.0, 1.0);  // behind us: off screen
    return vec4(v.xy * 2.0 / (1.0 - v.z) / uHalf, 0.0, 1.0);
  }
  vec3 finish(vec3 c) {
    return mix(c, vec3(dot(c, vec3(0.35, 0.45, 0.35)), 0.0, 0.0), uRed);
  }
  // How far above the horizon a direction is. Through a glass ground, the sky below mirrors the sky above.
  float height(vec3 d) { return mix(max(d.y, 0.0), abs(d.y), uBelow); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

// Runs once per pixel. vDir is worked out from the screen position, which is
// unproject() from projection.js.
const PIXEL_DIRECTION = /* glsl */ `
  varying vec2 vPlane;
  vec3 localDirection() {
    float r2 = dot(vPlane, vPlane);
    vec3 v = vec3(vPlane * 4.0, r2 - 4.0) / (r2 + 4.0);
    return v * uView;  // vector * matrix multiplies by the transpose
  }
`;

export const fullscreenVertex = COMMON + /* glsl */ `
  varying vec2 vPlane;
  void main() {
    vPlane = position.xy * uHalf;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const skyFragment = COMMON + PIXEL_DIRECTION + /* glsl */ `
  uniform mat3 uSky;            // star axes -> local axes
  uniform vec3 uZenith, uHorizon, uGlow, uSun;
  uniform float uDay, uMilky, uMoonGlow;
  uniform vec3 uMoon;
  uniform sampler2D uMilkyMap;

  void main() {
    vec3 d = localDirection();
    float up = height(d);

    // Base colour: the horizon tone fading into the zenith tone.
    vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-up * 4.5));

    // Sunrise and sunset: warm light low down, on the Sun's side.
    float towardSun = dot(d, uSun);
    float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
    c += uGlow * exp(-up * 6.0) * pow(side, 3.0);
    c += vec3(1.0, 0.9, 0.7) * uDay * (0.35 * pow(max(towardSun, 0.0), 24.0) + 0.5 * pow(max(towardSun, 0.0), 400.0));

    // Haze of light around the Moon.
    float towardMoon = max(dot(d, uMoon), 0.0);
    c += vec3(0.55, 0.62, 0.8) * uMoonGlow * (0.05 + 0.10 * pow(towardMoon, 6.0) + 0.35 * pow(towardMoon, 250.0));

    // Milky Way, from the map that milkyBakeFragment made at the start.
    if (uMilky > 0.01) {
      vec3 s = d * uSky;  // back to star axes
      vec2 uv = vec2(atan(s.y, s.x) / 6.2831853, 0.5 + asin(clamp(s.z, -1.0, 1.0)) / 3.14159265);
      float m = texture2D(uMilkyMap, uv).r;
      if (m > 0.004) {
        vec3 tint = mix(vec3(0.42, 0.47, 0.66), vec3(0.86, 0.74, 0.66), smoothstep(0.1, 0.75, m));
        c += tint * pow(m, 1.1) * 0.7 * uMilky * smoothstep(0.0, 0.35, up + 0.03);
      }
    }
    // One step of noise hides the bands that smooth dark gradients show.
    c += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
    gl_FragColor = vec4(finish(c), 1.0);
  }
`;

// Runs once, at the start: adds fine cloud texture to the real Milky Way map.
// Doing this for every pixel of every frame cost more than drawing the stars.
export const milkyBakeFragment = /* glsl */ `
  uniform sampler2D uRaw;
  varying vec2 vPlane;
  // Turns each layer of noise a different way, so their grids never line up.
  const mat3 TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 e = vec2(0.0, 1.0);
    return mix(
      mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y),
      mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), f.x), f.y), f.z);
  }

  void main() {
    float ra = vPlane.x * 6.2831853, dec = (vPlane.y - 0.5) * 3.14159265;
    vec3 s = vec3(cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec));
    float n = noise(TURN * s * 14.0) * 0.4 + noise(TURN * TURN * s * 37.0) * 0.32 + noise(TURN * TURN * TURN * s * 90.0) * 0.28;
    gl_FragColor = vec4(vec3(texture2D(uRaw, vPlane).r * (0.3 + 1.4 * n)), 1.0);
  }
`;
export const milkyBakeVertex = /* glsl */ `
  varying vec2 vPlane;
  void main() { vPlane = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const groundFragment = COMMON + PIXEL_DIRECTION + /* glsl */ `
  uniform sampler2D uSkyline;   // red: far hills, green: near trees
  uniform vec3 uFar, uNear, uDeep;
  uniform float uPixel, uOpacity;
  void main() {
    vec3 d = localDirection();
    float alt = asin(clamp(d.y, -1.0, 1.0));
    if (alt > 0.15) discard;
    vec2 h = texture2D(uSkyline, vec2(atan(d.x, -d.z) / 6.2831853, 0.5)).rg * 0.1396;  // 8 degrees
    float hill = smoothstep(uPixel, -uPixel, alt - h.r);
    float tree = smoothstep(uPixel, -uPixel, alt - h.g);
    vec3 near = mix(uNear, uDeep, smoothstep(0.0, -0.7, alt));
    vec3 c = mix(uFar, near, tree) + (hash(gl_FragCoord.xy) - 0.5) / 200.0;
    gl_FragColor = vec4(finish(c), max(hill, tree) * uOpacity);
  }
`;

export const starVertex = COMMON + /* glsl */ `
  uniform mat3 uSky;
  uniform float uLimit, uTime, uDpr, uTwinkle, uSize, uTint;
  attribute vec3 aColor;
  attribute float aMag;
  varying vec3 vColor;
  varying float vCore;
  void main() {
    vec3 d = normalize(uSky * position);
    gl_Position = place(d);
    // Air dims stars near the horizon, because we look through more of it.
    float up = height(d);
    float airmass = 1.0 / (up + 0.025 * exp(-11.0 * up));
    float margin = uLimit - aMag - 0.16 * (min(airmass, 25.0) - 1.0);
    if (margin <= 0.0) {
      gl_Position = vec4(9.0, 9.0, 0.0, 1.0);
      gl_PointSize = 1.0;
      return;
    }
    float phase = fract(position.x * 437.1 + position.y * 911.7) * 6.283;
    float shake = uTwinkle * 0.05 * min(airmass, 5.0);
    float flicker = 1.0 + shake * sin(uTime * (5.0 + phase) + phase) * sin(uTime * 3.1 + phase * 2.0);
    float radius = (0.68 + 0.44 * pow(margin, 1.14)) * uSize * flicker;
    vColor = max(mix(vec3(1.0), aColor, 0.85 * uTint), 0.0) * smoothstep(0.0, 1.6, margin) * flicker;
    gl_PointSize = radius * 7.0 * uDpr;
    // Bright stars get most of their size as glow, not as a bigger disc.
    vCore = mix(1.0, 0.62, smoothstep(2.0, 7.0, margin));
  }
`;

export const starFragment = COMMON + /* glsl */ `
  varying vec3 vColor;
  varying float vCore;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 7.0;  // 1.0 is the star's radius
    float core = exp(-r * r * 1.6 / (vCore * vCore));
    float glow = 0.10 * exp(-r * 1.3) * smoothstep(3.5, 2.0, r);
    vec3 c = vColor * (core + glow) + vec3(core * core * 0.35) * vColor.g;
    gl_FragColor = vec4(finish(c), 1.0);
  }
`;

export const lineVertex = COMMON + /* glsl */ `
  uniform mat3 uSky;
  varying float vHidden;
  void main() {
    gl_Position = place(uSky * position);
    // A line with one end behind us would streak across the screen.
    vHidden = gl_Position.x > 8.0 ? 1.0 : 0.0;
  }
`;

export const lineFragment = COMMON + /* glsl */ `
  uniform float uStrength;
  uniform vec3 uInk;
  varying float vHidden;
  void main() {
    if (vHidden > 0.0) discard;
    gl_FragColor = vec4(finish(uInk * uStrength), 1.0);
  }
`;

// The Sun and Moon: real discs, lit from the right side.
export const discVertex = COMMON + /* glsl */ `
  uniform vec3 uAt;
  uniform float uRadius, uDpr;
  void main() {
    gl_Position = place(uAt);
    gl_PointSize = uRadius * 2.0 * uDpr * 1.1;
  }
`;

export const discFragment = COMMON + /* glsl */ `
  uniform vec3 uLight;   // direction to the Sun, in (right, up, toward us)
  uniform float uIsSun, uRadius, uDpr, uDusk;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.2;
    p.y = -p.y;
    float r = length(p);
    float edge = 1.0 / (uRadius * uDpr);
    float inside = smoothstep(1.0 + edge, 1.0 - edge, r);
    if (inside <= 0.0) discard;
    vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
    float lit = smoothstep(-0.02, 0.10, dot(normal, uLight));
    // Dark plains, placed roughly. This is a drawing, not a lunar map.
    float seas = smoothstep(0.42, 0.18, length(p - vec2(-0.32, 0.30)))
               + smoothstep(0.34, 0.14, length(p - vec2(0.22, 0.34)))
               + smoothstep(0.30, 0.12, length(p - vec2(0.45, 0.08)))
               + smoothstep(0.46, 0.16, length(p - vec2(-0.52, -0.05)));
    vec3 moon = vec3(0.97, 0.95, 0.90) * (1.0 - 0.24 * min(seas, 1.0)) * (0.82 + 0.18 * normal.z);
    vec3 dark = vec3(0.075, 0.085, 0.12);  // earthshine
    vec3 c = mix(mix(dark, moon, lit), vec3(1.0, 0.97, 0.86), uIsSun);
    // From dusk on, the unlit part is lost in the brighter sky.
    float alpha = inside * mix(max(lit * (1.0 - 0.15 * uDusk), 0.4 * (1.0 - uDusk)), 1.0, uIsSun);
    gl_FragColor = vec4(finish(c), alpha);
  }
`;
