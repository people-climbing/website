import { prefersReducedMotion } from "@/hooks/useBrowserState";

/**
 * Shared trackpad / discrete mouse-wheel step accumulator.
 * Converts continuous trackpad gestures (with inertia tails) and discrete wheel
 * clicks into crisp +1 / -1 step callbacks while preserving browser pinch-zoom.
 */
export function createWheelStepController({
  threshold = 30,
  lockMs = 260,
  resetGapMs = 150,
  allowBothAxes = false,
  unlockOnReverse = true,
  getPageSize = null,
  onStep,
}) {
  let accum = 0;
  let lastDir = 0;
  let lastTime = 0;
  let lastAbsDelta = 0;
  let gestureLocked = false;
  let lockedUntil = 0;

  const reset = () => {
    accum = 0;
    lastDir = 0;
    lastTime = 0;
    lastAbsDelta = 0;
    gestureLocked = false;
    lockedUntil = 0;
  };

  const handleWheel = (event) => {
    if (event.ctrlKey) return;

    let delta = allowBothAxes
      ? Math.abs(event.deltaY) >= Math.abs(event.deltaX)
        ? event.deltaY
        : event.deltaX
      : event.deltaY;

    if (event.deltaMode === 1) {
      delta *= 32;
    } else if (event.deltaMode === 2) {
      const pageSize =
        typeof getPageSize === "function"
          ? getPageSize()
          : typeof window !== "undefined"
            ? window.innerHeight
            : 600;
      delta *= pageSize || 600;
    }

    if (delta === 0) return;

    event.preventDefault();

    const now = performance.now();
    const dir = delta > 0 ? 1 : -1;
    const absDelta = Math.abs(delta);
    const gap = now - lastTime;

    if (unlockOnReverse && lastDir !== 0 && dir !== lastDir) {
      accum = 0;
      gestureLocked = false;
      lockedUntil = 0;
    }

    if (gap > resetGapMs) {
      accum = 0;
    }

    if (gestureLocked) {
      const isFreshSwipe = gap > 140 || absDelta > lastAbsDelta * 1.4 + 5;
      const isRapidDiscreteClick =
        absDelta >= 48 &&
        gap >= 80 &&
        (gap >= 140 || absDelta >= lastAbsDelta * 0.9);
      const isDiscreteNotch = now >= lockedUntil && absDelta >= 60;

      if (
        isRapidDiscreteClick ||
        (now >= lockedUntil && (isFreshSwipe || isDiscreteNotch))
      ) {
        gestureLocked = false;
        accum = 0;
      }
    }

    lastTime = now;
    lastDir = dir;
    lastAbsDelta = absDelta;

    if (gestureLocked) return;

    accum += delta;
    if (Math.abs(accum) < threshold) return;

    const stepDir = accum > 0 ? 1 : -1;
    accum = 0;
    gestureLocked = true;
    lockedUntil = now + lockMs;
    onStep?.(stepDir);
  };

  return { handleWheel, reset };
}

/**
 * Shared 1D damped-spring animator driven by requestAnimationFrame.
 * Respects `prefers-reduced-motion` by snapping directly to the target.
 */
export function createSpring1D({
  stiffness = 100,
  damping = 20,
  maxDt = 0.05,
  minDt = 0,
  posPrecision = 0.001,
  velPrecision = 0.001,
  initial = 0,
  getBounds = null,
  onUpdate,
}) {
  let pos = initial;
  let target = initial;
  let vel = 0;
  let rafId = null;
  let lastTime = 0;
  let running = false;

  const clampValue = (value, bounds) => {
    if (!bounds) return value;
    return Math.max(bounds.min, Math.min(bounds.max, value));
  };

  const stop = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    running = false;
    vel = 0;
  };

  const start = () => {
    if (running) return;

    if (prefersReducedMotion()) {
      const bounds = getBounds?.() || null;
      target = clampValue(target, bounds);
      pos = target;
      vel = 0;
      onUpdate?.(pos);
      return;
    }

    running = true;
    lastTime = performance.now();

    const tick = (now) => {
      const rawDt = (now - lastTime) / 1000;
      const dt = Math.min(maxDt, Math.max(minDt, rawDt));
      lastTime = now;

      const bounds = getBounds?.() || null;
      if (bounds) {
        target = clampValue(target, bounds);
      }

      const displacement = target - pos;
      const accel = displacement * stiffness - vel * damping;
      vel += accel * dt;
      pos += vel * dt;

      if (bounds) {
        if (pos < bounds.min) {
          pos = bounds.min;
          if (vel < 0) vel = 0;
        } else if (pos > bounds.max) {
          pos = bounds.max;
          if (vel > 0) vel = 0;
        }
      }

      if (
        Math.abs(target - pos) < posPrecision &&
        Math.abs(vel) < velPrecision
      ) {
        pos = target;
        vel = 0;
        running = false;
        rafId = null;
        onUpdate?.(pos);
        return;
      }

      onUpdate?.(pos);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  };

  return {
    getPosition: () => pos,
    getTarget: () => target,
    isRunning: () => running,
    setImmediate: (value) => {
      stop();
      pos = value;
      target = value;
    },
    syncPosition: (value) => {
      pos = value;
      vel = 0;
    },
    setTarget: (nextTarget) => {
      target = nextTarget;
      start();
    },
    advanceTarget: (delta) => {
      target += delta;
      start();
    },
    stop,
  };
}
