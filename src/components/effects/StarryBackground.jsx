"use client";

import { memo, useEffect, useRef } from "react";
import { startThrottledRaf } from "@/hooks/useBrowserState";
import styles from "./StarryBackground.module.css";

const ASCII_CHARS = " .:-+*=%@#";
const GLYPH_COUNT = ASCII_CHARS.length - 1; // 9 non-space star glyphs
const TARGET_FPS = 15;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;

function createStarGlyphStrip(fontSize, cellW, cellH) {
  const strip = document.createElement("canvas");
  strip.width = cellW * GLYPH_COUNT;
  strip.height = cellH;
  const sCtx = strip.getContext("2d", { alpha: true });
  if (!sCtx) return null;

  sCtx.font = `${fontSize}px "Courier New", monospace`;
  sCtx.fillStyle = "#ffffff";
  sCtx.textAlign = "center";
  sCtx.textBaseline = "middle";

  for (let i = 0; i < GLYPH_COUNT; i++) {
    sCtx.fillText(ASCII_CHARS[i + 1], i * cellW + cellW * 0.5, cellH * 0.5);
  }
  return strip;
}

/**
 * Lightweight 2D canvas ASCII starfield that mirrors the Three.js Stars +
 * AsciiRenderer look without a WebGL context, synchronous GPU readbacks
 * (`getImageData`), or per-frame `innerHTML` table rebuilds.
 */
function StarryBackground({
  style,
  starCount = 15000,
  starFactor = 6.5,
  resolution = 0.22,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const fontSize = Math.max(6, Math.round(2 / resolution));
    const cellW = Math.max(5, Math.ceil(fontSize * 0.62));
    const cellH = Math.max(6, Math.ceil(fontSize * 1.05));
    const glyphStrip = createStarGlyphStrip(fontSize, cellW, cellH);

    // Match the frustum-visible density of the spherical 3D starfield (~9% of sphere)
    // scaled by viewport area relative to 1920x1080.
    const refArea = 1920 * 1080;
    const baseVisibleCount = Math.max(120, Math.round(starCount * 0.085));
    const sizeBoost = Math.min(1.4, Math.max(0.6, starFactor / 5));

    let width = 0;
    let height = 0;
    let stars = [];

    const buildStars = (w, h) => {
      const areaScale = Math.max(0.25, Math.min(1.8, (w * h) / refArea));
      const cols = Math.max(1, Math.floor(w / cellW));
      const rows = Math.max(1, Math.floor(h / cellH));
      const targetCount = Math.min(
        Math.round(baseVisibleCount * areaScale),
        cols * rows
      );

      const usedCells = new Set();
      const next = [];
      const maxAttempts = targetCount * 4;
      for (
        let attempt = 0;
        attempt < maxAttempts && next.length < targetCount;
        attempt++
      ) {
        const col = Math.floor(Math.random() * cols);
        const row = Math.floor(Math.random() * rows);
        const cellKey = row * cols + col;
        if (usedCells.has(cellKey)) continue;
        usedCells.add(cellKey);

        // Skewed brightness distribution: many faint stars, fewer bright ones
        const raw = Math.random();
        const base = Math.min(1, Math.pow(raw, 1.55) * sizeBoost);
        next.push({
          x: col * cellW,
          y: row * cellH,
          base,
          amp: 0.12 + Math.random() * 0.26,
          speed: 0.35 + Math.random() * 0.9,
          phase: Math.random() * Math.PI * 2,
          lastCharIdx: -1,
        });
      }
      stars = next;
    };

    const drawFrame = (timeSec, fullRedraw = false) => {
      if (fullRedraw) {
        ctx.clearRect(0, 0, width, height);
      }

      const maxIdx = GLYPH_COUNT;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const shimmer = Math.sin(timeSec * s.speed + s.phase) * s.amp;
        const level = Math.max(0, Math.min(1, s.base + shimmer));
        const charIdx = Math.floor(level * maxIdx);

        if (!fullRedraw && charIdx === s.lastCharIdx) continue;
        s.lastCharIdx = charIdx;

        if (!fullRedraw) {
          ctx.clearRect(s.x, s.y, cellW, cellH);
        }
        if (charIdx <= 0) continue;

        if (glyphStrip) {
          ctx.drawImage(
            glyphStrip,
            (charIdx - 1) * cellW,
            0,
            cellW,
            cellH,
            s.x,
            s.y,
            cellW,
            cellH
          );
        } else {
          ctx.fillText(ASCII_CHARS[charIdx], s.x, s.y);
        }
      }
    };

    const resize = (obsW, obsH) => {
      const nextW = Math.max(1, Math.round(obsW ?? canvas.clientWidth));
      const nextH = Math.max(1, Math.round(obsH ?? canvas.clientHeight));
      if (nextW === width && nextH === height) return;
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      if (!glyphStrip) {
        ctx.font = `${fontSize}px "Courier New", monospace`;
        ctx.textBaseline = "top";
        ctx.fillStyle = "#ffffff";
      }
      buildStars(width, height);
      drawFrame(performance.now() / 1000, true);
    };

    resize();

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        resize(rect.width, rect.height);
      } else {
        resize();
      }
    });
    resizeObserver.observe(canvas);

    const stopRaf = startThrottledRaf({
      intervalMs: FRAME_INTERVAL_MS,
      onFrame: (now) => {
        drawFrame(now / 1000, false);
      },
    });

    return () => {
      stopRaf();
      resizeObserver.disconnect();
    };
  }, [starCount, starFactor, resolution]);

  return (
    <canvas
      ref={canvasRef}
      className={styles.canvas}
      style={style}
      aria-hidden="true"
    />
  );
}

export default memo(StarryBackground);
