"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";

import {
  useDocumentHidden,
  usePrefersReducedMotion,
} from "@/hooks/useBrowserState";
import styles from "./ShopMonomoCanvas.module.css";

const CANVAS_DPR = [1, 1.5];
const CANVAS_GL = {
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
};
const KEY_LIGHT_POS = [5.5, 9, 7.5];
const RIM_LIGHT_POS = [-5.5, 3.5, -5.5];
const FRONT_FILL_POS = [0, 1.2, 6];

/**
 * Fires `onReady` after the 3D scene has rendered 2 frames so textures, shaders,
 * and skinned meshes are uploaded before revealing the stage.
 *
 * Safe under `frameloop="demand"` (paused / reduced-motion / hidden tab):
 * forces a second frame via `invalidate()` after frame 1 and guarantees
 * `onReady` is never stalled indefinitely if rAF is suspended on initial mount.
 */
export function useMonomoReady(onReady) {
  const invalidate = useThree((state) => state.invalidate);
  const frameloop = useThree((state) => state.frameloop);
  const onReadyRef = useRef(onReady);
  const readyFramesRef = useRef(0);
  const readyNotifiedRef = useRef(false);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  const notifyReady = useCallback(() => {
    if (readyNotifiedRef.current) return;
    readyNotifiedRef.current = true;
    onReadyRef.current?.();
  }, []);

  useEffect(() => {
    if (readyNotifiedRef.current) return;
    invalidate();
    if (frameloop !== "demand") return;
    const fallbackTimer = window.setTimeout(notifyReady, 250);
    return () => window.clearTimeout(fallbackTimer);
  }, [frameloop, invalidate, notifyReady]);

  return useCallback(() => {
    if (readyNotifiedRef.current) return;
    readyFramesRef.current += 1;
    if (readyFramesRef.current >= 2) {
      notifyReady();
    } else {
      invalidate();
    }
  }, [invalidate, notifyReady]);
}

/**
 * Disposes a `useMemo`-cloned Monomo rig (materials, eye texture, shirt
 * geometry, and SkeletonUtils boneTexture DataTextures) safely under React 19
 * StrictMode double-effect invocation.
 *
 * StrictMode synchronously runs effect cleanup and immediately re-runs the
 * mount effect against the same memoized `rig`. Deferring `rig.dispose()` by a
 * cancellable 0ms timer avoids ever rendering a disposed rig on StrictMode
 * remount while ensuring real unmounts and `sourceScene` swaps free GPU memory.
 */
export function useMonomoRigDisposal(rig) {
  const timerRef = useRef(null);
  const pendingRigRef = useRef(null);

  useEffect(() => {
    if (timerRef.current !== null && pendingRigRef.current === rig) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      pendingRigRef.current = null;
    }

    return () => {
      const rigToDispose = rig;
      pendingRigRef.current = rigToDispose;
      timerRef.current = window.setTimeout(() => {
        if (pendingRigRef.current === rigToDispose) {
          timerRef.current = null;
          pendingRigRef.current = null;
        }
        rigToDispose?.dispose();
      }, 0);
    };
  }, [rig]);
}

/**
 * Shared R3F `<Canvas>` + `<Suspense>` + lighting rig for Shop Monomo views.
 * Automatically pauses the render loop when hidden, paused, or when the user
 * prefers reduced motion (unless an active direct interaction like dragging is
 * underway).
 */
export default function ShopMonomoCanvas({
  camera,
  accentColor = "#9cc8ff",
  paused = false,
  activeInteraction = false,
  ambientIntensity = 0.54,
  hemiIntensity = 0.76,
  keyIntensity = 1.9,
  rimIntensity = 0.9,
  frontFillIntensity = 0,
  interactive = false,
  className = "",
  children,
}) {
  const isTabHidden = useDocumentHidden();
  const prefersReducedMotion = usePrefersReducedMotion();
  const shouldAnimate =
    !paused && !isTabHidden && (!prefersReducedMotion || activeInteraction);

  const hemiArgs = useMemo(
    () => ["#eef6ff", "#1c2432", hemiIntensity],
    [hemiIntensity]
  );

  const canvasClassName = [
    styles.canvas,
    interactive ? "" : styles.canvasNonInteractive,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Canvas
      className={canvasClassName}
      dpr={CANVAS_DPR}
      frameloop={shouldAnimate ? "always" : "demand"}
      gl={CANVAS_GL}
      camera={camera}
    >
      <Suspense fallback={null}>
        <ambientLight intensity={ambientIntensity} />
        <hemisphereLight args={hemiArgs} />
        <directionalLight
          position={KEY_LIGHT_POS}
          intensity={keyIntensity}
          color="#fff7e6"
        />
        {frontFillIntensity > 0 && (
          <directionalLight
            position={FRONT_FILL_POS}
            intensity={frontFillIntensity}
            color="#ffffff"
          />
        )}
        <directionalLight
          position={RIM_LIGHT_POS}
          intensity={rimIntensity}
          color={accentColor}
        />
        {children}
      </Suspense>
    </Canvas>
  );
}
