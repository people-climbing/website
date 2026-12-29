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
import {
  useProgress,
  KeyboardControls,
  useKeyboardControls,
} from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

import modelsConfig from "@/config/models";
import Camera from "@/components/Camera";
import Model from "@/components/Model";
import Overlay from "@/components/Overlay";
import PageHint from "@/components/PageHint";
import Ps2CrtEffect from "@/components/Ps2CrtEffect";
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
const PORTRAIT_GRID_MEDIA_QUERY = "(max-aspect-ratio: 9/10)";
const DESKTOP_GRID_COLS = 4;
const MOBILE_GRID_COLS = 2;
const SELECT_SFX_URL = "/sounds/select.wav";
const DRAG_STEP_PX = 56;
const FLICK_MIN_PX = 24;

function resumeSfxContext(sfx) {
  const { ctx } = sfx;
  if (!ctx || ctx.state === "running") return Promise.resolve();
  if (!sfx.resumePromise) {
    sfx.resumePromise = ctx
      .resume()
      .catch(() => {})
      .finally(() => {
        sfx.resumePromise = null;
      });
  }
  return sfx.resumePromise;
}

export default function VideoPage() {
  const { isOpen: isCartOpen } = useCart();
  const [isMobile, setIsMobile] = useState(false);
  const [isPortraitGrid, setIsPortraitGrid] = useState(false);
  const [selected, setSelected] = useState(null);
  const [showOverlay, toggleOverlay] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [hash, setHash] = useState(null);
  const { active: isLoadingAssets, progress } = useProgress();
  const [modelsReady, setModelsReady] = useState(
    () => progress >= 100 && !isLoadingAssets
  );

  const gridCols = isPortraitGrid ? MOBILE_GRID_COLS : DESKTOP_GRID_COLS;
  const gridRows = Math.max(1, Math.ceil(modelsConfig.length / gridCols));
  const spacingX = isPortraitGrid ? 3.5 : 3.6;
  const spacingZ = isPortraitGrid
    ? gridRows >= 5
      ? 3.3
      : 3.8
    : gridRows >= 3
      ? 4.1
      : 5.4;

  // Mobile gesture state: drag/swipe anywhere steps selection; tap only opens selected video
  const suppressNextClickRef = useRef(false);
  const mobileGestureRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    anchorX: 0,
    anchorY: 0,
    moved: false,
    stepped: false,
  });

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const portraitMq = window.matchMedia(PORTRAIT_GRID_MEDIA_QUERY);
    const apply = () => {
      setIsMobile(mq.matches);
      setIsPortraitGrid(portraitMq.matches);
    };
    const rafId = requestAnimationFrame(apply);
    mq.addEventListener("change", apply);
    portraitMq.addEventListener("change", apply);
    return () => {
      cancelAnimationFrame(rafId);
      mq.removeEventListener("change", apply);
      portraitMq.removeEventListener("change", apply);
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

  const prevSelectedRef = useRef(null);
  const sfxRef = useRef({
    ctx: null,
    buffer: null,
    resumePromise: null,
    pendingToken: 0,
    hasUserGesture: false,
    primed: false,
  });

  // Preload & decode the PS2 select chime for reliable low-latency playback on selection changes
  useEffect(() => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    let cancelled = false;
    const ctx = new AudioCtx();
    const sfx = sfxRef.current;
    sfx.ctx = ctx;
    sfx.resumePromise = null;
    sfx.pendingToken = 0;
    sfx.primed = false;
    sfx.hasUserGesture = Boolean(
      ctx.state === "running" ||
        navigator.userActivation?.hasBeenActive ||
        navigator.userActivation?.isActive
    );

    const ensureRunning = () => resumeSfxContext(sfx);

    const primeHardware = () => {
      if (sfx.primed || ctx.state === "closed") return;
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        sfx.primed = true;
      } catch {
        // ignore if context cannot start yet
      }
    };

    // Opportunistically resume on mount for browsers/profiles that allow site autoplay
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
    }

    // Capture phase ensures unlock runs synchronously before keydown/pointer selection handlers
    const unlock = () => {
      sfx.hasUserGesture = true;
      if (ctx.state !== "running") {
        ensureRunning();
      }
      primeHardware();
    };

    const handleVisibilityResume = () => {
      if (!document.hidden && sfx.hasUserGesture && ctx.state !== "running") {
        ensureRunning();
      }
    };

    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true, passive: true });
    window.addEventListener("touchstart", unlock, { capture: true, passive: true });
    window.addEventListener("click", unlock, { capture: true, passive: true });
    document.addEventListener("visibilitychange", handleVisibilityResume);

    fetch(SELECT_SFX_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr && !cancelled ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (!cancelled && decoded) {
          sfx.buffer = decoded;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
      window.removeEventListener("touchstart", unlock, { capture: true });
      window.removeEventListener("click", unlock, { capture: true });
      document.removeEventListener("visibilitychange", handleVisibilityResume);
      sfx.buffer = null;
      sfx.ctx = null;
      sfx.resumePromise = null;
      sfx.primed = false;
      ctx.close().catch(() => {});
    };
  }, []);

  // Play the select chime once whenever the highlighted video changes
  useEffect(() => {
    const prev = prevSelectedRef.current;
    prevSelectedRef.current = selected;

    if (selected === null || selected === prev || showOverlay) return;

    const sfx = sfxRef.current;
    const { ctx, buffer } = sfx;
    if (!ctx || !buffer) return;

    const token = ++sfx.pendingToken;
    const requestedAt = performance.now();

    const triggerOnce = () => {
      if (
        !sfx.ctx ||
        !sfx.buffer ||
        sfx.ctx !== ctx ||
        sfx.pendingToken !== token ||
        sfx.ctx.state !== "running"
      ) {
        return;
      }
      // Drop stale chimes if resume only resolved much later on an unrelated click
      if (performance.now() - requestedAt > 250) return;

      const source = sfx.ctx.createBufferSource();
      source.buffer = sfx.buffer;
      source.connect(sfx.ctx.destination);
      // Small 5ms schedule offset prevents the 80ms clip from getting swallowed on wake-up
      source.start(sfx.ctx.currentTime + 0.005);
    };

    if (ctx.state === "running") {
      triggerOnce();
      return;
    }

    const canResume =
      sfx.hasUserGesture ||
      Boolean(
        navigator.userActivation?.hasBeenActive ||
          navigator.userActivation?.isActive
      );

    if (!canResume) return;

    resumeSfxContext(sfx).then(triggerOnce);
  }, [selected, showOverlay]);

  useEffect(() => {
    document.body.style.cursor = selected !== null ? "pointer" : "auto";
  }, [selected]);

  const map = useMemo(() => [
    { name: "up", keys: ["ArrowUp", "w", "W"] },
    { name: "down", keys: ["ArrowDown", "s", "S"] },
    { name: "left", keys: ["ArrowLeft", "a", "A"] },
    { name: "right", keys: ["ArrowRight", "d", "D"] },
    { name: "enter", keys: ["Enter", " "] },
  ], []);

  const stepSelection = useCallback(
    (direction) => {
      if (showOverlay || isCartOpen) return;
      setSelected((prev) => {
        if (prev === null) {
          return 0;
        }
        const row = Math.floor(prev / gridCols);
        const col = prev % gridCols;

        let newRow = row;
        let newCol = col;

        if (direction === "up") newRow = Math.max(0, row - 1);
        if (direction === "down") newRow = Math.min(gridRows - 1, row + 1);
        if (direction === "left") newCol = Math.max(0, col - 1);
        if (direction === "right") newCol = Math.min(gridCols - 1, col + 1);

        const newIndex = newRow * gridCols + newCol;
        return newIndex < modelsConfig.length ? newIndex : prev;
      });
    },
    [showOverlay, isCartOpen, gridCols, gridRows]
  );

  const openVideo = useCallback((videoHash) => {
    setHash(videoHash);
    toggleOverlay(true);
  }, []);

  const openSelectedVideo = useCallback(() => {
    if (showOverlay || isCartOpen || selected === null) return;
    const target = modelsConfig[selected];
    if (target) {
      openVideo(target.hash);
    }
  }, [showOverlay, isCartOpen, selected, openVideo]);

  const stepByDelta = useCallback(
    (dx, dy) => {
      if (Math.abs(dx) >= Math.abs(dy)) {
        stepSelection(dx > 0 ? "right" : "left");
      } else {
        stepSelection(dy > 0 ? "down" : "up");
      }
    },
    [stepSelection]
  );

  const handleGridPointerDownCapture = useCallback(
    (e) => {
      if ((!isMobile && e.pointerType !== "touch") || showOverlay || isCartOpen) {
        return;
      }
      suppressNextClickRef.current = false;
      mobileGestureRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        anchorX: e.clientX,
        anchorY: e.clientY,
        moved: false,
        stepped: false,
      };
    },
    [isMobile, showOverlay, isCartOpen]
  );

  const handleGridPointerMoveCapture = useCallback(
    (e) => {
      const g = mobileGestureRef.current;
      if (!g.active || g.pointerId !== e.pointerId) return;

      if (!g.moved && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > 14) {
        g.moved = true;
      }

      if (showOverlay || isCartOpen) return;

      const dx = e.clientX - g.anchorX;
      const dy = e.clientY - g.anchorY;
      if (Math.hypot(dx, dy) >= DRAG_STEP_PX) {
        stepByDelta(dx, dy);
        g.anchorX = e.clientX;
        g.anchorY = e.clientY;
        g.moved = true;
        g.stepped = true;
      }
    },
    [showOverlay, isCartOpen, stepByDelta]
  );

  const handleGridPointerUpCapture = useCallback(
    (e) => {
      const g = mobileGestureRef.current;
      if (!g.active || g.pointerId !== e.pointerId) return;

      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const dist = Math.hypot(dx, dy);
      const wasDragOrSwipe = g.moved || g.stepped || dist > 16;
      const alreadyStepped = g.stepped;

      g.active = false;
      g.pointerId = null;

      if (showOverlay || isCartOpen) return;

      if (wasDragOrSwipe) {
        suppressNextClickRef.current = true;
        // Short quick swipe/flick that didn't cross DRAG_STEP_PX -> step once
        if (!alreadyStepped && dist >= FLICK_MIN_PX) {
          stepByDelta(dx, dy);
        }
      } else if (selected !== null) {
        // Clean tap only ever opens the currently selected video
        suppressNextClickRef.current = true;
        openSelectedVideo();
      }
    },
    [showOverlay, isCartOpen, stepByDelta, selected, openSelectedVideo]
  );

  const handleGridClick = useCallback(() => {
    if (!isMobile || showOverlay || isCartOpen) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    openSelectedVideo();
  }, [isMobile, showOverlay, isCartOpen, openSelectedVideo]);

  const handleGridPointerCancelCapture = useCallback(() => {
    mobileGestureRef.current.active = false;
    mobileGestureRef.current.pointerId = null;
    suppressNextClickRef.current = false;
  }, []);

  const handleOverlayClose = useCallback(() => {
    toggleOverlay(false);
    setHash(null);
    if (!isMobile) {
      setSelected(null);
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
          <PageHint mobileOnly offset="belowHud">
            swipe to select
            <br />
            tap to play selected
          </PageHint>
        )}

        {/* Persistent UI elements */}
        <p className={styles.selected}>
          {selected !== null && modelsConfig[selected]?.text}
        </p>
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
                basePosition={
                  isPortraitGrid
                    ? gridRows >= 5
                      ? [0, 13.4, 18.6]
                      : [0, 12.6, 17.4]
                    : gridRows >= 3
                      ? [0, 8.2, 17.5]
                      : [0, 7.6, 16.0]
                }
                lookAt={isPortraitGrid ? [0, -0.35, 0] : [0, -0.1, 0]}
                fov={isPortraitGrid ? 38 : 36}
                portraitFov={38}
                targetHalfWidth={isPortraitGrid ? 3.65 : 7.4}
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
                    gridCols={gridCols}
                    gridRows={gridRows}
                    spacingX={spacingX}
                    spacingZ={spacingZ}
                    select={setSelected}
                    onOpen={openVideo}
                    overlayOpen={showOverlay}
                    isSelected={selected === idx}
                    isMobile={isMobile}
                  />
                ))}
              </group>

              {!showOverlay && (
                <EffectComposer multisampling={0}>
                  <Ps2CrtEffect />
                  <Bloom
                    intensity={0.46}
                    luminanceThreshold={1.08}
                    mipmapBlur
                  />
                  <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                </EffectComposer>
              )}

              <KeyboardHandler
                onMove={stepSelection}
                onSelect={openSelectedVideo}
              />
            </Suspense>
          </Canvas>
        </div>

        {showOverlay && (
          <Overlay
            hash={hash}
            isMobile={isMobile}
            onClose={handleOverlayClose}
          />
        )}
      </main>
    </KeyboardControls>
  );
}

function KeyboardHandler({ onMove, onSelect }) {
  const [, get] = useKeyboardControls();

  useEffect(() => {
    const handleKeyDown = () => {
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
