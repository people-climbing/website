"use client";

import { useEffect, useRef } from "react";
import {
  MOBILE_MEDIA_QUERY,
  startThrottledRaf,
  useMediaQuery,
} from "@/hooks/useBrowserState";
import styles from "./GlobalCrtOverlay.module.css";

const NOISE_WIDTH = 128;
const NOISE_HEIGHT = 96;
const NOISE_FRAME_COUNT = 6;
const NOISE_FPS_DESKTOP = 20;
const NOISE_FPS_MOBILE = 10;

let cachedNoiseFrames = null;

function getNoiseFrames() {
  if (cachedNoiseFrames) return cachedNoiseFrames;
  if (typeof document === "undefined") return [];

  const frames = [];
  let seed = 0x5f3759df;

  for (let f = 0; f < NOISE_FRAME_COUNT; f++) {
    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = NOISE_WIDTH;
    frameCanvas.height = NOISE_HEIGHT;
    const frameCtx = frameCanvas.getContext("2d", { alpha: false });
    if (!frameCtx) continue;

    const imgData = frameCtx.createImageData(NOISE_WIDTH, NOISE_HEIGHT);
    const pixels = new Uint32Array(imgData.data.buffer);
    let s = seed;
    for (let i = 0; i < pixels.length; i++) {
      // Fast xorshift32 PRNG for lightweight RF snow
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const v = s & 0xff;
      // Little-endian ABGR: monochrome grain with full alpha (layer opacity controls strength)
      pixels[i] = (0xff << 24) | (v << 16) | (v << 8) | v;
    }
    seed = s;
    frameCtx.putImageData(imgData, 0, 0);
    frames.push(frameCanvas);
  }

  cachedNoiseFrames = frames;
  return frames;
}

/**
 * Full-viewport Sony Trinitron / PVM CRT screen overlay rendered across every route:
 * - Subtle phosphor brightness & saturation boost so colors stay bright and vibrant
 * - Soft screen-wide phosphor halation bloom blended over lit areas
 * - Whisper-light 5% horizontal scanlines + subtle RGB aperture grille
 * - Lightweight animated phosphor warmth canvas cycling pre-baked frames (paused when hidden / reduced motion)
 * - Gentle curved CRT tube corner vignette & subtle glass sheen
 *
 * Strictly pointer-events: none so all 3D stages, forms, Stripe checkout, and links stay interactive.
 * Rendered as top-level fixed layers (no isolated stacking wrapper) so blend layers composite cleanly with the page.
 */
export default function GlobalCrtOverlay() {
  const canvasRef = useRef(null);
  const frameIdxRef = useRef(0);
  const isCoarseOrNarrow = useMediaQuery(MOBILE_MEDIA_QUERY);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    if (canvas.width !== NOISE_WIDTH || canvas.height !== NOISE_HEIGHT) {
      canvas.width = NOISE_WIDTH;
      canvas.height = NOISE_HEIGHT;
    }

    const frames = getNoiseFrames();
    if (frames.length === 0) return;

    const drawNextFrame = () => {
      const idx = frameIdxRef.current % frames.length;
      frameIdxRef.current = (idx + 1) % frames.length;
      ctx.drawImage(frames[idx], 0, 0);
    };

    // Draw one initial frame immediately
    drawNextFrame();

    const interval =
      1000 / (isCoarseOrNarrow ? NOISE_FPS_MOBILE : NOISE_FPS_DESKTOP);

    return startThrottledRaf({
      intervalMs: interval,
      onFrame: drawNextFrame,
    });
  }, [isCoarseOrNarrow]);

  return (
    <>
      <div className={`${styles.layer} ${styles.vibrance}`} aria-hidden="true" />
      <div className={`${styles.layer} ${styles.halation}`} aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className={`${styles.layer} ${styles.noiseCanvas}`}
        aria-hidden="true"
      />
      <div
        className={`${styles.layer} ${styles.apertureGrille}`}
        aria-hidden="true"
      />
      <div
        className={`${styles.layer} ${styles.scanlinesVignette}`}
        aria-hidden="true"
      />
    </>
  );
}
