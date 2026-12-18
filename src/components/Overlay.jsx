"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { AsciiRenderer } from "@react-three/drei";
import ScrollingBannerText from "./ScrollingBannerText";
import styles from "./Overlay.module.css";

const MOBILE_MEDIA_QUERY = "(max-width: 768px), (pointer: coarse)";

export default function Overlay({ hash, onClose }) {
  const mountedAtRef = useRef(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia(MOBILE_MEDIA_QUERY).matches
      : false
  );

  useEffect(() => {
    mountedAtRef.current = performance.now();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const handleBackdropClick = () => {
    // Ignore trailing ghost clicks from the tap that opened the overlay
    if (performance.now() - mountedAtRef.current < 250) return;
    onClose();
  };

  const embedSrc = hash
    ? isMobile
      ? `https://www.youtube.com/embed/${hash}?autoplay=1&playsinline=0&rel=0`
      : `https://www.youtube.com/embed/${hash}`
    : null;

  return (
    <div onClick={handleBackdropClick} className={styles.overlay}>
      {embedSrc ? (
        <>
          <div
            className={styles.playerWrap}
            onClick={(e) => e.stopPropagation()}
          >
            <iframe
              className={styles.iframe}
              src={embedSrc}
              title="ppl"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
          <p className={styles.closeHint} aria-hidden="true">
            tap outside to close
          </p>
        </>
      ) : (
        <Canvas>
          <color attach="background" args={["black"]} />
          <directionalLight
            color="white"
            position={[-5, -5, 5]}
            intensity={10}
          />
          <ScrollingBannerText />
          <AsciiRenderer fgColor="white" bgColor="transparent" />
        </Canvas>
      )}
    </div>
  );
}
