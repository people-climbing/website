"use client";

import { useEffect, useRef } from "react";
import styles from "./GlobalCrtOverlay.module.css";

const NOISE_WIDTH = 180;
const NOISE_HEIGHT = 120;
const NOISE_FPS = 20;

/**
 * Full-viewport Sony Trinitron / PVM CRT screen overlay rendered across every route:
 * - Subtle phosphor brightness & saturation boost so colors stay bright and vibrant
 * - Soft screen-wide phosphor halation bloom blended over lit areas
 * - Whisper-light 5% horizontal scanlines + subtle RGB aperture grille
 * - Lightweight 20fps animated phosphor warmth canvas (paused when hidden / reduced motion)
 * - Gentle curved CRT tube corner vignette & subtle glass sheen
 *
 * Strictly pointer-events: none so all 3D stages, forms, Stripe checkout, and links stay interactive.
 * Rendered as top-level fixed layers (no isolated stacking wrapper) so blend layers composite cleanly with the page.
 */
export default function GlobalCrtOverlay() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    canvas.width = NOISE_WIDTH;
    canvas.height = NOISE_HEIGHT;

    const imgData = ctx.createImageData(NOISE_WIDTH, NOISE_HEIGHT);
    const pixels = new Uint32Array(imgData.data.buffer);
    let seed = 0x5f3759df;

    const renderNoiseFrame = () => {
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
      ctx.putImageData(imgData, 0, 0);
    };

    // Draw one initial frame immediately
    renderNoiseFrame();

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );
    if (reducedMotion.matches) {
      return;
    }

    let rafId = 0;
    let lastTick = performance.now();
    const interval = 1000 / NOISE_FPS;

    const loop = (now) => {
      if (!document.hidden && now - lastTick >= interval) {
        lastTick = now;
        renderNoiseFrame();
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    const handleMotionChange = (e) => {
      if (e.matches && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!e.matches && !rafId) {
        lastTick = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    reducedMotion.addEventListener("change", handleMotionChange);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      reducedMotion.removeEventListener("change", handleMotionChange);
    };
  }, []);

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
      <div className={`${styles.layer} ${styles.scanlines}`} aria-hidden="true" />
      <div className={`${styles.layer} ${styles.vignette}`} aria-hidden="true" />
    </>
  );
}
