"use client";
import {
  memo,
  useEffect,
  useState,
  Suspense,
  useCallback,
  useRef,
} from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

import modelsConfig from "@/config/models";
import Camera from "@/components/three/Camera";
import Model from "@/components/videos/Model";
import Overlay from "@/components/videos/Overlay";
import useSelectSfx from "@/components/videos/useSelectSfx";
import Ps2CrtEffect from "@/components/effects/Ps2CrtEffect";
import { usePageLoadingLock } from "@/components/layout/PageTransition";
import SiteHeader from "@/components/layout/SiteHeader";
import { useCartOpen } from "@/components/shop/CartProvider";
import {
  MOBILE_MEDIA_QUERY,
  isInteractiveEventTarget,
  useDocumentHidden,
  useEscapeKey,
  useMediaQuery,
} from "@/hooks/useBrowserState";

import styles from "./page.module.css";

const VideoClock = memo(function VideoClock({ paused }) {
  const [time, setTime] = useState("");

  useEffect(() => {
    if (paused) return;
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
  }, [paused]);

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
});

function ModelsReadySignal({ onReady }) {
  const framesRef = useRef(0);
  const notifiedRef = useRef(false);

  useFrame(() => {
    if (notifiedRef.current) return;
    framesRef.current += 1;
    if (framesRef.current >= 2) {
      notifiedRef.current = true;
      onReady();
    }
  });

  return null;
}

const PORTRAIT_GRID_MEDIA_QUERY = "(max-aspect-ratio: 9/10)";
const DESKTOP_GRID_COLS = 4;
const MOBILE_GRID_COLS = 2;
const DRAG_STEP_PX = 56;
const FLICK_MIN_PX = 24;

const CANVAS_DPR_ACTIVE = [1, 1.5];
const CANVAS_PERF = { min: 0.5 };
const CANVAS_GL = {
  alpha: true,
  antialias: false,
  powerPreference: "high-performance",
};
const CAM_POS_PORTRAIT_TALL = [0, 10.1, 21.2];
const CAM_POS_PORTRAIT = [0, 9.2, 19.3];
const CAM_POS_DESKTOP_TALL = [0, 8.3, 17.5];
const CAM_POS_DESKTOP = [0, 7.6, 16.0];
const CAM_LOOK_AT = [0, -0.1, 0];
const HEMI_ARGS = ["#cfd8eb", "#0b0a12", 0.2];
const KEY_LIGHT_POS = [10, 6.5, 9];
const SHADOW_MAP_SIZE = [1024, 1024];
const RIM_LIGHT_POS = [-9, 3.5, -8];
const MODELS_GROUP_POS = [0, 0, 0];

export default function VideoPage() {
  const isCartOpen = useCartOpen();
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const isPortraitGrid = useMediaQuery(PORTRAIT_GRID_MEDIA_QUERY);
  const isTabHidden = useDocumentHidden();
  const [selected, setSelected] = useState(null);
  const [showOverlay, toggleOverlay] = useState(false);
  const [hash, setHash] = useState(null);
  const [modelsReady, setModelsReady] = useState(false);

  const gridCols = isPortraitGrid ? MOBILE_GRID_COLS : DESKTOP_GRID_COLS;
  const gridRows = Math.max(1, Math.ceil(modelsConfig.length / gridCols));
  const spacingX = isPortraitGrid ? 3.5 : 3.6;
  const spacingZ = isPortraitGrid
    ? gridRows >= 5
      ? 3.7
      : 4.2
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

  usePageLoadingLock(!modelsReady, "videos-models", 10000);

  const handleModelsReady = useCallback(() => {
    setModelsReady(true);
  }, []);

  useSelectSfx(selected, showOverlay);

  useEffect(() => {
    document.body.style.cursor = selected !== null ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "";
    };
  }, [selected]);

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

  // Keyboard navigation: Arrow keys + WASD step selection; Enter / Space opens selected video
  useEffect(() => {
    if (showOverlay || isCartOpen) return;

    const handleKeyDown = (e) => {
      if (isInteractiveEventTarget(e.target, false)) return;

      switch (e.key) {
        case "ArrowUp":
        case "w":
        case "W":
          if (e.key === "ArrowUp") e.preventDefault();
          stepSelection("up");
          break;
        case "ArrowDown":
        case "s":
        case "S":
          if (e.key === "ArrowDown") e.preventDefault();
          stepSelection("down");
          break;
        case "ArrowLeft":
        case "a":
        case "A":
          if (e.key === "ArrowLeft") e.preventDefault();
          stepSelection("left");
          break;
        case "ArrowRight":
        case "d":
        case "D":
          if (e.key === "ArrowRight") e.preventDefault();
          stepSelection("right");
          break;
        case "Enter":
        case " ":
          if (isInteractiveEventTarget(e.target, true)) return;
          if (e.key === " ") e.preventDefault();
          openSelectedVideo();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showOverlay, isCartOpen, stepSelection, openSelectedVideo]);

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
      const g = mobileGestureRef.current;
      g.active = true;
      g.pointerId = e.pointerId;
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.anchorX = e.clientX;
      g.anchorY = e.clientY;
      g.moved = false;
      g.stepped = false;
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
  useEscapeKey(showOverlay, handleOverlayClose, true);

  const cameraBasePosition = isPortraitGrid
    ? gridRows >= 5
      ? CAM_POS_PORTRAIT_TALL
      : CAM_POS_PORTRAIT
    : gridRows >= 3
      ? CAM_POS_DESKTOP_TALL
      : CAM_POS_DESKTOP;

  return (
    <main className={styles.main}>
      <SiteHeader fixed showCart />

      {/* Persistent UI elements */}
      <p className={styles.selected}>
        {selected !== null && modelsConfig[selected]?.text}
      </p>
      <VideoClock paused={isTabHidden} />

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
          dpr={showOverlay ? 1 : CANVAS_DPR_ACTIVE}
          frameloop={showOverlay || isTabHidden || isCartOpen ? "demand" : "always"}
          performance={CANVAS_PERF}
          gl={CANVAS_GL}
        >
          <Suspense fallback={null}>
            <Camera
              basePosition={cameraBasePosition}
              lookAt={CAM_LOOK_AT}
              fov={isPortraitGrid ? 38 : 36}
              portraitFov={38}
              targetHalfWidth={isPortraitGrid ? 3.85 : 7.4}
              responsivePortrait
            />

            {/* Side-raking key light + ACES Filmic tone mapping for rich saturation and head shading */}
            <ambientLight intensity={0.12} />
            <hemisphereLight args={HEMI_ARGS} />

            <directionalLight
              position={KEY_LIGHT_POS}
              intensity={1.55}
              castShadow
              shadow-mapSize={SHADOW_MAP_SIZE}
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
              position={RIM_LIGHT_POS}
              intensity={0.65}
              color="#8fb4ff"
            />

            <group position={MODELS_GROUP_POS}>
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

            <ModelsReadySignal onReady={handleModelsReady} />

            <EffectComposer multisampling={0} enabled={!showOverlay}>
              <Ps2CrtEffect />
              <Bloom
                intensity={0.46}
                luminanceThreshold={1.08}
                mipmapBlur
              />
              <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            </EffectComposer>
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
  );
}
