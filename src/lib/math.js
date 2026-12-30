const TWO_PI = Math.PI * 2;

/**
 * Wrap any angle in radians into [-PI, PI).
 */
export function wrapAngle(angle) {
  return ((((angle + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
}
