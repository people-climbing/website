"use client";

import { useEffect, useState } from "react";
import styles from "./AsciiAura.module.css";

const RAMP = "  .:-=+*#%@";

/**
 * Compute one frame of an emanating radial ASCII aura with organic blob distortion.
 */
function renderAuraFrame(t, cols, rows, seed = 0) {
  const aspect = rows / cols;
  const balls = [
    {
      x: 0.5 + 0.24 * Math.cos(t * 1.1 + seed),
      y: 0.5 + 0.24 * Math.sin(t * 0.9 + seed),
      r: 0.035,
    },
    {
      x: 0.5 + 0.28 * Math.cos(-t * 0.85 + seed + 2.1),
      y: 0.5 + 0.28 * Math.sin(-t * 1.15 + seed + 1.4),
      r: 0.032,
    },
    {
      x: 0.5 + 0.3 * Math.sin(t * 0.7 + seed + 4.2),
      y: 0.5 + 0.26 * Math.cos(t * 1.25 + seed + 0.7),
      r: 0.03,
    },
  ];

  const lines = [];
  for (let row = 0; row < rows; row++) {
    const ny = row / (rows - 1);
    let line = "";
    for (let col = 0; col < cols; col++) {
      const nx = col / (cols - 1);
      const dx = nx - 0.5;
      const dy = (ny - 0.5) * (aspect * 1.6);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);

      // Organic radial aura emanating outward from center
      const wobble = 0.45 * Math.sin(angle * 3 + t * 1.4 + seed);
      const wave = 0.55 + 0.45 * Math.sin(dist * 18 - t * 3.4 + wobble);
      const radialFalloff = Math.exp(-dist * 3.1) * (0.65 + 0.7 * wave);

      // Blobby metaball energy
      let blobField = 0;
      for (let i = 0; i < balls.length; i++) {
        const bx = nx - balls[i].x;
        const by = (ny - balls[i].y) * (aspect * 1.6);
        blobField += balls[i].r / (bx * bx + by * by + 0.012);
      }

      const combined = radialFalloff * 1.35 + Math.max(0, blobField - 0.65) * 0.35;
      const normalized = Math.min(1, Math.max(0, (combined - 0.14) / 0.95));
      const charIdx = Math.floor(normalized * (RAMP.length - 1));
      line += RAMP[charIdx];
    }
    lines.push(line);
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
  const [frame, setFrame] = useState(() =>
    renderAuraFrame(seed, cols, rows, seed)
  );

  useEffect(() => {
    if (!active) return;

    let rafId = 0;
    let lastTick = 0;
    const start = performance.now();

    const tick = (now) => {
      if (now - lastTick >= 65) {
        lastTick = now;
        const t = (now - start) / 1000 + seed;
        setFrame(renderAuraFrame(t, cols, rows, seed));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, cols, rows, seed]);

  return (
    <pre
      className={`${styles.aura} ${className}`}
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      {frame}
    </pre>
  );
}
