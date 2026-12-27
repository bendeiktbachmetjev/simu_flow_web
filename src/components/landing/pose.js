// Where a 3D object stands on the page. One matrix drives both the WebGL phone
// and the live HTML screen on top of it, so the two never drift apart.

export const REST = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
export const POSE_KEYS = Object.keys(REST);

/** Column-major 4x4: move, then turn (y, x, z), then scale. Y points up. */
export function poseMatrix({ x, y, z, rx, ry, rz }, s) {
  const [a, b] = [Math.cos(ry), Math.sin(ry)];
  const [c, d] = [Math.cos(rx), Math.sin(rx)];
  const [e, f] = [Math.cos(rz), Math.sin(rz)];
  return [
    s * (a * e + b * d * f), s * (c * f), s * (a * d * f - b * e), 0,
    s * (b * d * e - a * f), s * (c * e), s * (b * f + a * d * e), 0,
    s * (b * c), s * -d, s * (a * c), 0,
    x, y, z, 1,
  ];
}

/** The same matrix for CSS, where y points down. */
export function cssMatrix(m) {
  const flipped = m.map((v, i) => ([1, 4, 6, 9, 13].includes(i) ? -v : v));
  return `matrix3d(${flipped.map((v) => v.toFixed(5)).join(',')})`;
}

/** Moves `value` towards `target` like a spring; both are pose objects. */
export function springStep(value, speed, target, dt, stiffness = 70, damping = 15) {
  for (const k of POSE_KEYS) {
    speed[k] += ((target[k] - value[k]) * stiffness - speed[k] * damping) * dt;
    value[k] += speed[k] * dt;
  }
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
