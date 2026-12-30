// Shooting stars for a meteor shower: where each one starts and which way it
// goes. labels.js draws them.

const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * One meteor's path. All of a shower's meteors travel side by side, so
 * perspective makes them seem to spread from one point, the radiant, like
 * snow in headlights. `start` is any direction; returns points along the path.
 */
export function meteorPath(start, radiant, length) {
  const c = dot(start, radiant), s = Math.sqrt(1 - c * c);
  if (s < 0.05) return null; // coming straight at us: a dot, not a streak
  // The direction of travel at `start`: directly away from the radiant.
  const away = start.map((v, i) => (v * c - radiant[i]) / s);
  const at = (angle) => unit(start.map((v, i) => v * Math.cos(angle) + away[i] * Math.sin(angle)));
  // Near the radiant they come toward us, so they look shorter.
  const reach = length * s;
  return [0, 0.25, 0.5, 0.75, 1].map((f) => at(reach * f));
}

export function createMeteors(random = Math.random) {
  let live = [];
  return {
    /** `perSecond` is how many to start each second, on average. `aim` gives a random spot in view. */
    step(dt, perSecond, radiant, aim) {
      for (const m of live) m.age += dt / m.life;
      live = live.filter((m) => m.age < 1);
      if (radiant && live.length < 12 && random() < 1 - Math.exp(-perSecond * dt)) {
        const start = aim();
        const path = start[1] > 0.1 && meteorPath(start, radiant, 0.12 + random() * 0.3);
        if (path) live.push({ path, age: 0, life: 0.35 + random() * 0.5, bright: 0.35 + 0.65 * random() ** 2 });
      }
      return live;
    },
  };
}
