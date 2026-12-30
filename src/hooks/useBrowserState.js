"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export const MOBILE_MEDIA_QUERY = "(max-width: 850px), (pointer: coarse)";

/**
 * Hydration-safe media query subscription powered by useSyncExternalStore.
 * Returns `false` during SSR and initial hydration, then syncs with matchMedia.
 */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    [query]
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

function subscribeVisibility(onStoreChange) {
  if (typeof document === "undefined") return () => {};
  document.addEventListener("visibilitychange", onStoreChange);
  return () => document.removeEventListener("visibilitychange", onStoreChange);
}

function getDocumentHidden() {
  if (typeof document === "undefined") return false;
  return document.hidden;
}

/**
 * Hydration-safe subscription to `document.hidden` for pausing animations/WebGL.
 */
export function useDocumentHidden() {
  return useSyncExternalStore(subscribeVisibility, getDocumentHidden, () => false);
}

/**
 * Registers a window Escape key listener only while `enabled` is true.
 */
export function useEscapeKey(enabled, onEscape, capture = false) {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onEscape(event);
      }
    };
    window.addEventListener("keydown", handleKeyDown, capture);
    return () => window.removeEventListener("keydown", handleKeyDown, capture);
  }, [enabled, onEscape, capture]);
}

/**
 * Triggers a short CRT flicker state whenever cart `totalCount` changes after
 * initial hydration (used by SiteHeader and CartDrawer).
 */
export function useCartCountFlicker(hydrated, totalCount, enabled = true) {
  const [flickerState, setFlickerState] = useState({ active: false, id: 0 });
  const prevTotalCountRef = useRef(null);

  useEffect(() => {
    if (!hydrated || !enabled) return;
    if (prevTotalCountRef.current === null) {
      prevTotalCountRef.current = totalCount;
      return;
    }
    if (prevTotalCountRef.current === totalCount) return;
    prevTotalCountRef.current = totalCount;

    const rafId = requestAnimationFrame(() => {
      setFlickerState((prev) => ({ active: true, id: prev.id + 1 }));
    });
    const clearTimer = window.setTimeout(() => {
      setFlickerState((prev) =>
        prev.active ? { ...prev, active: false } : prev
      );
    }, 520);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(clearTimer);
    };
  }, [hydrated, totalCount, enabled]);

  const handleFlickerEnd = useCallback(() => {
    setFlickerState((prev) =>
      prev.active ? { ...prev, active: false } : prev
    );
  }, []);

  return { flickerState, handleFlickerEnd };
}

/**
 * Starts a throttled requestAnimationFrame loop that automatically pauses
 * completely when the tab is hidden or when `prefers-reduced-motion` is enabled,
 * and resumes cleanly when either condition clears.
 */
export function startThrottledRaf({ intervalMs, onFrame }) {
  if (typeof window === "undefined") return () => {};

  const reducedMotionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let rafId = 0;
  let lastTick = 0;
  let disposed = false;

  const stop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const loop = (now) => {
    if (disposed || document.hidden || reducedMotionMq.matches) {
      rafId = 0;
      return;
    }
    if (lastTick === 0 || now - lastTick >= intervalMs) {
      lastTick = now;
      onFrame(now);
    }
    rafId = requestAnimationFrame(loop);
  };

  const sync = () => {
    if (disposed) return;
    if (document.hidden || reducedMotionMq.matches) {
      stop();
    } else if (!rafId) {
      lastTick = 0;
      rafId = requestAnimationFrame(loop);
    }
  };

  sync();
  document.addEventListener("visibilitychange", sync);
  reducedMotionMq.addEventListener("change", sync);

  return () => {
    disposed = true;
    stop();
    document.removeEventListener("visibilitychange", sync);
    reducedMotionMq.removeEventListener("change", sync);
  };
}
