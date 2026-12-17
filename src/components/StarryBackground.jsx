"use client";

import { Suspense, useEffect, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import Background from "@/components/Background";
import Camera from "@/components/Camera";
import styles from "./StarryBackground.module.css";

const ASCII_CHARS = " .:-+*=%@#";
const TARGET_FPS = 15;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;

/**
 * Lightweight 2D canvas ASCII starfield that mirrors the Three.js Stars +
 * AsciiRenderer look without a WebGL context, synchronous GPU readbacks
 * (`getImageData`), or per-frame `innerHTML` table rebuilds.
 */
function AsciiStarfieldCanvas({
  className,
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
    const cellW = Math.max(4, Math.round(fontSize * 0.56));
    const cellH = fontSize;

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
      const count = Math.round(baseVisibleCount * areaScale);
      const cols = Math.max(1, Math.floor(w / cellW));
      const rows = Math.max(1, Math.floor(h / cellH));

      const next = new Array(count);
      for (let i = 0; i < count; i++) {
        // Skewed brightness distribution: many faint stars, fewer bright ones
        const raw = Math.random();
        const base = Math.min(1, Math.pow(raw, 1.55) * sizeBoost);
        next[i] = {
          x: Math.floor(Math.random() * cols) * cellW,
          y: Math.floor(Math.random() * rows) * cellH,
          base,
          amp: 0.12 + Math.random() * 0.26,
          speed: 0.35 + Math.random() * 0.9,
          phase: Math.random() * Math.PI * 2,
        };
      }
      stars = next;
    };

    const drawFrame = (timeSec) => {
      ctx.clearRect(0, 0, width, height);
      ctx.font = `${fontSize}px "Courier New", monospace`;
      ctx.textBaseline = "top";
      ctx.fillStyle = "#ffffff";

      const maxIdx = ASCII_CHARS.length - 1;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const shimmer = Math.sin(timeSec * s.speed + s.phase) * s.amp;
        const level = Math.max(0, Math.min(1, s.base + shimmer));
        const charIdx = Math.floor(level * maxIdx);
        if (charIdx <= 0) continue;
        ctx.fillText(ASCII_CHARS[charIdx], s.x, s.y);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width));
      const nextH = Math.max(1, Math.round(rect.height));
      if (nextW === width && nextH === height) return;
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      buildStars(width, height);
      drawFrame(performance.now() / 1000);
    };

    resize();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reducedMotion) {
      return () => {
        resizeObserver.disconnect();
      };
    }

    let rafId = 0;
    let lastDraw = 0;

    const tick = (now) => {
      if (!document.hidden && now - lastDraw >= FRAME_INTERVAL_MS) {
        lastDraw = now;
        drawFrame(now / 1000);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [starCount, starFactor, resolution]);

  return (
    <canvas
      ref={canvasRef}
      className={`${styles.canvas} ${className || ""}`.trim()}
      style={style}
      aria-hidden="true"
    />
  );
}

export default function StarryBackground({
  className,
  style,
  ascii = false,
  starCount = 2500,
  starFactor = 4,
  starRadius = 100,
  starDepth = 50,
  starFade = true,
  resolution = 0.22,
}) {
  if (ascii) {
    return (
      <AsciiStarfieldCanvas
        className={className}
        style={style}
        starCount={starCount}
        starFactor={starFactor}
        resolution={resolution}
      />
    );
  }

  return (
    <div className={`${styles.wrapper} ${className || ""}`.trim()} style={style}>
      <Canvas
        dpr={1}
        performance={{ min: 0.5 }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
      >
        <Suspense fallback={null}>
          <Background
            count={starCount}
            factor={starFactor}
            radius={starRadius}
            depth={starDepth}
            fade={starFade}
          />
          <Camera />
        </Suspense>
      </Canvas>
    </div>
  );
}
