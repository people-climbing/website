"use client";
import {
  useEffect,
  useState,
  Suspense,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { Canvas } from "@react-three/fiber";
import { useProgress, KeyboardControls } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

import modelsConfig from "@/config/models";
import Camera from "@/components/Camera";
import Model from "@/components/Model";
import Overlay from "@/components/Overlay";
import { usePageLoadingLock } from "@/components/PageTransition";
import SiteHeader from "@/components/SiteHeader";
import { useCart } from "@/components/CartProvider";

import styles from "./page.module.css";

function VideoClock() {
  const [time, setTime] = useState("");

  useEffect(() => {
    const update = () => {
      const d = new Date();
      setTime(
        d.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className={styles.time}>
      {time.split("").map((ch, idx) => (
        <span
          key={idx}
          className={ch === ":" ? styles.timeColon : styles.timeDigit}
        >
          {ch}
        </span>
      ))}
    </div>
  );
}

const MOBILE_MEDIA_QUERY = "(max-width: 768px), (pointer: coarse)";
const GRID_SIZE = 3;

function getCameraTargetForIndex(index) {
  const row = Math.floor(index / GRID_SIZE);
  const col = index % GRID_SIZE;
  return {
    x: (col - 1) * 0.7,
    y: (1 - row) * 0.65,
  };
}

export default function VideoPage() {
  const { isOpen: isCartOpen } = useCart();
  const [isMobile, setIsMobile] = useState(false);
  const [selected, setSelected] = useState(null);
  const [keyboardCameraTarget, setKeyboardCameraTarget] = useState(null);
  const [showOverlay, toggleOverlay] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [hash, setHash] = useState(null);
  const { active: isLoadingAssets, progress } = useProgress();
  const [modelsReady, setModelsReady] = useState(
    () => progress >= 100 && !isLoadingAssets
  );

  // Mobile gesture state: drag/swipe highlights models, tap anywhere opens selected
  const isSwipingRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const mobileGestureRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    hoveredDuringSwipe: false,
  });

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const apply = (matches) => {
      setIsMobile(matches);
      if (matches) {
        // Own camera target on mobile so raw pointerdown coords never jerk the camera
        setKeyboardCameraTarget((prev) => prev || { x: 0, y: 0 });
      }
    };
    const rafId = requestAnimationFrame(() => apply(mq.matches));
    const handleChange = (e) => apply(e.matches);
    mq.addEventListener("change", handleChange);
    return () => {
      cancelAnimationFrame(rafId);
      mq.removeEventListener("change", handleChange);
    };
  }, []);

  useEffect(() => {
    if (modelsReady) return;
    if (progress >= 100 && !isLoadingAssets) {
      const timer = window.setTimeout(() => {
        setModelsReady(true);
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [modelsReady, progress, isLoadingAssets]);

  useEffect(() => {
    if (modelsReady) return;
    const fallback = window.setTimeout(() => setModelsReady(true), 10000);
    return () => window.clearTimeout(fallback);
  }, [modelsReady]);

  usePageLoadingLock(!modelsReady, "videos-models");

  useEffect(() => {
    const handleVisibility = () => setIsTabHidden(document.hidden);
    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    document.body.style.cursor = selected !== null ? "pointer" : "auto";
  }, [selected]);

  // On desktop, return camera sway control to the mouse when the pointer moves
  useEffect(() => {
    if (!keyboardCameraTarget || isMobile) return;
    let startX = null;
    let startY = null;
    const handlePointerMove = (e) => {
      if (startX === null) {
        startX = e.clientX;
        startY = e.clientY;
        return;
      }
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 4) {
        setKeyboardCameraTarget(null);
      }
    };
    window.addEventListener("pointermove", handlePointerMove);
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [keyboardCameraTarget, isMobile]);

  const map = useMemo(() => [
    { name: "up", keys: ["ArrowUp", "w", "W"] },
    { name: "down", keys: ["ArrowDown", "s", "S"] },
    { name: "left", keys: ["ArrowLeft", "a", "A"] },
    { name: "right", keys: ["ArrowRight", "d", "D"] },
    { name: "enter", keys: ["Enter", " "] },
  ], []);

  const stepSelection = useCallback(
    (direction, { moveCamera = true } = {}) => {
      if (showOverlay || isCartOpen) return;
      setSelected((prev) => {
        const current = prev === null ? 0 : prev;
        if (prev === null) {
          if (moveCamera) {
            setKeyboardCameraTarget(getCameraTargetForIndex(0));
          }
          return 0;
        }
        const row = Math.floor(current / GRID_SIZE);
        const col = current % GRID_SIZE;

        let newRow = row;
        let newCol = col;

        if (direction === "up") newRow = Math.max(0, row - 1);
        if (direction === "down") newRow = Math.min(GRID_SIZE - 1, row + 1);
        if (direction === "left") newCol = Math.max(0, col - 1);
        if (direction === "right") newCol = Math.min(GRID_SIZE - 1, col + 1);

        const newIndex = newRow * GRID_SIZE + newCol;
        if (newIndex < modelsConfig.length) {
          if (moveCamera) {
            setKeyboardCameraTarget(getCameraTargetForIndex(newIndex));
          }
          return newIndex;
        }
        return current;
      });
    },
    [showOverlay, isCartOpen]
  );

  const handleMobileSwipeHover = useCallback((idx) => {
    mobileGestureRef.current.hoveredDuringSwipe = true;
    setSelected((prev) => (prev === idx ? prev : idx));
  }, []);

  const handleGridPointerDownCapture = useCallback(
    (e) => {
      if (!isMobile || showOverlay || isCartOpen) return;
      isSwipingRef.current = false;
      suppressNextClickRef.current = false;
      mobileGestureRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        hoveredDuringSwipe: false,
      };
    },
    [isMobile, showOverlay, isCartOpen]
  );

  const handleGridPointerMoveCapture = useCallback(
    (e) => {
      const g = mobileGestureRef.current;
      if (!isMobile || !g.active || g.pointerId !== e.pointerId) return;
      const stepDx = e.clientX - g.lastX;
      const stepDy = e.clientY - g.lastY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      if (!isSwipingRef.current) {
        if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > 14) {
          isSwipingRef.current = true;
        }
      }
      if (isSwipingRef.current) {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        // Apply smooth relative finger delta instead of jumping to absolute screen coords
        setKeyboardCameraTarget((prev) => {
          const base = prev || { x: 0, y: 0 };
          return {
            x: Math.max(-1, Math.min(1, base.x + stepDx / (w * 0.45))),
            y: Math.max(-1, Math.min(1, base.y - stepDy / (h * 0.45))),
          };
        });
      }
    },
    [isMobile]
  );

  const handleGridPointerUpCapture = useCallback(
    (e) => {
      const g = mobileGestureRef.current;
      if (!isMobile || !g.active || g.pointerId !== e.pointerId) return;

      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const dist = Math.hypot(dx, dy);
      const wasSwiping = isSwipingRef.current || dist > 18;
      const hoveredDuringSwipe = g.hoveredDuringSwipe;

      g.active = false;
      g.pointerId = null;
      isSwipingRef.current = false;

      if (showOverlay || isCartOpen) return;

      if (wasSwiping) {
        suppressNextClickRef.current = true;
        // Directional swipe in empty space -> step selection without snapping camera back
        if (!hoveredDuringSwipe && dist >= 32) {
          if (Math.abs(dx) >= Math.abs(dy)) {
            stepSelection(dx > 0 ? "right" : "left", { moveCamera: false });
          } else {
            stepSelection(dy > 0 ? "down" : "up", { moveCamera: false });
          }
        }
      }
    },
    [isMobile, showOverlay, isCartOpen, stepSelection]
  );

  const handleGridClick = useCallback(() => {
    if (!isMobile || showOverlay || isCartOpen) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (selected === null) return;
    const target = modelsConfig[selected];
    if (target) {
      setHash(target.hash);
      toggleOverlay(true);
    }
  }, [isMobile, showOverlay, isCartOpen, selected]);

  const handleGridPointerCancelCapture = useCallback(() => {
    mobileGestureRef.current.active = false;
    mobileGestureRef.current.pointerId = null;
    isSwipingRef.current = false;
    suppressNextClickRef.current = false;
  }, []);

  const handleOverlayClose = useCallback(() => {
    toggleOverlay(false);
    setHash(null);
    if (!isMobile) {
      setSelected(null);
      setKeyboardCameraTarget(null);
    }
  }, [isMobile]);

  // Allow closing the video overlay with Escape
  useEffect(() => {
    if (!showOverlay) return;
    const handleEscape = (e) => {
      if (e.key === "Escape") {
        handleOverlayClose();
      }
    };
    window.addEventListener("keydown", handleEscape, true);
    return () => window.removeEventListener("keydown", handleEscape, true);
  }, [showOverlay, handleOverlayClose]);

  return (
    <KeyboardControls map={map}>
      <main className={styles.main}>
        <SiteHeader fixed showCart />

        {!showOverlay && (
          <p className={styles.mobileHint} aria-hidden="true">
            swipe to select
            <br />
            tap to play selected
          </p>
        )}

        {/* Persistent UI elements */}
        <div className={styles.selected}>
          {selected !== null && modelsConfig[selected]?.text}
        </div>
        <VideoClock />

        <div
          className={styles.grid}
          onPointerDownCapture={handleGridPointerDownCapture}
          onPointerMoveCapture={handleGridPointerMoveCapture}
          onPointerUpCapture={handleGridPointerUpCapture}
          onPointerCancelCapture={handleGridPointerCancelCapture}
          onClick={handleGridClick}
        >
          <Canvas
            shadows
            dpr={showOverlay ? 1 : [1, 1.5]}
            frameloop={showOverlay || isTabHidden ? "demand" : "always"}
            performance={{ min: 0.5 }}
            gl={{ alpha: true, antialias: false, powerPreference: "high-performance" }}
          >
            <Suspense fallback={null}>
              <Camera
                mouseDistort
                targetPointer={keyboardCameraTarget}
                responsivePortrait
              />
              
              {/* Side-raking key light + ACES Filmic tone mapping for rich saturation and head shading */}
              <ambientLight intensity={0.12} />
              <hemisphereLight args={["#cfd8eb", "#0b0a12", 0.2]} />

              <directionalLight
                position={[10, 6.5, 9]}
                intensity={1.55}
                castShadow
                shadow-mapSize={[1024, 1024]}
                shadow-camera-near={2}
                shadow-camera-far={38}
                shadow-camera-left={-11.5}
                shadow-camera-right={11.5}
                shadow-camera-top={11.5}
                shadow-camera-bottom={-11.5}
                shadow-bias={-0.0004}
                shadow-normalBias={0.035}
              />

              {/* Subtle low cool rim light so silhouettes separate cleanly without blowing out head tops */}
              <directionalLight
                position={[-9, 3.5, -8]}
                intensity={0.65}
                color="#8fb4ff"
              />

              <group position={[0, 0, 0]}>
                {modelsConfig.map((model, idx) => (
                  <Model
                    key={model.name}
                    model={model}
                    idx={idx}
                    gridWidth={GRID_SIZE}
                    select={setSelected}
                    toggleOverlay={toggleOverlay}
                    setHash={setHash}
                    overlayOpen={showOverlay}
                    isSelected={selected === idx}
                    isMobile={isMobile}
                    isSwipingRef={isSwipingRef}
                    onMobileSwipeHover={handleMobileSwipeHover}
                  />
                ))}
              </group>

              {!showOverlay && (
                <EffectComposer multisampling={0}>
                  <Bloom 
                    intensity={0.4} 
                    luminanceThreshold={1.15} 
                    mipmapBlur 
                  />
                  <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                </EffectComposer>
              )}

              <KeyboardHandler 
                onMove={stepSelection} 
                onSelect={() => {
                  if (!showOverlay && !isCartOpen && selected !== null) {
                    setHash(modelsConfig[selected].hash);
                    toggleOverlay(true);
                  }
                }}
              />
            </Suspense>
          </Canvas>
        </div>

        {showOverlay && (
          <Overlay hash={hash} onClose={handleOverlayClose} />
        )}
      </main>
    </KeyboardControls>
  );
}

import { useKeyboardControls } from "@react-three/drei";
function KeyboardHandler({ onMove, onSelect }) {
  const [, get] = useKeyboardControls();
  
  useEffect(() => {
    const handleKeyDown = (e) => {
      const { up, down, left, right, enter } = get();
      if (up) onMove("up");
      if (down) onMove("down");
      if (left) onMove("left");
      if (right) onMove("right");
      if (enter) onSelect();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [get, onMove, onSelect]);

  return null;
}
