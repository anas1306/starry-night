// Keeping the view on something that moves.
//
// The obvious way is to turn a little toward the target each frame, but then
// the view always trails behind a moving target. Instead we remember how far
// off we were at the start and shrink that to nothing. Once it is zero, the
// target is dead centre, however fast time is running.

/** How far the view is from the target, turning the short way round. */
export const lagBehind = (view, target) => ({
  az: ((view.az - target.az + 540) % 360) - 180,
  alt: view.alt - target.alt,
});

export function follow(view, target, lag, dt) {
  const left = Math.exp(-dt * 5), close = Math.abs(lag.az) + Math.abs(lag.alt) < 0.01;
  const next = close ? { az: 0, alt: 0 } : { az: lag.az * left, alt: lag.alt * left };
  return { lag: next, view: { ...view, az: target.az + next.az, alt: target.alt + next.alt } };
}
