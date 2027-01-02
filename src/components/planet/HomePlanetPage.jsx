"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Canvas } from "@react-three/fiber";

import SiteHeader from "@/components/layout/SiteHeader";
import { useCartOpen } from "@/components/shop/CartProvider";
import {
  usePageLoadingLock,
  usePageTransition,
} from "@/components/layout/PageTransition";
import HomePlanetScene from "@/components/planet/HomePlanetScene";
import {
  DIRECTION_SECTORS,
  PLANET_SPOTS,
  buildMailtoHref,
} from "@/config/planet";
import {
  MOBILE_MEDIA_QUERY,
  isInteractiveEventTarget,
  useDocumentHidden,
  useMediaQuery,
} from "@/hooks/useBrowserState";
import useSelectSfx from "@/hooks/useSelectSfx";

import spotStyles from "@/components/layout/SpotLabel.module.css";
import styles from "./HomePlanetPage.module.css";

const DIRECTION_CURSORS = Array.from({ length: DIRECTION_SECTORS }, (_, idx) => {
  const deg = (idx * 360) / DIRECTION_SECTORS;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><g transform="rotate(${deg} 16 16)"><path d="M27 16 L10 8 L14.5 16 L10 24 Z" fill="#ffffff" stroke="#080a10" stroke-width="2" stroke-linejoin="round"/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, auto`;
});

const CONTACT_MAILTO_HREF = buildMailtoHref(PLANET_SPOTS.find((s) => s.email));
const LANDMARK_SFX_OPTIONS = {
  url: "/sounds/select_012.wav",
  // Level-matched (~-24.9 dBFS RMS / -13.6 dBFS peak) to /sounds/select.wav at 0.3 gain
  gain: 0.21,
};
const CANVAS_DPR = [1, 1.5];
const CANVAS_PERF = { min: 0.5 };
const CANVAS_GL = {
  alpha: true,
  antialias: false,
  powerPreference: "high-performance",
};

function openMailtoInNewWindow(href) {
  if (!href || typeof window === "undefined") return;
  window.open(href, "_blank", "noopener,noreferrer,width=720,height=640");
}

export default function HomePlanetPage() {
  const isCartOpen = useCartOpen();
  const { navigate } = usePageTransition();

  const [activeSpot, setActiveSpot] = useState(null);
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const isTabHidden = useDocumentHidden();
  const [planetReady, setPlanetReady] = useState(false);

  const stageRef = useRef(null);
  const spotAnchorRef = useRef(null);
  const activeSpotRef = useRef(null);
  const isMobileRef = useRef(false);
  const dirSectorRef = useRef(null);
  const lastActivateRef = useRef(0);
  const suppressNextClickRef = useRef(false);

  // Shared mutable input state read by R3F's useFrame at 60fps with zero re-renders
  const inputRef = useRef({
    mouseX: 0,
    mouseY: 0,
    mouseActive: false,
    uiPaused: false,
    keyboardLockedMouseX: null,
    keyboardLockedMouseY: null,
    keys: {
      up: false,
      down: false,
      left: false,
      right: false,
    },
    touchDragging: false,
    touchVx: 0,
    touchVz: 0,
    flickVx: 0,
    flickVz: 0,
  });

  const touchGestureRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    startTime: 0,
    velX: 0,
    velY: 0,
    isDragging: false,
  });

  const applyStageCursor = useCallback(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    if (
      activeSpotRef.current &&
      (activeSpotRef.current.route || activeSpotRef.current.email)
    ) {
      stageEl.style.cursor = "pointer";
    } else if (!isMobileRef.current && dirSectorRef.current !== null) {
      stageEl.style.cursor = DIRECTION_CURSORS[dirSectorRef.current];
    } else {
      stageEl.style.cursor = "auto";
    }
  }, []);

  const handleDirectionChange = useCallback(
    (dirSector) => {
      dirSectorRef.current = dirSector;
      applyStageCursor();
    },
    [applyStageCursor]
  );

  const handleSpotOverlayY = useCallback((topPx) => {
    const anchorEl = spotAnchorRef.current;
    if (!anchorEl) return;
    anchorEl.style.top = topPx === null ? "" : `${topPx}px`;
  }, []);

  useEffect(() => {
    activeSpotRef.current = activeSpot;
    applyStageCursor();
  }, [activeSpot, applyStageCursor]);

  useEffect(() => {
    isMobileRef.current = isMobile;
    applyStageCursor();
  }, [isMobile, applyStageCursor]);

  usePageLoadingLock(!planetReady, "home-planet", 10000);
  useSelectSfx(
    activeSpot?.id ?? null,
    isCartOpen || !planetReady,
    LANDMARK_SFX_OPTIONS
  );

  const handlePlanetReady = useCallback(() => {
    setPlanetReady(true);
  }, []);

  const clearMovementInputs = useCallback(() => {
    const inp = inputRef.current;
    inp.keys.up = false;
    inp.keys.down = false;
    inp.keys.left = false;
    inp.keys.right = false;
    inp.mouseActive = false;
    inp.touchDragging = false;
    inp.touchVx = 0;
    inp.touchVz = 0;
    inp.flickVx = 0;
    inp.flickVz = 0;
    handleDirectionChange(null);
  }, [handleDirectionChange]);

  const activateSpot = useCallback(
    (spot) => {
      const targetSpot = spot || activeSpotRef.current;
      if (!targetSpot) return;

      const now = performance.now();
      if (now - lastActivateRef.current < 380) return;
      lastActivateRef.current = now;

      clearMovementInputs();

      if (targetSpot.route) {
        navigate(targetSpot.route);
        return;
      }

      if (targetSpot.email) {
        openMailtoInNewWindow(buildMailtoHref(targetSpot));
      }
    },
    [clearMovementInputs, navigate]
  );

  // Keyboard navigation: Arrow keys + WASD to walk, Enter / Space to activate spot
  useEffect(() => {
    const setKeyState = (key, pressed) => {
      const k = inputRef.current.keys;
      switch (key) {
        case "ArrowUp":
        case "w":
        case "W":
          k.up = pressed;
          return true;
        case "ArrowDown":
        case "s":
        case "S":
          k.down = pressed;
          return true;
        case "ArrowLeft":
        case "a":
        case "A":
          k.left = pressed;
          return true;
        case "ArrowRight":
        case "d":
        case "D":
          k.right = pressed;
          return true;
        default:
          return false;
      }
    };

    const handleKeyDown = (e) => {
      if (isCartOpen) return;
      if (isInteractiveEventTarget(e.target, false)) {
        return;
      }

      if (setKeyState(e.key, true)) {
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
        }
        const inp = inputRef.current;
        inp.mouseActive = false;
        inp.keyboardLockedMouseX = inp.mouseX;
        inp.keyboardLockedMouseY = inp.mouseY;
        return;
      }

      if ((e.key === "Enter" || e.key === " ") && activeSpotRef.current) {
        if (isInteractiveEventTarget(e.target, true)) {
          return;
        }
        e.preventDefault();
        activateSpot(activeSpotRef.current);
      }
    };

    const handleKeyUp = (e) => {
      setKeyState(e.key, false);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", clearMovementInputs);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", clearMovementInputs);
    };
  }, [isCartOpen, activateSpot, clearMovementInputs]);

  // Pointer handlers on the 3D stage:
  // - Mouse: position around Monomo steers in 4 directions; hover on Monomo stops; click activates spot
  // - Touch: swipe/drag walks smoothly with flick momentum; tap activates spot
  const handleStagePointerDown = useCallback(
    (e) => {
      if (isCartOpen) return;
      if (e.pointerType === "mouse") return;

      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore if pointer cannot be captured
      }

      const now = performance.now();
      const inp = inputRef.current;
      inp.mouseActive = false;
      inp.flickVx = 0;
      inp.flickVz = 0;

      const g = touchGestureRef.current;
      g.active = true;
      g.pointerId = e.pointerId;
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      g.lastTime = now;
      g.startTime = now;
      g.velX = 0;
      g.velY = 0;
      g.isDragging = false;
    },
    [isCartOpen]
  );

  const handleStagePointerMove = useCallback(
    (e) => {
      if (isCartOpen) return;
      const inp = inputRef.current;

      if (e.pointerType === "mouse") {
        if (inp.keyboardLockedMouseX !== null) {
          const moved = Math.hypot(
            e.clientX - inp.keyboardLockedMouseX,
            e.clientY - inp.keyboardLockedMouseY
          );
          if (moved < 8) return;
          inp.keyboardLockedMouseX = null;
          inp.keyboardLockedMouseY = null;
        }
        inp.mouseX = e.clientX;
        inp.mouseY = e.clientY;
        inp.mouseActive = true;
        return;
      }

      const g = touchGestureRef.current;
      if (!g.active || g.pointerId !== e.pointerId) return;

      const now = performance.now();
      const dtMs = Math.max(8, now - g.lastTime);
      const stepDx = e.clientX - g.lastX;
      const stepDy = e.clientY - g.lastY;
      g.velX = g.velX * 0.45 + (stepDx / dtMs) * 0.55;
      g.velY = g.velY * 0.45 + (stepDy / dtMs) * 0.55;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      g.lastTime = now;

      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const dist = Math.hypot(dx, dy);

      if (!g.isDragging && dist > 12) {
        g.isDragging = true;
      }

      if (g.isDragging) {
        const strength = Math.min(1, Math.max(0.32, (dist - 10) / 48));
        inp.touchDragging = true;
        inp.touchVx = (dx / dist) * strength;
        inp.touchVz = (dy / dist) * strength;
      }
    },
    [isCartOpen]
  );

  const handleStagePointerCancel = useCallback(() => {
    touchGestureRef.current.active = false;
    touchGestureRef.current.pointerId = null;
    touchGestureRef.current.isDragging = false;
    const inp = inputRef.current;
    inp.touchDragging = false;
    inp.touchVx = 0;
    inp.touchVz = 0;
  }, []);

  const handleStagePointerUp = useCallback(
    (e) => {
      if (e.pointerType === "mouse") return;
      const g = touchGestureRef.current;
      if (!g.active || g.pointerId !== e.pointerId) return;

      const now = performance.now();
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const dist = Math.hypot(dx, dy);
      const elapsed = now - g.startTime;
      const wasDragging = g.isDragging || dist > 14;
      const { velX, velY } = g;

      handleStagePointerCancel();

      if (isCartOpen) return;

      if (wasDragging) {
        suppressNextClickRef.current = true;
        const vMag = Math.hypot(velX, velY);
        if (vMag > 0.16) {
          const boost = Math.min(1.05, vMag * 0.95);
          const inp = inputRef.current;
          inp.flickVx = (velX / vMag) * boost;
          inp.flickVz = (velY / vMag) * boost;
        }
      } else if (elapsed < 420 && activeSpotRef.current) {
        suppressNextClickRef.current = true;
        activateSpot(activeSpotRef.current);
      }
    },
    [isCartOpen, activateSpot, handleStagePointerCancel]
  );

  const handleStagePointerLeave = useCallback(
    (e) => {
      if (e.pointerType !== "mouse") return;
      inputRef.current.mouseActive = false;
      handleDirectionChange(null);
    },
    [handleDirectionChange]
  );

  const handleStageClick = useCallback(() => {
    if (isCartOpen) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (activeSpotRef.current) {
      activateSpot(activeSpotRef.current);
    }
  }, [isCartOpen, activateSpot]);

  const handleSpotClick = useCallback(
    (spot) => {
      if (isCartOpen) return;
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        return;
      }
      if (activeSpotRef.current && activeSpotRef.current.id === spot.id) {
        activateSpot(spot);
      }
    },
    [isCartOpen, activateSpot]
  );

  const pauseMouseForUi = useCallback(() => {
    inputRef.current.uiPaused = true;
  }, []);

  const resumeMouseForUi = useCallback(() => {
    inputRef.current.uiPaused = false;
  }, []);

  const stopBubble = useCallback((e) => {
    e.stopPropagation();
  }, []);

  const activeMailtoHref = activeSpot?.email
    ? buildMailtoHref(activeSpot)
    : null;

  return (
    <main className={styles.main}>
      <div
        className={styles.headerGuard}
        onPointerEnter={pauseMouseForUi}
        onPointerLeave={resumeMouseForUi}
      >
        <SiteHeader fixed showCart />
      </div>

      {/* Semantic / screen-reader navigation mirrors Monomo's interactive 3D planet */}
      <section className={styles.srOnly} aria-label="Primary navigation">
        <h1>ppl climbing</h1>
        <nav aria-label="Primary">
          <Link href="/videos">videos</Link>
          <Link href="/shop">shop</Link>
          <a
            href={CONTACT_MAILTO_HREF}
            target="_blank"
            rel="noopener noreferrer"
            data-no-transition="true"
          >
            email hello@pplclimb.ing
          </a>
        </nav>
      </section>

      {/* Interactive 3D ASCII Katamari Home Planet stage */}
      <div
        ref={stageRef}
        className={styles.stage}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
        onPointerLeave={handleStagePointerLeave}
        onClick={handleStageClick}
      >
        <Canvas
          shadows
          dpr={CANVAS_DPR}
          frameloop={isTabHidden || isCartOpen ? "demand" : "always"}
          performance={CANVAS_PERF}
          gl={CANVAS_GL}
        >
          <Suspense fallback={null}>
            <HomePlanetScene
              inputRef={inputRef}
              activeSpotId={activeSpot?.id || null}
              onActiveSpotChange={setActiveSpot}
              onDirectionChange={handleDirectionChange}
              onSpotOverlayY={handleSpotOverlayY}
              onSpotClick={handleSpotClick}
              onMonomoClick={handleStageClick}
              onReady={handlePlanetReady}
              disabled={isCartOpen || !planetReady}
              isMobile={isMobile}
            />
          </Suspense>
        </Canvas>
      </div>

      {/* Active spot glowing label — centered between planet top & bottom on desktop, viewport-centered on mobile */}
      <div
        ref={spotAnchorRef}
        className={styles.spotAnchor}
        aria-live="polite"
        onPointerEnter={pauseMouseForUi}
        onPointerLeave={resumeMouseForUi}
      >
        {activeSpot &&
          (activeSpot.route ? (
            <Link
              key={activeSpot.id}
              href={activeSpot.route}
              className={spotStyles.spotLabel}
              style={{ "--spot-accent": activeSpot.accent }}
              onPointerDown={stopBubble}
              onPointerUp={stopBubble}
              onClick={stopBubble}
            >
              {activeSpot.title}
            </Link>
          ) : activeMailtoHref ? (
            <a
              key={activeSpot.id}
              href={activeMailtoHref}
              target="_blank"
              rel="noopener noreferrer"
              data-no-transition="true"
              className={spotStyles.spotLabel}
              style={{ "--spot-accent": activeSpot.accent }}
              aria-label={`Contact ${activeSpot.email}`}
              onPointerDown={stopBubble}
              onPointerUp={stopBubble}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                clearMovementInputs();
                openMailtoInNewWindow(activeMailtoHref);
              }}
            >
              {activeSpot.title}
            </a>
          ) : (
            <span
              key={activeSpot.id}
              className={`${spotStyles.spotLabel} ${spotStyles.spotLabelStatic}`}
              style={{ "--spot-accent": activeSpot.accent }}
            >
              {activeSpot.title}
            </span>
          ))}
      </div>
    </main>
  );
}
