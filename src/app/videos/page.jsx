"use client";
import { useEffect, useState, Suspense, useMemo, useCallback } from "react";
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

export default function VideoPage() {
  const { isOpen: isCartOpen } = useCart();
  const [selected, setSelected] = useState(null);
  const [keyboardCameraTarget, setKeyboardCameraTarget] = useState(null);
  const [showOverlay, toggleOverlay] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [hash, setHash] = useState(null);
  const { active: isLoadingAssets, progress } = useProgress();
  const [modelsReady, setModelsReady] = useState(
    () => progress >= 100 && !isLoadingAssets
  );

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

  const GRID_SIZE = 3;

  const getCameraTargetForIndex = (index) => {
    const row = Math.floor(index / GRID_SIZE);
    const col = index % GRID_SIZE;
    return {
      x: (col - 1) * 0.7,
      y: (1 - row) * 0.65,
    };
  };

  useEffect(() => {
    document.body.style.cursor = selected !== null ? "pointer" : "auto";
  }, [selected]);

  // Return camera sway control to the mouse when the pointer actually moves
  useEffect(() => {
    if (!keyboardCameraTarget) return;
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
  }, [keyboardCameraTarget]);

  const map = useMemo(() => [
    { name: "up", keys: ["ArrowUp", "w", "W"] },
    { name: "down", keys: ["ArrowDown", "s", "S"] },
    { name: "left", keys: ["ArrowLeft", "a", "A"] },
    { name: "right", keys: ["ArrowRight", "d", "D"] },
    { name: "enter", keys: ["Enter", " "] },
  ], []);

  const handleKeyboardSelection = (direction) => {
    if (showOverlay || isCartOpen) return;
    if (selected === null) {
      setSelected(0);
      setKeyboardCameraTarget(getCameraTargetForIndex(0));
      return;
    }
    const row = Math.floor(selected / GRID_SIZE);
    const col = selected % GRID_SIZE;

    let newRow = row;
    let newCol = col;

    if (direction === "up") newRow = Math.max(0, row - 1);
    if (direction === "down") newRow = Math.min(GRID_SIZE - 1, row + 1);
    if (direction === "left") newCol = Math.max(0, col - 1);
    if (direction === "right") newCol = Math.min(GRID_SIZE - 1, col + 1);

    const newIndex = newRow * GRID_SIZE + newCol;
    if (newIndex < modelsConfig.length) {
      setSelected(newIndex);
      setKeyboardCameraTarget(getCameraTargetForIndex(newIndex));
    }
  };

  const handleOverlayClose = useCallback(() => {
    toggleOverlay(false);
    setHash(null);
    setSelected(null);
    setKeyboardCameraTarget(null);
  }, []);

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

        {/* Persistent UI elements */}
        <div className={styles.selected}>
          {selected !== null && modelsConfig[selected]?.text}
        </div>
        <VideoClock />

        <div className={styles.grid}>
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
                onMove={handleKeyboardSelection} 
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
