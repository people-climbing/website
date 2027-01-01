"use client";

import { useCallback, useEffect, useRef } from "react";

let photoSwipeLightboxPromise = null;
function loadPhotoSwipeLightbox() {
  if (!photoSwipeLightboxPromise) {
    photoSwipeLightboxPromise = import("photoswipe/lightbox").then(
      (mod) => mod.default
    );
  }
  return photoSwipeLightboxPromise;
}

/**
 * Lazily loads PhotoSwipe on first zoom click and guards against stale async
 * resolutions when switching product styles or unmounting via a monotonic
 * version counter.
 */
export default function usePhotoSwipeLightbox(dataSource) {
  const lightboxRef = useRef(null);
  const lightboxDataSourceRef = useRef(null);
  const versionRef = useRef(0);

  useEffect(() => {
    versionRef.current += 1;
    return () => {
      versionRef.current += 1;
      lightboxRef.current?.destroy();
      lightboxRef.current = null;
      lightboxDataSourceRef.current = null;
    };
  }, [dataSource]);

  const openLightbox = useCallback(
    async (index) => {
      if (
        lightboxRef.current &&
        lightboxDataSourceRef.current === dataSource
      ) {
        lightboxRef.current.loadAndOpen(index);
        return;
      }

      const openVersion = ++versionRef.current;
      const PhotoSwipeLightbox = await loadPhotoSwipeLightbox();

      if (versionRef.current !== openVersion) return;

      if (lightboxRef.current) {
        lightboxRef.current.destroy();
      }

      const lightbox = new PhotoSwipeLightbox({
        dataSource,
        pswpModule: () => import("photoswipe"),
        bgOpacity: 0.92,
      });
      lightbox.init();
      lightboxRef.current = lightbox;
      lightboxDataSourceRef.current = dataSource;
      lightbox.loadAndOpen(index);
    },
    [dataSource]
  );

  return openLightbox;
}
