"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import {
  MOBILE_MEDIA_QUERY,
  startThrottledRaf,
  useMediaQuery,
} from "@/hooks/useBrowserState";
import styles from "./AsciiAura.module.css";

const RAMP = "  .lLpP";
const RAMP_MAX = RAMP.length - 1;
const NON_SPACE_GLYPH_COUNT = RAMP.length - 2; // ".lLpP"
const GLYPH_STRIP_CACHE_MAX = 64;
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const auraGridCache = new Map();
const glyphStripCache = new Map();

/**
 * Precompute static per-cell polar/grid terms once per (cols, rows) so per-frame
 * rendering avoids repeated Math.sqrt, Math.atan2, and Math.exp calls.
 */
function buildAuraGrid(cols, rows) {
  const aspectScale = (rows / cols) * 1.6;
  const total = cols * rows;
  const nxColArr = new Float32Array(cols);
  const nyRowArr = new Float32Array(rows);
  const dist18Arr = new Float32Array(total);
  const angle3Arr = new Float32Array(total);
  const expFalloffArr = new Float32Array(total);
  const ditherArr = new Float32Array(total);

  for (let col = 0; col < cols; col++) {
    nxColArr[col] = col / (cols - 1);
  }

  let idx = 0;
  for (let row = 0; row < rows; row++) {
    const ny = row / (rows - 1);
    nyRowArr[row] = ny;
    const dy = (ny - 0.5) * aspectScale;
    const bayerRow = BAYER_4X4[row & 3];
    for (let col = 0; col < cols; col++) {
      const nx = nxColArr[col];
      const dx = nx - 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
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
    nxColArr,
    nyRowArr,
    dist18Arr,
    angle3Arr,
    expFalloffArr,
    ditherArr,
  };
}

function getAuraGrid(cols, rows) {
  const key = `${cols}x${rows}`;
  let grid = auraGridCache.get(key);
  if (!grid) {
    grid = buildAuraGrid(cols, rows);
    auraGridCache.set(key, grid);
  }
  return grid;
}

/**
 * Pre-render the 5 non-space glyphs (".lLpP") into a tiny offscreen sprite strip
 * per (font, color) so each frame blits via drawImage() instead of 1,200+ fillText() calls.
 */
function getAuraGlyphStrip(font, fontSize, color) {
  if (typeof document === "undefined") return null;
  const key = `${font}|${color}`;
  const cached = glyphStripCache.get(key);
  if (cached) return cached;

  const cellW = Math.max(8, Math.ceil(fontSize * 1.2));
  const cellH = Math.max(10, Math.ceil(fontSize * 1.5));
  const canvas = document.createElement("canvas");
  canvas.width = cellW * NON_SPACE_GLYPH_COUNT;
  canvas.height = cellH;
  const sCtx = canvas.getContext("2d", { alpha: true });
  if (!sCtx) return null;

  sCtx.font = font;
  sCtx.fillStyle = color;
  sCtx.textAlign = "center";
  sCtx.textBaseline = "middle";

  for (let i = 0; i < NON_SPACE_GLYPH_COUNT; i++) {
    sCtx.fillText(RAMP[i + 2], i * cellW + cellW * 0.5, cellH * 0.5);
  }

  const strip = {
    canvas,
    cellW,
    cellH,
    halfW: cellW * 0.5,
    halfH: cellH * 0.5,
  };

  if (glyphStripCache.size >= GLYPH_STRIP_CACHE_MAX) {
    const oldestKey = glyphStripCache.keys().next().value;
    if (oldestKey !== undefined) glyphStripCache.delete(oldestKey);
  }
  glyphStripCache.set(key, strip);
  return strip;
}

/**
 * Draw one frame of the emanating radial ASCII aura directly onto a 2D canvas,
 * skipping empty space cells and off-canvas cells so animation never triggers
 * DOM text reflow/layout on mobile.
 */
function drawAuraFrame(ctx, metrics, grid, t, seed, fillColor) {
  const { width, height, stepX, stepY, offsetX, offsetY, font, fontSize } =
    metrics;
  const {
    cols,
    rows,
    aspectScale,
    nxColArr,
    nyRowArr,
    dist18Arr,
    angle3Arr,
    expFalloffArr,
    ditherArr,
  } = grid;

  ctx.clearRect(0, 0, width, height);

  const strip = getAuraGlyphStrip(font, fontSize, fillColor);
  if (!strip) {
    ctx.fillStyle = fillColor;
  }

  const b0x = 0.5 + 0.24 * Math.cos(t * 1.1 + seed);
  const b0y = 0.5 + 0.24 * Math.sin(t * 0.9 + seed);
  const b1x = 0.5 + 0.28 * Math.cos(-t * 0.85 + seed + 2.1);
  const b1y = 0.5 + 0.28 * Math.sin(-t * 1.15 + seed + 1.4);
  const b2x = 0.5 + 0.3 * Math.sin(t * 0.7 + seed + 4.2);
  const b2y = 0.5 + 0.26 * Math.cos(t * 1.25 + seed + 0.7);

  const wobbleShift = t * 1.4 + seed;
  const waveShift = t * 3.4;

  const minX = -stepX;
  const maxX = width + stepX;
  const minY = -stepY;
  const maxY = height + stepY;

  let idx = 0;
  for (let row = 0; row < rows; row++) {
    const py = offsetY + (row + 0.5) * stepY;
    if (py < minY || py > maxY) {
      idx += cols;
      continue;
    }

    const ny = nyRowArr[row];
    const d0y = (ny - b0y) * aspectScale;
    const d1y = (ny - b1y) * aspectScale;
    const d2y = (ny - b2y) * aspectScale;
    const d0ySq = d0y * d0y + 0.012;
    const d1ySq = d1y * d1y + 0.012;
    const d2ySq = d2y * d2y + 0.012;

    for (let col = 0; col < cols; col++, idx++) {
      const px = offsetX + (col + 0.5) * stepX;
      if (px < minX || px > maxX) continue;

      const nx = nxColArr[col];

      // Organic radial aura emanating outward from center
      const wobble = 0.45 * Math.sin(angle3Arr[idx] + wobbleShift);
      const wave = 0.55 + 0.45 * Math.sin(dist18Arr[idx] - waveShift + wobble);
      const radialFalloff = expFalloffArr[idx] * (0.65 + 0.7 * wave);

      // Blobby metaball energy (unrolled 3 balls)
      const d0x = nx - b0x;
      const d1x = nx - b1x;
      const d2x = nx - b2x;
      const blobField =
        0.035 / (d0x * d0x + d0ySq) +
        0.032 / (d1x * d1x + d1ySq) +
        0.03 / (d2x * d2x + d2ySq);

      const combined =
        radialFalloff * 1.35 +
        (blobField > 0.65 ? (blobField - 0.65) * 0.35 : 0);
      let normalized = (combined - 0.14) / 0.95;
      if (normalized <= 0) continue;
      if (normalized > 1) normalized = 1;

      let mixed = normalized > 0.06 ? normalized + ditherArr[idx] : normalized;
      if (mixed <= 0) continue;
      if (mixed > 1) mixed = 1;

      const charIdx = Math.round(mixed * RAMP_MAX);
      // Indices 0 and 1 in RAMP ("  .lLpP") are blank spaces
      if (charIdx <= 1) continue;

      if (strip) {
        ctx.drawImage(
          strip.canvas,
          (charIdx - 2) * strip.cellW,
          0,
          strip.cellW,
          strip.cellH,
          Math.round(px - strip.halfW),
          Math.round(py - strip.halfH),
          strip.cellW,
          strip.cellH
        );
      } else {
        ctx.fillText(RAMP[charIdx], px, py);
      }
    }
  }
}

/**
 * Lightweight 2D canvas radial ASCII aura emanating from the center, static at
 * rest and animated when active without DOM text-layout thrashing.
 */
function AsciiAura({
  active = false,
  cols = 28,
  rows = 24,
  seed = 0,
  color,
  className = "",
}) {
  const isMobileLike = useMediaQuery(MOBILE_MEDIA_QUERY);
  const canvasRef = useRef(null);
  const colorRef = useRef(color || "#ffffff");
  const seedRef = useRef(seed);
  const timeRef = useRef(seed);
  const metricsRef = useRef(null);
  const grid = useMemo(() => getAuraGrid(cols, rows), [cols, rows]);
  const gridRef = useRef(grid);

  useEffect(() => {
    gridRef.current = grid;
  }, [grid]);

  // Redraw when color/seed change (skipping initial mount before measure() runs)
  useEffect(() => {
    colorRef.current = color || "#ffffff";
    seedRef.current = seed;
    const canvas = canvasRef.current;
    const metrics = metricsRef.current;
    if (!canvas || !metrics) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    drawAuraFrame(
      ctx,
      metrics,
      gridRef.current,
      timeRef.current,
      seedRef.current,
      colorRef.current
    );
  }, [color, seed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const measure = (obsWidth, obsHeight) => {
      // Use untransformed layout dimensions so CSS scale() animations never shrink the buffer
      const width = Math.max(1, Math.round(obsWidth ?? canvas.clientWidth));
      const height = Math.max(1, Math.round(obsHeight ?? canvas.clientHeight));
      const computed = window.getComputedStyle(canvas);
      const fontSize = Number.parseFloat(computed.fontSize) || 14;
      const parsedLineHeight = Number.parseFloat(computed.lineHeight);
      const lineHeight = Number.isFinite(parsedLineHeight)
        ? parsedLineHeight
        : fontSize * 1.35;
      const parsedLetterSpacing = Number.parseFloat(computed.letterSpacing);
      const letterSpacing = Number.isFinite(parsedLetterSpacing)
        ? parsedLetterSpacing
        : fontSize * 0.42;
      const fontFamily =
        computed.fontFamily ||
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const font = `${fontSize}px ${fontFamily}`;
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const stepX = Math.max(4, fontSize * 0.6 + letterSpacing);
      const stepY = Math.max(6, lineHeight);
      const totalW = grid.cols * stepX;
      const totalH = grid.rows * stepY;

      metricsRef.current = {
        width,
        height,
        stepX,
        stepY,
        offsetX: (width - totalW) * 0.5,
        offsetY: (height - totalH) * 0.5,
        font,
        fontSize,
      };

      drawAuraFrame(
        ctx,
        metricsRef.current,
        grid,
        timeRef.current,
        seedRef.current,
        colorRef.current
      );
    };

    measure();
    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        measure(rect.width, rect.height);
      } else {
        measure();
      }
    });
    resizeObserver.observe(canvas);

    return () => {
      resizeObserver.disconnect();
    };
  }, [grid]);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const frameInterval = isMobileLike ? 85 : 65;
    let lastNow = 0;

    return startThrottledRaf({
      intervalMs: frameInterval,
      onFrame: (now) => {
        const metrics = metricsRef.current;
        if (!metrics) return;
        if (lastNow > 0) {
          const dt = Math.min(0.25, Math.max(0, (now - lastNow) / 1000));
          timeRef.current += dt;
        }
        lastNow = now;
        drawAuraFrame(
          ctx,
          metrics,
          grid,
          timeRef.current,
          seedRef.current,
          colorRef.current
        );
      },
    });
  }, [active, grid, isMobileLike]);

  return (
    <canvas
      ref={canvasRef}
      className={`${styles.aura} ${className}`}
      style={color ? { color } : undefined}
      aria-hidden="true"
    />
  );
}

export default memo(AsciiAura);
