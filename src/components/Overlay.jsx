"use client";

import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { AsciiRenderer } from "@react-three/drei";
import ScrollingBannerText from "./ScrollingBannerText";
import styles from "./Overlay.module.css";

const MOBILE_MEDIA_QUERY = "(max-width: 768px), (pointer: coarse)";

export default function Overlay({ hash, onClose }) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia(MOBILE_MEDIA_QUERY).matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const embedSrc = hash
    ? isMobile
      ? `https://www.youtube.com/embed/${hash}?autoplay=1&playsinline=0&rel=0`
      : `https://www.youtube.com/embed/${hash}`
    : null;

  return (
    <div onClick={onClose} className={styles.overlay}>
      {embedSrc ? (
        <>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close video"
          >
            ×
          </button>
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
