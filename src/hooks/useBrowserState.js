"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export const MOBILE_MEDIA_QUERY = "(max-width: 850px), (pointer: coarse)";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const mediaQueryCache = new Map();

function getMediaQueryList(query) {
  if (typeof window === "undefined") return null;
  let mq = mediaQueryCache.get(query);
  if (!mq) {
    mq = window.matchMedia(query);
    mediaQueryCache.set(query, mq);
  }
  return mq;
}

export function prefersReducedMotion() {
  return getMediaQueryList(REDUCED_MOTION_QUERY)?.matches ?? false;
}

/**
 * Hydration-safe media query subscription powered by useSyncExternalStore.
 * Returns `false` during SSR and initial hydration, then syncs with matchMedia.
 */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onStoreChange) => {
      const mq = getMediaQueryList(query);
      if (!mq) return () => {};
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    [query]
  );

  const getSnapshot = useCallback(() => {
    return getMediaQueryList(query)?.matches ?? false;
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

export function usePrefersReducedMotion() {
  return useMediaQuery(REDUCED_MOTION_QUERY);
}

const emptySubscribe = () => () => {};

/**
 * Hydration-safe mounted check (false on SSR and initial hydration, true on client).
 */
export function useIsMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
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
 * Returns true if the event target is a form control, editable element, or
 * (optionally) a link/button so global keyboard shortcuts don't hijack typing
 * or focused controls.
 */
export function isInteractiveEventTarget(target, includeLinksAndButtons = true) {
  if (!target || typeof target.closest !== "function") return false;
  const selector = includeLinksAndButtons
    ? 'a, button, input, textarea, select, [contenteditable="true"]'
    : 'input, textarea, select, [contenteditable="true"]';
  return Boolean(target.closest(selector));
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

  const reducedMotionMq = getMediaQueryList(REDUCED_MOTION_QUERY);
  let rafId = 0;
  let lastTick = 0;
  let disposed = false;
  // Small 1ms tolerance prevents 60Hz ticks (e.g. 66.6ms vs 66.67ms at 15fps)
  // from slipping an extra display frame.
  const threshold = Math.max(0, intervalMs - 1);

  const stop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const loop = (now) => {
    if (disposed || document.hidden || reducedMotionMq?.matches) {
      rafId = 0;
      return;
    }
    if (lastTick === 0 || now - lastTick >= threshold) {
      lastTick = now;
      onFrame(now);
    }
    rafId = requestAnimationFrame(loop);
  };

  const sync = () => {
    if (disposed) return;
    if (document.hidden || reducedMotionMq?.matches) {
      stop();
    } else if (!rafId) {
      lastTick = 0;
      rafId = requestAnimationFrame(loop);
    }
  };

  sync();
  document.addEventListener("visibilitychange", sync);
  reducedMotionMq?.addEventListener("change", sync);

  return () => {
    disposed = true;
    stop();
    document.removeEventListener("visibilitychange", sync);
    reducedMotionMq?.removeEventListener("change", sync);
  };
}
