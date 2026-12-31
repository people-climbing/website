"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { CLIMBING_HOLD_COUNT, getClimbingHold } from "@/app/shop/climberAscii";
import {
  SHOP_PALETTES,
  getShopItemPalette,
  shopItemOrder,
} from "@/config/shop";
import styles from "./PageTransition.module.css";

const EXIT_DURATION_MS = 320;
const ENTER_DURATION_MS = 560;
const LOOP_WAVE_INTERVAL_MS = 570;
const WAVE_LIFETIME_MS = 1050;
const ROUTE_SLOW_LOOP_DELAY_MS = 420;
const MAX_LOADING_WAIT_MS = 12000;

const DEFAULT_PALETTE = {
  ascii: "#ffffff",
  wash: "rgba(255, 255, 255, 0.14)",
};

const VIDEOS_PALETTE = {
  ascii: "#dce8f5",
  wash: "rgba(150, 185, 225, 0.16)",
};

const PageTransitionContext = createContext(null);

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function normalizePathname(rawPath) {
  const cleaned = String(rawPath || "/").split(/[?#]/)[0] || "/";
  if (cleaned.length > 1 && cleaned.endsWith("/")) {
    return cleaned.slice(0, -1);
  }
  return cleaned;
}

function hashSlugToIndex(slug) {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return hash % SHOP_PALETTES.length;
}

/**
 * Pick a situational transition palette based on the destination route:
 * - `/shop/[slug]` uses that shirt's accent palette from SHOP_PALETTES
 * - `/videos` uses a cool subtle ice-white tint
 * - all other routes use crisp monochrome white
 */
function resolveTransitionPalette(targetPath) {
  const path = normalizePathname(targetPath);
  if (path.startsWith("/shop/")) {
    const slug = path.slice("/shop/".length).split("/")[0];
    if (slug) {
      const orderedIdx = shopItemOrder.indexOf(slug);
      const idx = orderedIdx !== -1 ? orderedIdx : hashSlugToIndex(slug);
      return getShopItemPalette(slug, idx);
    }
  }
  if (path === "/videos") {
    return VIDEOS_PALETTE;
  }
  return DEFAULT_PALETTE;
}

/**
 * Pick 2–3 distinct random MoonBoard holds staggered to sweep fast from the
 * bottom of the viewport out through the top.
 */
function buildTransitionHolds(compact = false) {
  const count = compact ? 2 : 3;
  const pool = Array.from({ length: CLIMBING_HOLD_COUNT }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Spread across shuffled horizontal lanes so holds don't stack on top of each other
  const lanes = compact ? [-18, 18] : [-24, 0, 24];
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }

  return Array.from({ length: count }, (_, idx) => {
    const jitterX = (Math.random() - 0.5) * 10;
    const xVw = Math.round((lanes[idx] + jitterX) * 10) / 10;
    const scale = Number((1.05 + Math.random() * 0.35).toFixed(2));
    const rotStart = Math.round((Math.random() - 0.5) * 20);
    const rotDrift = Math.round((Math.random() - 0.5) * 14);

    return {
      ascii: getClimbingHold(pool[idx % pool.length]),
      x: `${xVw}vw`,
      scale,
      rotStart: `${rotStart}deg`,
      rotEnd: `${rotStart + rotDrift}deg`,
      delayMs: compact ? idx * 160 : idx * 190,
      durationMs: compact ? 420 : 520,
    };
  });
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function waitForWindowLoad() {
  if (typeof window === "undefined" || document.readyState === "complete") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    window.addEventListener("load", resolve, { once: true });
  });
}

function waitForFontsReady() {
  if (typeof document === "undefined" || !document.fonts?.ready) {
    return Promise.resolve();
  }
  return document.fonts.ready.catch(() => {});
}

export function PageTransitionProvider({ children }) {
  const pathname = usePathname();
  const router = useRouter();

  // Start in "loading" on SSR / full reload so the veil covers the page from frame 0
  // until window load, fonts, and any route-specific loading locks (e.g. Monomo) finish.
  const [transition, setTransition] = useState(() => ({
    phase: "loading",
    palette: resolveTransitionPalette(pathname),
    waves: [],
  }));

  const phaseRef = useRef("loading");
  const pathnameRef = useRef(normalizePathname(pathname));
  const prevPathnameRef = useRef(normalizePathname(pathname));
  const loadingLocksRef = useRef(new Set());
  const waveIdRef = useRef(1);
  const exitTimerRef = useRef(null);
  const enterTimerRef = useRef(null);
  const slowLoopTimerRef = useRef(null);
  const loopIntervalRef = useRef(null);
  const maxWaitTimerRef = useRef(null);
  const rafRef = useRef(null);

  useIsomorphicLayoutEffect(() => {
    pathnameRef.current = normalizePathname(pathname);
  }, [pathname]);

  const stopLoopInterval = useCallback(() => {
    if (slowLoopTimerRef.current) {
      window.clearTimeout(slowLoopTimerRef.current);
      slowLoopTimerRef.current = null;
    }
    if (loopIntervalRef.current) {
      window.clearInterval(loopIntervalRef.current);
      loopIntervalRef.current = null;
    }
    if (maxWaitTimerRef.current) {
      window.clearTimeout(maxWaitTimerRef.current);
      maxWaitTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    stopLoopInterval();
    if (exitTimerRef.current) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (enterTimerRef.current) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, [stopLoopInterval]);

  const pushWave = useCallback(() => {
    const wave = {
      id: waveIdRef.current++,
      createdAt: Date.now(),
      holds: buildTransitionHolds(false),
    };
    setTransition((prev) => {
      const cutoff = wave.createdAt - WAVE_LIFETIME_MS;
      const kept = prev.waves.filter((w) => w.createdAt >= cutoff).slice(-2);
      return {
        ...prev,
        waves: [...kept, wave],
      };
    });
  }, []);

  const beginEnterPhase = useCallback(
    (overridePalette = null, spawnFreshWave = false) => {
      stopLoopInterval();
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (enterTimerRef.current) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }

      phaseRef.current = "entering";

      const freshWave = spawnFreshWave
        ? {
            id: waveIdRef.current++,
            createdAt: Date.now(),
            holds: buildTransitionHolds(true),
          }
        : null;

      setTransition((prev) => ({
        ...prev,
        phase: "entering",
        ...(overridePalette ? { palette: overridePalette } : {}),
        ...(freshWave ? { waves: [freshWave] } : {}),
      }));

      enterTimerRef.current = window.setTimeout(() => {
        enterTimerRef.current = null;
        // If a loading lock appeared during the enter dissolve, hold instead of hiding
        if (loadingLocksRef.current.size > 0) return;
        phaseRef.current = "idle";
        setTransition((prev) => ({
          ...prev,
          phase: "idle",
          waves: [],
        }));
      }, ENTER_DURATION_MS);
    },
    [stopLoopInterval]
  );

  const startHoldLoop = useCallback(
    (overridePalette = null, immediateWave = false) => {
      if (enterTimerRef.current) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }
      if (slowLoopTimerRef.current) {
        window.clearTimeout(slowLoopTimerRef.current);
        slowLoopTimerRef.current = null;
      }

      phaseRef.current = "loading";

      const initialWave = immediateWave
        ? {
            id: waveIdRef.current++,
            createdAt: Date.now(),
            holds: buildTransitionHolds(false),
          }
        : null;

      setTransition((prev) => ({
        ...prev,
        phase: "loading",
        ...(overridePalette ? { palette: overridePalette } : {}),
        ...(initialWave
          ? {
              waves: [
                ...prev.waves
                  .filter((w) => Date.now() - w.createdAt < WAVE_LIFETIME_MS)
                  .slice(-2),
                initialWave,
              ],
            }
          : {}),
      }));

      if (!loopIntervalRef.current) {
        loopIntervalRef.current = window.setInterval(() => {
          if (document.hidden) return;
          pushWave();
        }, LOOP_WAVE_INTERVAL_MS);
      }

      if (!maxWaitTimerRef.current) {
        maxWaitTimerRef.current = window.setTimeout(() => {
          maxWaitTimerRef.current = null;
          loadingLocksRef.current.clear();
          if (phaseRef.current === "loading" || phaseRef.current === "exiting") {
            beginEnterPhase();
          }
        }, MAX_LOADING_WAIT_MS);
      }
    },
    [pushWave, beginEnterPhase]
  );

  const acquireLoadingLock = useCallback(
    (lockId) => {
      if (!lockId || prefersReducedMotion()) return;
      loadingLocksRef.current.add(lockId);

      // If we are idle (e.g. direct page load / refresh) or entering, start looping holds immediately
      if (phaseRef.current === "idle" || phaseRef.current === "entering") {
        const palette = resolveTransitionPalette(pathnameRef.current);
        startHoldLoop(palette, true);
      }
    },
    [startHoldLoop]
  );

  const releaseLoadingLock = useCallback(
    (lockId) => {
      if (!lockId) return;
      loadingLocksRef.current.delete(lockId);

      if (loadingLocksRef.current.size === 0 && phaseRef.current === "loading") {
        // Wait one frame so newly loaded content commits before dissolving the veil
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          if (
            loadingLocksRef.current.size === 0 &&
            phaseRef.current === "loading"
          ) {
            beginEnterPhase();
          }
        });
      }
    },
    [beginEnterPhase]
  );

  const navigate = useCallback(
    (href) => {
      if (!href) return;

      const currentNorm = pathnameRef.current;
      const targetNorm = normalizePathname(href);
      if (targetNorm === currentNorm) return;

      if (prefersReducedMotion()) {
        router.push(href);
        return;
      }

      clearAllTimers();

      const palette = resolveTransitionPalette(targetNorm);
      const firstWave = {
        id: waveIdRef.current++,
        createdAt: Date.now(),
        holds: buildTransitionHolds(false),
      };

      phaseRef.current = "exiting";

      setTransition({
        phase: "exiting",
        palette,
        waves: [firstWave],
      });

      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        router.push(href);

        // If the destination route takes longer than usual to load, keep holds looping
        slowLoopTimerRef.current = window.setTimeout(() => {
          slowLoopTimerRef.current = null;
          if (phaseRef.current === "exiting") {
            startHoldLoop(null, true);
          }
        }, ROUTE_SLOW_LOOP_DELAY_MS);
      }, EXIT_DURATION_MS);
    },
    [router, clearAllTimers, startHoldLoop]
  );

  // Trigger enter reveal (or hold loop if the new page acquired a loading lock) on pathname change
  useEffect(() => {
    const nextNorm = normalizePathname(pathname);
    if (nextNorm === prevPathnameRef.current) return;
    prevPathnameRef.current = nextNorm;

    if (exitTimerRef.current) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (prefersReducedMotion()) {
      clearAllTimers();
      phaseRef.current = "idle";
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        setTransition((prev) =>
          prev.phase === "idle"
            ? prev
            : { phase: "idle", palette: DEFAULT_PALETTE, waves: [] }
        );
      });
      return;
    }

    const palette = resolveTransitionPalette(nextNorm);

    if (phaseRef.current === "exiting" || phaseRef.current === "loading") {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      // Allow the new route's layout effects to acquire any loading lock before dissolving
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (loadingLocksRef.current.size > 0) {
          startHoldLoop(palette, phaseRef.current !== "loading");
        } else {
          beginEnterPhase();
        }
      });
    } else {
      // Browser back/forward or unintercepted navigation
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (loadingLocksRef.current.size > 0) {
          startHoldLoop(palette, true);
        } else {
          beginEnterPhase(palette, true);
        }
      });
    }
  }, [pathname, clearAllTimers, startHoldLoop, beginEnterPhase]);

  // Capture internal anchor clicks so every Next.js <Link> triggers the hold transition
  useEffect(() => {
    const handleDocumentClick = (event) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!anchor) return;

      if (anchor.hasAttribute("download")) return;
      const anchorTarget = anchor.getAttribute("target");
      if (anchorTarget && anchorTarget !== "_self") return;
      if (anchor.dataset.noTransition === "true") return;
      // Respect ShopGrid mobile carousel's focus-first tap behavior on unfocused slides
      if (anchor.dataset.focused === "false") return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;

      let parsed;
      try {
        parsed = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (parsed.origin !== window.location.origin) return;

      const nextHref = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      const currentNorm = normalizePathname(window.location.pathname);
      const nextNorm = normalizePathname(parsed.pathname);

      if (nextNorm === currentNorm) return;

      if (prefersReducedMotion()) return;

      event.preventDefault();

      navigate(nextHref);
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [navigate]);

  // Hold the loading overlay on initial page load / reload until the document,
  // fonts, and any route-level loading locks (like Monomo / 3D models) are ready.
  useEffect(() => {
    if (prefersReducedMotion()) {
      clearAllTimers();
      loadingLocksRef.current.clear();
      phaseRef.current = "idle";
      const rafId = requestAnimationFrame(() => {
        setTransition((prev) =>
          prev.phase === "idle"
            ? prev
            : { phase: "idle", palette: DEFAULT_PALETTE, waves: [] }
        );
      });
      return () => cancelAnimationFrame(rafId);
    }

    let cancelled = false;
    let rafA = null;
    let rafB = null;
    const locks = loadingLocksRef.current;
    const initialLockId = "page-initial-load";

    locks.add(initialLockId);
    const initialPalette = resolveTransitionPalette(pathnameRef.current);
    const startRaf = requestAnimationFrame(() => {
      if (cancelled) return;
      startHoldLoop(initialPalette, true);
    });

    Promise.all([waitForWindowLoad(), waitForFontsReady()]).then(() => {
      if (cancelled) return;
      // Wait two frames so hydrated children have mounted and acquired any route locks
      rafA = requestAnimationFrame(() => {
        rafA = null;
        if (cancelled) return;
        rafB = requestAnimationFrame(() => {
          rafB = null;
          if (cancelled) return;
          releaseLoadingLock(initialLockId);
        });
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(startRaf);
      if (rafA !== null) cancelAnimationFrame(rafA);
      if (rafB !== null) cancelAnimationFrame(rafB);
      locks.delete(initialLockId);
    };
  }, [clearAllTimers, startHoldLoop, releaseLoadingLock]);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const value = useMemo(
    () => ({
      navigate,
      acquireLoadingLock,
      releaseLoadingLock,
    }),
    [navigate, acquireLoadingLock, releaseLoadingLock]
  );

  const isActive = transition.phase !== "idle";

  return (
    <PageTransitionContext.Provider value={value}>
      {children}

      {isActive && (
        <div
          className={styles.overlay}
          data-phase={transition.phase}
          style={{
            "--tx-wash": transition.palette.wash,
          }}
          aria-hidden="true"
        >
          <div className={styles.veil} />
          <div className={styles.wash} />
          <div className={styles.holdsStage}>
            {transition.waves.flatMap((wave) =>
              wave.holds.map((hold, idx) => (
                <pre
                  key={`${wave.id}-${idx}`}
                  className={styles.holdItem}
                  style={{
                    color: transition.palette.ascii,
                    "--hold-x": hold.x,
                    "--hold-scale": hold.scale,
                    "--hold-rot-start": hold.rotStart,
                    "--hold-rot-end": hold.rotEnd,
                    animationDelay: `${hold.delayMs}ms`,
                    animationDuration: `${hold.durationMs}ms`,
                  }}
                >
                  {hold.ascii}
                </pre>
              ))
            )}
          </div>
        </div>
      )}
    </PageTransitionContext.Provider>
  );
}

export function usePageTransition() {
  const ctx = useContext(PageTransitionContext);
  if (!ctx) {
    throw new Error(
      "usePageTransition must be used within a PageTransitionProvider"
    );
  }
  return ctx;
}

/**
 * Reusable hook for any page or feature that loads heavy async assets
 * (e.g. 3D GLTF models, Stripe Elements, etc.). While `isLoading` is true,
 * the MoonBoard hold transition smoothly loops until loading finishes.
 */
export function usePageLoadingLock(isLoading, lockId) {
  const { acquireLoadingLock, releaseLoadingLock } = usePageTransition();

  useIsomorphicLayoutEffect(() => {
    if (!isLoading) return;
    acquireLoadingLock(lockId);
    return () => {
      releaseLoadingLock(lockId);
    };
  }, [isLoading, lockId, acquireLoadingLock, releaseLoadingLock]);
}
