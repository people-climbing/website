"use client";

import { Suspense, useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { AsciiRenderer } from "@react-three/drei";

import Link from "next/link";
import Background from "@/components/Background";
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
      if (now - last >= interval) {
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

export default function Home() {
  return (
    <main className={styles.main}>
      <div className={styles.grid}>
        <div className={styles.mobileMenu}>
          <h1 className={styles.mobileTitle}>ppl</h1>
          <nav className={styles.nav}>
            {/* <Link href="/about" className={styles.navLink}>about</Link> */}
            <Link href="/videos" className={styles.navLink}>videos</Link>
            {/* <Link href="/blog" className={styles.navLink}>blog</Link> */}
            <Link href="/shop" className={styles.navLink}>shop</Link>
          </nav>
        </div>
        <Canvas
          className={styles.backgroundCanvas}
          dpr={1}
          frameloop="demand"
          gl={{ antialias: false, powerPreference: "high-performance" }}
        >
          <FrameThrottle fps={24} />
          <Suspense fallback={null}>
            <Background />
            <Camera />
            <AsciiMenu />
          </Suspense>
          <AsciiRenderer
            fgColor="white"
            bgColor="transparent"
            invert={false}
            resolution={0.25}
          />
        </Canvas>
      </div>
    </main>
  );
}
