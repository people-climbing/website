"use client";

import { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import styles from "./Overlay.module.css";

const FallbackBannerCanvas = dynamic(() => import("./FallbackBannerCanvas"), {
  ssr: false,
});

export default function Overlay({ hash, isMobile = false, onClose }) {
  const mountedAtRef = useRef(0);

  useEffect(() => {
    mountedAtRef.current = performance.now();
  }, []);

  const handleBackdropClick = () => {
    // Ignore trailing ghost clicks from the tap that opened the overlay
    if (performance.now() - mountedAtRef.current < 250) return;
    onClose();
  };

  const embedSrc = hash
    ? isMobile
      ? `https://www.youtube.com/embed/${hash}?autoplay=1&cc_load_policy=0&playsinline=0&rel=0`
      : `https://www.youtube.com/embed/${hash}?autoplay=1&cc_load_policy=0&rel=0`
    : null;

  return (
    <div onClick={handleBackdropClick} className={styles.overlay}>
      {embedSrc ? (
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
      ) : (
        <FallbackBannerCanvas />
      )}
    </div>
  );
}
