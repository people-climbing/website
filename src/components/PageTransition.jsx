"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { CLIMBING_HOLDS } from "@/app/shop/climberAscii";
import { SHOP_PALETTES, shopItemOrder } from "@/config/shop";
import styles from "./PageTransition.module.css";

const EXIT_DURATION_MS = 235;
const ENTER_DURATION_MS = 350;
const SWAP_TIMEOUT_MS = 1200;

const DEFAULT_PALETTE = {
  ascii: "#ffffff",
  wash: "rgba(255, 255, 255, 0.14)",
};

const VIDEOS_PALETTE = {
  ascii: "#dce8f5",
  wash: "rgba(150, 185, 225, 0.16)",
};

const PageTransitionContext = createContext(null);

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
      return SHOP_PALETTES[idx % SHOP_PALETTES.length];
    }
  }
  if (path === "/videos") {
    return VIDEOS_PALETTE;
  }
  return DEFAULT_PALETTE;
}

/**
 * Pick 3 distinct random MoonBoard holds staggered to sweep from the bottom of
 * the viewport out through the top across the full transition window (~580ms).
 */
function buildTransitionHolds(compact = false) {
  const count = compact ? 2 : 3;
  const pool = Array.from({ length: CLIMBING_HOLDS.length }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Spread across shuffled horizontal lanes so holds don't stack on top of each other
  const lanes = compact ? [-16, 16] : [-24, 0, 24];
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
      ascii: CLIMBING_HOLDS[pool[idx % pool.length]],
      x: `${xVw}vw`,
      scale,
      rotStart: `${rotStart}deg`,
      rotEnd: `${rotStart + rotDrift}deg`,
      delayMs: compact ? idx * 75 : idx * 95,
      durationMs: compact ? 275 : 390,
    };
  });
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function PageTransitionProvider({ children }) {
  const pathname = usePathname();
  const router = useRouter();

  const [transition, setTransition] = useState({
    phase: "idle",
    palette: DEFAULT_PALETTE,
    holds: [],
    runId: 0,
  });

  const phaseRef = useRef("idle");
  const prevPathnameRef = useRef(normalizePathname(pathname));
  const exitTimerRef = useRef(null);
  const enterTimerRef = useRef(null);
  const swapFallbackTimerRef = useRef(null);
  const rafRef = useRef(null);
  const runIdCounterRef = useRef(1);

  const clearAllTimers = useCallback(() => {
    if (exitTimerRef.current) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (enterTimerRef.current) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (swapFallbackTimerRef.current) {
      window.clearTimeout(swapFallbackTimerRef.current);
      swapFallbackTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const beginEnterPhase = useCallback(
    (overridePalette = null, spawnFreshHolds = false) => {
      if (swapFallbackTimerRef.current) {
        window.clearTimeout(swapFallbackTimerRef.current);
        swapFallbackTimerRef.current = null;
      }
      if (enterTimerRef.current) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }

      phaseRef.current = "entering";
      const nextHolds = spawnFreshHolds ? buildTransitionHolds(true) : null;
      const nextRunId = spawnFreshHolds ? runIdCounterRef.current++ : null;

      setTransition((prev) => ({
        ...prev,
        phase: "entering",
        ...(overridePalette ? { palette: overridePalette } : {}),
        ...(nextHolds ? { holds: nextHolds, runId: nextRunId } : {}),
      }));

      enterTimerRef.current = window.setTimeout(() => {
        enterTimerRef.current = null;
        phaseRef.current = "idle";
        setTransition((prev) => ({
          ...prev,
          phase: "idle",
        }));
      }, ENTER_DURATION_MS);
    },
    []
  );

  const navigate = useCallback(
    (href, options = {}) => {
      if (!href) return;

      const currentNorm = normalizePathname(pathname);
      const targetNorm = normalizePathname(href);
      if (targetNorm === currentNorm) return;

      if (prefersReducedMotion()) {
        router.push(href);
        return;
      }

      clearAllTimers();

      const palette = options.palette || resolveTransitionPalette(targetNorm);
      const holds = buildTransitionHolds(false);
      const nextRunId = runIdCounterRef.current++;

      phaseRef.current = "exiting";

      setTransition({
        phase: "exiting",
        palette,
        holds,
        runId: nextRunId,
      });

      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        router.push(href);

        // Safety net so the overlay never stays stuck if navigation is aborted
        swapFallbackTimerRef.current = window.setTimeout(() => {
          swapFallbackTimerRef.current = null;
          if (phaseRef.current === "exiting") {
            beginEnterPhase();
          }
        }, SWAP_TIMEOUT_MS);
      }, EXIT_DURATION_MS);
    },
    [pathname, router, clearAllTimers, beginEnterPhase]
  );

  // Trigger enter reveal whenever pathname changes (both navigated & browser back/forward)
  useEffect(() => {
    const nextNorm = normalizePathname(pathname);
    if (nextNorm === prevPathnameRef.current) return;
    prevPathnameRef.current = nextNorm;

    if (prefersReducedMotion()) {
      clearAllTimers();
      phaseRef.current = "idle";
      return;
    }

    if (phaseRef.current === "exiting") {
      // Wait one paint frame for the newly mounted route before dissolving the veil
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        beginEnterPhase();
      });
    } else {
      // Browser back/forward or unintercepted navigation
      const palette = resolveTransitionPalette(nextNorm);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        beginEnterPhase(palette, true);
      });
    }
  }, [pathname, clearAllTimers, beginEnterPhase]);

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
      event.stopPropagation();

      navigate(nextHref);
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [navigate]);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const value = useMemo(
    () => ({
      navigate,
      isTransitioning: transition.phase !== "idle",
    }),
    [navigate, transition.phase]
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
            {transition.holds.map((hold, idx) => (
              <pre
                key={`${transition.runId}-${idx}`}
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
            ))}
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
