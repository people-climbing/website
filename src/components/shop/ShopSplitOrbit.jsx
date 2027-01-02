"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import ShopCardMedia from "@/components/shop/ShopCardMedia";
import spotStyles from "@/components/layout/SpotLabel.module.css";
import {
  isInteractiveEventTarget,
  useIsMounted,
} from "@/hooks/useBrowserState";
import { createSpring1D, createWheelStepController } from "@/lib/wheelStep";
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

  const mounted = useIsMounted();
  const stageRef = useRef(null);
  const cardRefs = useRef([]);
  const initialIndexRef = useRef(initialIndex);
  const springRef = useRef(null);
  const [stageSize, setStageSize] = useState({ width: 820, height: 860 });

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

  const applyTransformsRef = useRef(applyTransforms);

  const getSpring = useCallback(() => {
    if (!springRef.current) {
      springRef.current = createSpring1D({
        stiffness: SPRING_STIFFNESS,
        damping: SPRING_DAMPING,
        maxDt: 0.05,
        posPrecision: 0.0008,
        velPrecision: 0.0008,
        initial: initialIndexRef.current,
        onUpdate: (pos) => applyTransformsRef.current(pos),
      });
    }
    return springRef.current;
  }, []);

  const stepOrbit = useCallback(
    (delta) => {
      if (itemCount <= 1 || delta === 0) return;
      const spring = getSpring();
      spring.advanceTarget(delta);
      const nextIdx = mod(spring.getTarget(), itemCount);
      const nextItem = items[nextIdx];
      if (nextItem) {
        onFocusChange(nextItem.id);
      }
    },
    [getSpring, itemCount, items, onFocusChange]
  );

  const orbitToIndex = useCallback(
    (targetIdx) => {
      if (itemCount <= 1) return;
      const spring = getSpring();
      const currentIdx = mod(spring.getTarget(), itemCount);
      let diff = targetIdx - currentIdx;
      if (diff > itemCount / 2) diff -= itemCount;
      if (diff < -itemCount / 2) diff += itemCount;
      if (diff === 0) return;
      stepOrbit(diff);
    },
    [getSpring, itemCount, stepOrbit]
  );

  // Keep latest metrics & transform callback in refs and reposition before paint
  useLayoutEffect(() => {
    applyTransformsRef.current = applyTransforms;
    metricsRef.current = metrics;
    applyTransforms(getSpring().getPosition());
  }, [metrics, applyTransforms, getSpring]);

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
    return () => {
      springRef.current?.stop();
    };
  }, []);

  // Wheel & keyboard navigation to smoothly orbit shirts around the ring
  useEffect(() => {
    const targetEl = wheelContainerRef?.current || stageRef.current;
    if (!targetEl || itemCount <= 1) return;

    const wheelController = createWheelStepController({
      threshold: 34,
      lockMs: 260,
      resetGapMs: 160,
      allowBothAxes: true,
      unlockOnReverse: true,
      onStep: stepOrbit,
    });

    const handleKeyDown = (e) => {
      if (isInteractiveEventTarget(e.target, false)) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        stepOrbit(1);
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        stepOrbit(-1);
      }
    };

    targetEl.addEventListener("wheel", wheelController.handleWheel, {
      passive: false,
    });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      targetEl.removeEventListener("wheel", wheelController.handleWheel);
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
              <ShopCardMedia
                item={item}
                holdAscii={holdAscii}
                isHighlighted={isFocused}
                imageClassName={styles.splitOrbitImg}
                primaryLoading={mounted ? "eager" : "lazy"}
                hoverLoading={mounted ? "eager" : "lazy"}
              />
            </Link>
          </div>
        );
      })}

      {/* Active shirt glowing label — same setup as the / planet landmark overlay */}
      {activeItem && (
        <div
          className={styles.splitSpotAnchor}
          style={{ "--shop-cell": `${Math.round(metrics.heroSize)}px` }}
          aria-live="polite"
        >
          <Link
            key={activeItem.id}
            href={`/shop/${activeItem.slug}`}
            className={`${spotStyles.spotLabel} ${spotStyles.spotLabelWrap} ${styles.shopSpotLabel}`}
            style={{ "--spot-accent": activeItem.accentColor }}
            aria-label={`${activeItem.title} ${activeItem.price}`}
          >
            {activeItem.title}
          </Link>
        </div>
      )}
    </section>
  );
}
