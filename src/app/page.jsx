"use client";

import { Suspense, useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { AsciiRenderer } from "@react-three/drei";

import Link from "next/link";
import Camera from "@/components/Camera";
import AsciiMenu from "@/components/AsciiMenu";

import styles from "./page.module.css";

function FrameThrottle({ fps = 24 }) {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    invalidate();
    let rafId = 0;
    let last = performance.now();
    const interval = 1000 / fps;

    const tick = (now) => {
      if (!document.hidden && now - last >= interval) {
        last = now;
        invalidate();
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [fps, invalidate]);

  return null;
}

function ResponsiveAsciiRenderer() {
  const width = useThree((state) => state.size.width);
  // Slightly higher grid density on narrow phones so ASCII letterforms stay crisp
  const resolution = width > 0 && width < 600 ? 0.32 : 0.28;

  return (
    <AsciiRenderer
      fgColor="white"
      bgColor="transparent"
      invert={true}
      resolution={resolution}
    />
  );
}

export default function Home() {
  return (
    <main className={styles.main}>
      <div className={styles.grid}>
        {/* Semantic / screen-reader navigation mirrors the interactive 3D ASCII menu */}
        <div className={styles.srOnlyNav}>
          <h1>ppl climbing</h1>
          <nav aria-label="Primary">
            <Link href="/videos">videos</Link>
            {/* <Link href="/blog">blog</Link> */}
            <Link href="/shop">shop</Link>
          </nav>
        </div>
        <Canvas
          className={styles.backgroundCanvas}
          dpr={1}
          frameloop="demand"
          gl={{ alpha: false, antialias: false, powerPreference: "high-performance" }}
        >
          <FrameThrottle fps={24} />
          <color attach="background" args={["#000000"]} />
          <Suspense fallback={null}>
            <Camera />
            <AsciiMenu />
          </Suspense>
          <ResponsiveAsciiRenderer />
        </Canvas>
      </div>
    </main>
  );
}
