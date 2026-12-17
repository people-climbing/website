"use client";

import { useEffect, useMemo, useRef } from "react";
import styles from "./AsciiAura.module.css";

const RAMP = "  .lLpP";
const RAMP_MAX = RAMP.length - 1;
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * Precompute static per-cell polar/grid terms once per (cols, rows) so per-frame
 * rendering avoids repeated Math.sqrt, Math.atan2, and Math.exp calls.
 */
function buildAuraGrid(cols, rows) {
  const aspectScale = (rows / cols) * 1.6;
  const total = cols * rows;
  const nxArr = new Float32Array(total);
  const nyArr = new Float32Array(total);
  const dist18Arr = new Float32Array(total);
  const angle3Arr = new Float32Array(total);
  const expFalloffArr = new Float32Array(total);
  const ditherArr = new Float32Array(total);

  let idx = 0;
  for (let row = 0; row < rows; row++) {
    const ny = row / (rows - 1);
    const dy = (ny - 0.5) * aspectScale;
    const bayerRow = BAYER_4X4[row & 3];
    for (let col = 0; col < cols; col++) {
      const nx = col / (cols - 1);
      const dx = nx - 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      nxArr[idx] = nx;
      nyArr[idx] = ny;
      dist18Arr[idx] = dist * 18;
      angle3Arr[idx] = Math.atan2(dy, dx) * 3;
      expFalloffArr[idx] = Math.exp(-dist * 3.1);
      ditherArr[idx] = (bayerRow[col & 3] / 15 - 0.5) * 0.26;
      idx++;
    }
  }

  return {
    cols,
    rows,
    aspectScale,
    nxArr,
    nyArr,
    dist18Arr,
    angle3Arr,
    expFalloffArr,
    ditherArr,
  };
}

/**
 * Compute one frame of an emanating radial ASCII aura with organic blob distortion.
 */
function renderAuraFrame(grid, t, seed = 0) {
  const {
    cols,
    rows,
    aspectScale,
    nxArr,
    nyArr,
    dist18Arr,
    angle3Arr,
    expFalloffArr,
    ditherArr,
  } = grid;

  const b0x = 0.5 + 0.24 * Math.cos(t * 1.1 + seed);
  const b0y = 0.5 + 0.24 * Math.sin(t * 0.9 + seed);
  const b1x = 0.5 + 0.28 * Math.cos(-t * 0.85 + seed + 2.1);
  const b1y = 0.5 + 0.28 * Math.sin(-t * 1.15 + seed + 1.4);
  const b2x = 0.5 + 0.3 * Math.sin(t * 0.7 + seed + 4.2);
  const b2y = 0.5 + 0.26 * Math.cos(t * 1.25 + seed + 0.7);

  const wobbleShift = t * 1.4 + seed;
  const waveShift = t * 3.4;

  const lines = new Array(rows);
  let idx = 0;
  for (let row = 0; row < rows; row++) {
    let line = "";
    for (let col = 0; col < cols; col++) {
      const nx = nxArr[idx];
      const ny = nyArr[idx];

      // Organic radial aura emanating outward from center
      const wobble = 0.45 * Math.sin(angle3Arr[idx] + wobbleShift);
      const wave = 0.55 + 0.45 * Math.sin(dist18Arr[idx] - waveShift + wobble);
      const radialFalloff = expFalloffArr[idx] * (0.65 + 0.7 * wave);

      // Blobby metaball energy (unrolled 3 balls)
      const d0x = nx - b0x;
      const d0y = (ny - b0y) * aspectScale;
      const d1x = nx - b1x;
      const d1y = (ny - b1y) * aspectScale;
      const d2x = nx - b2x;
      const d2y = (ny - b2y) * aspectScale;
      const blobField =
        0.035 / (d0x * d0x + d0y * d0y + 0.012) +
        0.032 / (d1x * d1x + d1y * d1y + 0.012) +
        0.03 / (d2x * d2x + d2y * d2y + 0.012);

      const combined =
        radialFalloff * 1.35 + (blobField > 0.65 ? (blobField - 0.65) * 0.35 : 0);
      let normalized = (combined - 0.14) / 0.95;
      if (normalized < 0) normalized = 0;
      else if (normalized > 1) normalized = 1;

      let mixed = normalized > 0.06 ? normalized + ditherArr[idx] : normalized;
      if (mixed < 0) mixed = 0;
      else if (mixed > 1) mixed = 1;

      line += RAMP[Math.round(mixed * RAMP_MAX)];
      idx++;
    }
    lines[row] = line;
  }
  return lines.join("\n");
}

/**
 * Radial ASCII aura emanating from the center, static at rest and animated when active.
 */
export default function AsciiAura({
  active = false,
  cols = 28,
  rows = 24,
  seed = 0,
  color,
  className = "",
}) {
  const preRef = useRef(null);
  const grid = useMemo(() => buildAuraGrid(cols, rows), [cols, rows]);
  const initialFrame = useMemo(
    () => renderAuraFrame(grid, seed, seed),
    [grid, seed]
  );

  useEffect(() => {
    const el = preRef.current;
    if (el) {
      el.textContent = initialFrame;
    }
  }, [initialFrame]);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rafId = 0;
    let lastTick = 0;
    const start = performance.now();

    const tick = (now) => {
      if (!document.hidden && now - lastTick >= 65) {
        lastTick = now;
        const el = preRef.current;
        if (el) {
          const t = (now - start) / 1000 + seed;
          el.textContent = renderAuraFrame(grid, t, seed);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, grid, seed]);

  return (
    <pre
      ref={preRef}
      className={`${styles.aura} ${className}`}
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      {initialFrame}
    </pre>
  );
}
