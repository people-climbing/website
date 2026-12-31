"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import styles from "@/app/shop/page.module.css";

const CAMERA_DIST = 2.6;
const FRONT_SCALE = 1;
const SIDE_PERSPECTIVE = (CAMERA_DIST - 1) / CAMERA_DIST;
const BACK_PERSPECTIVE = (CAMERA_DIST - 1) / (CAMERA_DIST + 1);
const SPRING_STIFFNESS = 76;
const SPRING_DAMPING = 17.5;
const TRACK_SAMPLES = 72;

function mod(n, m) {
  return ((n % m) + m) % m;
}

/**
 * Compute responsive 3D-projected orbital ring parameters for a given pane size.
 * Front (theta = 0) sits large in the foreground; back (theta = PI) rises high
 * above it; left/right flanks frame the foreground cleanly inside the pane.
 */
function computeOrbitMetrics(width, height) {
  const w = Math.max(width, 320);
  const h = Math.max(height, 360);
  const heroSize = Math.min(w * 0.58, h * 0.54, 720);

  // Perspective-adjusted radii so every shirt stays cleanly inside the pane
  const rx = (w * 0.315) / SIDE_PERSPECTIVE;
  const yFront = h * 0.1;
  const yBack = -h * 0.305;
  const ry = (yFront - yBack) / (FRONT_SCALE + BACK_PERSPECTIVE);
  const centerY = yFront - ry;
  const rollY = h * 0.042;

  return { w, h, heroSize, rx, ry, centerY, rollY };
}

/**
 * Project an orbital angle `theta` (0 = front center, PI = far back) into
 * 2D screen offsets relative to the stage center, plus perspective scale/depth.
 */
function projectOrbitPoint(theta, metrics) {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta); // +1 front, -1 back
  const perspective = (CAMERA_DIST - 1) / (CAMERA_DIST - cosT);

  const x = sinT * perspective * metrics.rx;
  const y =
    metrics.centerY + perspective * (cosT * metrics.ry - sinT * metrics.rollY);

  // Normalized depth in [0, 1] (0 = far back, 1 = front)
  const depth = (cosT + 1) * 0.5;
  const opacity = 0.66 + depth * 0.34;
  const brightness = 0.72 + depth * 0.28;
  const zIndex = Math.round(depth * 40) + 10;

  return {
    x,
    y,
    scale: perspective,
    depth,
    opacity,
    brightness,
    zIndex,
  };
}

function buildOrbitTrackPath(metrics) {
  const cx = metrics.w * 0.5;
  const cy = metrics.h * 0.5;
  const parts = [];

  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const theta = (i / TRACK_SAMPLES) * Math.PI * 2;
    const pt = projectOrbitPoint(theta, metrics);
    const px = (cx + pt.x).toFixed(1);
    const py = (cy + pt.y).toFixed(1);
    parts.push(`${i === 0 ? "M" : "L"}${px},${py}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

export default function ShopSplitOrbit({
  items,
  holdAsciiByIdx,
  focusedId,
  onFocusChange,
  wheelContainerRef,
}) {
  const itemCount = items.length;
  const initialIndex = Math.max(
    0,
    items.findIndex((item) => item.id === focusedId)
  );

  const stageRef = useRef(null);
  const cardRefs = useRef([]);
  const [stageSize, setStageSize] = useState({ width: 820, height: 860 });

  // Continuous spring state kept in refs for 60/120fps DOM transform updates
  const orbitRef = useRef({
    pos: initialIndex,
    vel: 0,
    target: initialIndex,
    rafId: null,
    lastTime: 0,
  });

  const metrics = useMemo(
    () => computeOrbitMetrics(stageSize.width, stageSize.height),
    [stageSize.width, stageSize.height]
  );
  const metricsRef = useRef(metrics);

  const trackPath = useMemo(() => buildOrbitTrackPath(metrics), [metrics]);
  const activeItem =
    items.find((item) => item.id === focusedId) || items[0] || null;

  const applyTransforms = useCallback(
    (pos) => {
      if (itemCount === 0) return;
      const m = metricsRef.current;
      const stepAngle = (Math.PI * 2) / itemCount;

      for (let i = 0; i < itemCount; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;

        const theta = (i - pos) * stepAngle;
        const pt = projectOrbitPoint(theta, m);

        el.style.transform = `translate3d(calc(-50% + ${pt.x.toFixed(
          2
        )}px), calc(-50% + ${pt.y.toFixed(2)}px), 0) scale(${pt.scale.toFixed(
          4
        )})`;
        el.style.opacity = pt.opacity.toFixed(3);
        el.style.zIndex = String(pt.zIndex);
        el.style.setProperty("--orbit-brightness", pt.brightness.toFixed(3));
      }
    },
    [itemCount]
  );

  const startOrbitAnimation = useCallback(() => {
    const state = orbitRef.current;
    if (state.rafId !== null) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      state.pos = state.target;
      state.vel = 0;
      applyTransforms(state.pos);
      return;
    }

    state.lastTime = performance.now();

    const tick = (now) => {
      const dt = Math.min((now - state.lastTime) / 1000, 0.05);
      state.lastTime = now;

      const displacement = state.target - state.pos;
      const accel =
        displacement * SPRING_STIFFNESS - state.vel * SPRING_DAMPING;
      state.vel += accel * dt;
      state.pos += state.vel * dt;

      if (Math.abs(displacement) < 0.0008 && Math.abs(state.vel) < 0.0008) {
        state.pos = state.target;
        state.vel = 0;
        applyTransforms(state.pos);
        state.rafId = null;
        return;
      }

      applyTransforms(state.pos);
      state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
  }, [applyTransforms]);

  const stepOrbit = useCallback(
    (delta) => {
      if (itemCount <= 1 || delta === 0) return;
      const state = orbitRef.current;
      state.target += delta;
      const nextIdx = mod(state.target, itemCount);
      const nextItem = items[nextIdx];
      if (nextItem) {
        onFocusChange(nextItem.id);
      }
      startOrbitAnimation();
    },
    [itemCount, items, onFocusChange, startOrbitAnimation]
  );

  const orbitToIndex = useCallback(
    (targetIdx) => {
      if (itemCount <= 1) return;
      const state = orbitRef.current;
      const currentIdx = mod(state.target, itemCount);
      let diff = targetIdx - currentIdx;
      if (diff > itemCount / 2) diff -= itemCount;
      if (diff < -itemCount / 2) diff += itemCount;
      if (diff === 0) return;
      stepOrbit(diff);
    },
    [itemCount, stepOrbit]
  );

  // Keep latest metrics in ref and immediately reposition shirts before paint
  useLayoutEffect(() => {
    metricsRef.current = metrics;
    applyTransforms(orbitRef.current.pos);
  }, [metrics, applyTransforms]);

  // Measure orbital stage dimensions responsively
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height }
        );
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cancel any in-flight animation frame on unmount
  useEffect(() => {
    const state = orbitRef.current;
    return () => {
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    };
  }, []);

  // Wheel & keyboard navigation to smoothly orbit shirts around the ring
  useEffect(() => {
    const targetEl = wheelContainerRef?.current || stageRef.current;
    if (!targetEl || itemCount <= 1) return;

    let wheelAccum = 0;
    let lastWheelTime = 0;
    let lastAbsDelta = 0;
    let gestureLocked = false;
    let lockUntil = 0;

    const handleWheel = (e) => {
      if (e.ctrlKey) return; // preserve browser pinch-zoom
      const primaryDelta =
        Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (primaryDelta === 0) return;

      e.preventDefault();

      const now = performance.now();
      const absDelta = Math.abs(primaryDelta);
      const timeSinceLast = now - lastWheelTime;

      if (timeSinceLast > 160) {
        wheelAccum = 0;
      }

      if (gestureLocked) {
        const isFreshSwipe =
          timeSinceLast > 140 || absDelta > lastAbsDelta * 1.4 + 5;
        const isDiscreteNotch = now >= lockUntil && absDelta >= 60;
        if (now >= lockUntil && (isFreshSwipe || isDiscreteNotch)) {
          gestureLocked = false;
          wheelAccum = 0;
        }
      }

      lastWheelTime = now;
      lastAbsDelta = absDelta;

      if (gestureLocked) return;

      wheelAccum += primaryDelta;
      if (Math.abs(wheelAccum) >= 34) {
        const dir = wheelAccum > 0 ? 1 : -1;
        wheelAccum = 0;
        gestureLocked = true;
        lockUntil = now + 260;
        stepOrbit(dir);
      }
    };

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        stepOrbit(1);
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        stepOrbit(-1);
      }
    };

    targetEl.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      targetEl.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [itemCount, stepOrbit, wheelContainerRef]);

  return (
    <section
      ref={stageRef}
      className={styles.splitOrbitPane}
      aria-label="Orbiting shop items"
    >
      {/* Subtle 3D-projected orbital track behind the shirts */}
      <svg
        className={styles.splitOrbitTrackSvg}
        viewBox={`0 0 ${metrics.w} ${metrics.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="split-orbit-track-grad"
            x1="0%"
            y1="0%"
            x2="0%"
            y2="100%"
          >
            <stop
              offset="0%"
              stopColor={activeItem?.accentColor || "#ffffff"}
              stopOpacity="0.14"
            />
            <stop
              offset="55%"
              stopColor={activeItem?.accentColor || "#ffffff"}
              stopOpacity="0.26"
            />
            <stop
              offset="100%"
              stopColor={activeItem?.accentColor || "#ffffff"}
              stopOpacity="0.38"
            />
          </linearGradient>
        </defs>
        <path
          d={trackPath}
          className={styles.splitOrbitTrackPath}
          stroke="url(#split-orbit-track-grad)"
        />
      </svg>

      {items.map((item, idx) => {
        const isFocused = focusedId === item.id;
        const holdAscii = holdAsciiByIdx[idx] || "";

        return (
          <div
            key={`orbit-item-${item.id}`}
            ref={(el) => {
              cardRefs.current[idx] = el;
            }}
            className={styles.splitOrbitItem}
            style={{ "--shop-cell": `${Math.round(metrics.heroSize)}px` }}
            data-focused={isFocused}
          >
            <Link
              href={`/shop/${item.slug}`}
              className={styles.splitOrbitCard}
              aria-label={
                isFocused
                  ? `${item.title} ${item.price}`
                  : `Orbit ${item.title} to front`
              }
              data-focused={isFocused}
              onClick={(e) => {
                if (isFocused) return;
                e.preventDefault();
                orbitToIndex(idx);
              }}
            >
              <div className={styles.mediaBox}>
                <pre
                  className={styles.itemHold}
                  style={isFocused ? { color: item.blobColor } : undefined}
                  aria-hidden="true"
                >
                  {holdAscii}
                </pre>

                <div className={styles.imageFrame}>
                  <Image
                    src={item.primaryImg.shopSrc || item.primaryImg.src}
                    alt={item.primaryImg.alt || item.title}
                    width={item.primaryImg.width || 768}
                    height={item.primaryImg.height || 768}
                    loading="eager"
                    className={`${styles.primaryImg} ${styles.splitOrbitImg}`}
                  />
                  <Image
                    src={item.hoverImg.shopSrc || item.hoverImg.src}
                    alt={item.hoverImg.alt || `${item.title} back view`}
                    width={item.hoverImg.width || 768}
                    height={item.hoverImg.height || 768}
                    loading="eager"
                    className={`${styles.hoverImg} ${styles.splitOrbitImg}`}
                  />
                </div>

                <div className={styles.cardRingOverlay} aria-hidden="true">
                  <svg className={styles.cardRingSvg} viewBox="0 0 240 240">
                    <defs>
                      <path
                        id={`orbit-ring-path-${item.id}`}
                        d="M 120, 120 m -94, 0 a 94,94 0 1,1 188,0 a 94,94 0 1,1 -188,0"
                      />
                    </defs>
                    <circle
                      cx="120"
                      cy="120"
                      r="114"
                      className={styles.outerRing}
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r="86"
                      className={styles.innerRing}
                    />
                    <text className={styles.ringText}>
                      <textPath
                        href={`#orbit-ring-path-${item.id}`}
                        startOffset="25%"
                        textAnchor="middle"
                      >
                        {item.ringText}
                      </textPath>
                    </text>
                  </svg>
                </div>
              </div>
            </Link>
          </div>
        );
      })}
    </section>
  );
}
