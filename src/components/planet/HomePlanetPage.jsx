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

import SiteHeader from "@/components/SiteHeader";
import PageHint from "@/components/PageHint";
import { useCart } from "@/components/CartProvider";
import { usePageTransition } from "@/components/PageTransition";
import HomePlanetScene from "@/components/planet/HomePlanetScene";
import { PLANET_SPOTS, buildMailtoHref } from "@/config/planet";

import styles from "./HomePlanetPage.module.css";

const MOBILE_MEDIA_QUERY = "(max-width: 850px), (pointer: coarse)";

function openMailtoInNewWindow(href) {
  if (!href || typeof window === "undefined") return;
  window.open(href, "_blank", "noopener,noreferrer,width=720,height=640");
}

export default function HomePlanetPage() {
  const { isOpen: isCartOpen } = useCart();
  const { navigate } = usePageTransition();

  const [activeSpot, setActiveSpot] = useState(null);
  const [moveDir, setMoveDir] = useState("stopped");
  const [isMobile, setIsMobile] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);

  const activeSpotRef = useRef(null);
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
    charScreenX: 0,
    charScreenY: 0,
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

  useEffect(() => {
    activeSpotRef.current = activeSpot;
  }, [activeSpot]);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const handleVisibility = () => setIsTabHidden(document.hidden);
    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Show pointer cursor when Monomo is parked at an active spot
  useEffect(() => {
    document.body.style.cursor = activeSpot ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [activeSpot]);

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
  }, []);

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

  const handleDirectionChange = useCallback((dir) => {
    setMoveDir(dir);
  }, []);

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
      if (
        e.target instanceof HTMLElement &&
        (e.target.tagName === "INPUT" ||
          e.target.tagName === "TEXTAREA" ||
          e.target.isContentEditable)
      ) {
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
        if (e.target instanceof HTMLElement && e.target.closest("a, button")) {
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

      const now = performance.now();
      const inp = inputRef.current;
      inp.mouseActive = false;
      inp.flickVx = 0;
      inp.flickVz = 0;

      touchGestureRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        startTime: now,
        velX: 0,
        velY: 0,
        isDragging: false,
      };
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
        const strength = Math.min(1, Math.max(0.2, (dist - 10) / 68));
        inp.touchDragging = true;
        inp.touchVx = (dx / dist) * strength;
        inp.touchVz = (dy / dist) * strength;
      }
    },
    [isCartOpen]
  );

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

      g.active = false;
      g.pointerId = null;
      g.isDragging = false;

      const inp = inputRef.current;
      inp.touchDragging = false;
      inp.touchVx = 0;
      inp.touchVz = 0;

      if (isCartOpen) return;

      if (wasDragging) {
        suppressNextClickRef.current = true;
        const vMag = Math.hypot(g.velX, g.velY);
        if (vMag > 0.16) {
          const boost = Math.min(1.05, vMag * 0.95);
          inp.flickVx = (g.velX / vMag) * boost;
          inp.flickVz = (g.velY / vMag) * boost;
        }
      } else if (elapsed < 420 && activeSpotRef.current) {
        suppressNextClickRef.current = true;
        activateSpot(activeSpotRef.current);
      }
    },
    [isCartOpen, activateSpot]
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

  const handleStagePointerLeave = useCallback((e) => {
    if (e.pointerType !== "mouse") return;
    inputRef.current.mouseActive = false;
  }, []);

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

  const handleMonomoClick = useCallback(() => {
    if (isCartOpen) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (activeSpotRef.current) {
      activateSpot(activeSpotRef.current);
    }
  }, [isCartOpen, activateSpot]);

  const pauseMouseForUi = useCallback(() => {
    inputRef.current.uiPaused = true;
  }, []);

  const resumeMouseForUi = useCallback(() => {
    inputRef.current.uiPaused = false;
  }, []);

  const stopBubble = useCallback((e) => {
    e.stopPropagation();
  }, []);

  const cardInner = activeSpot ? (
    <>
      <div className={styles.spotTitle}>{activeSpot.title}</div>
      <div className={styles.spotAction}>
        {isMobile ? "TAP TO OPEN" : "CLICK OR PRESS ENTER TO OPEN"}
      </div>
    </>
  ) : null;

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
            href={buildMailtoHref(PLANET_SPOTS.find((s) => s.email))}
            target="_blank"
            rel="noopener noreferrer"
            data-no-transition="true"
          >
            email hello@pplclimb.ing
          </a>
        </nav>
      </section>

      {/* Standardized control hint */}
      <PageHint>
        {isMobile ? (
          <>
            drag to walk monomo
            <br />
            tap to enter
          </>
        ) : (
          "move mouse around monomo or use arrow keys · hover monomo to stop"
        )}
      </PageHint>

      {/* Subtle 4-directional Katamari movement chevrons */}
      <div className={styles.directionHud} aria-hidden="true">
        <span
          className={`${styles.chevron} ${styles.chevronUp} ${
            moveDir === "up" ? styles.chevronActive : ""
          }`}
        >
          ▲
        </span>
        <span
          className={`${styles.chevron} ${styles.chevronDown} ${
            moveDir === "down" ? styles.chevronActive : ""
          }`}
        >
          ▼
        </span>
        <span
          className={`${styles.chevron} ${styles.chevronLeft} ${
            moveDir === "left" ? styles.chevronActive : ""
          }`}
        >
          ◄
        </span>
        <span
          className={`${styles.chevron} ${styles.chevronRight} ${
            moveDir === "right" ? styles.chevronActive : ""
          }`}
        >
          ►
        </span>
      </div>

      {/* Interactive 3D ASCII Katamari Home Planet stage */}
      <div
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
          dpr={[1, 1.5]}
          frameloop={isTabHidden ? "demand" : "always"}
          performance={{ min: 0.5 }}
          gl={{
            alpha: true,
            antialias: false,
            powerPreference: "high-performance",
          }}
        >
          <Suspense fallback={null}>
            <HomePlanetScene
              inputRef={inputRef}
              activeSpotId={activeSpot?.id || null}
              onActiveSpotChange={setActiveSpot}
              onDirectionChange={handleDirectionChange}
              onSpotClick={handleSpotClick}
              onMonomoClick={handleMonomoClick}
              disabled={isCartOpen}
            />
          </Suspense>
        </Canvas>
      </div>

      {/* Active spot callout card — navigates to /videos, /shop, or opens mailto in a new tab */}
      <div
        className={styles.spotAnchor}
        aria-live="polite"
        onPointerEnter={pauseMouseForUi}
        onPointerLeave={resumeMouseForUi}
      >
        {activeSpot &&
          (activeSpot.route ? (
            <Link
              href={activeSpot.route}
              className={styles.spotCard}
              style={{ "--spot-accent": activeSpot.accent }}
              onPointerDown={stopBubble}
              onPointerUp={stopBubble}
              onClick={stopBubble}
            >
              {cardInner}
            </Link>
          ) : (
            <a
              href={buildMailtoHref(activeSpot)}
              target="_blank"
              rel="noopener noreferrer"
              data-no-transition="true"
              className={styles.spotCard}
              style={{ "--spot-accent": activeSpot.accent }}
              onPointerDown={stopBubble}
              onPointerUp={stopBubble}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                clearMovementInputs();
                openMailtoInNewWindow(buildMailtoHref(activeSpot));
              }}
            >
              {cardInner}
            </a>
          ))}
      </div>
    </main>
  );
}
