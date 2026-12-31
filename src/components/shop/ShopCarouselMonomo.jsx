"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

import { useDocumentHidden } from "@/hooks/useBrowserState";
import styles from "./ShopCarouselMonomo.module.css";

const MONOMO_GLB_PATH = "/models/monomo/monomo.glb";
const EYE_BLINK_UV_OFFSET_X = 0.25;
const CANVAS_DPR = [1, 1.5];
const CANVAS_GL = {
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
};
const CAMERA_CONFIG = {
  position: [0, 0, 4.35],
  fov: 36,
  near: 0.1,
  far: 20,
};
const HEMI_ARGS = ["#eef6ff", "#1c2432", 0.72];
const KEY_LIGHT_POS = [5.5, 9, 7.5];
const RIM_LIGHT_POS = [-5.5, 3.5, -5.5];

function IdleLookMonomoModel({ direction = "down", onReady }) {
  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);

  const { modelScene, clonedEyeMat, clonedEyeMap } = useMemo(() => {
    const cloned = cloneSkinned(sourceScene);
    let eyeMat = null;
    let eyeMap = null;

    cloned.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = false;
        node.receiveShadow = false;

        if (node.isSkinnedMesh) {
          node.boundingBox = null;
          node.boundingSphere = null;
          node.frustumCulled = false;
        }

        const cloneEyeIfMatch = (mat) => {
          if (!mat || mat.name !== "mat_eyes") return mat;
          if (!eyeMat) {
            eyeMat = mat.clone();
            if (eyeMat.map) {
              eyeMap = eyeMat.map.clone();
              eyeMap.needsUpdate = true;
              eyeMat.map = eyeMap;
            }
          }
          return eyeMat;
        };

        if (Array.isArray(node.material)) {
          node.material = node.material.map(cloneEyeIfMatch);
        } else if (node.material) {
          node.material = cloneEyeIfMatch(node.material);
        }
      }
    });

    return {
      modelScene: cloned,
      clonedEyeMat: eyeMat,
      clonedEyeMap: eyeMap,
    };
  }, [sourceScene]);

  const clip = useMemo(() => {
    const targetName = direction === "up" ? "lookup" : "lookdown";
    return (
      animations?.find((c) => c.name.toLowerCase() === targetName) ??
      animations?.find((c) => c.name.toLowerCase() === "idle") ??
      null
    );
  }, [animations, direction]);

  const readyFramesRef = useRef(0);
  const readyNotifiedRef = useRef(false);
  const animStateRef = useRef({
    mixer: null,
    eyeMap: null,
  });
  const blinkRef = useRef({
    timer: direction === "up" ? 1.8 : 2.6,
    remaining: 0,
  });

  useEffect(() => {
    const state = animStateRef.current;
    state.eyeMap = clonedEyeMap;

    if (!clip) {
      state.mixer = null;
      return () => {
        state.eyeMap = null;
      };
    }

    const mixer = new THREE.AnimationMixer(modelScene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.play();

    // Evaluate immediately so frame 1 never flashes T-pose
    mixer.update(direction === "up" ? 0.8 : 0);
    state.mixer = mixer;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(modelScene);
      state.mixer = null;
      state.eyeMap = null;
    };
  }, [modelScene, clip, direction, clonedEyeMap]);

  useEffect(() => {
    return () => {
      clonedEyeMap?.dispose();
      clonedEyeMat?.dispose();
    };
  }, [clonedEyeMap, clonedEyeMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!readyNotifiedRef.current) {
      readyFramesRef.current += 1;
      if (readyFramesRef.current >= 2) {
        readyNotifiedRef.current = true;
        onReady?.();
      }
    }
    const animState = animStateRef.current;
    animState.mixer?.update(dt);

    const eyeMap = animState.eyeMap;
    if (eyeMap) {
      const blink = blinkRef.current;
      if (blink.remaining > 0) {
        blink.remaining -= dt;
        if (blink.remaining <= 0) {
          eyeMap.offset.x = 0;
        }
      } else {
        blink.timer -= dt;
        if (blink.timer <= 0) {
          blink.remaining = 0.13;
          const t = state.clock.getElapsedTime();
          blink.timer = 2.8 + (Math.sin(t * 11.3) * 0.5 + 0.5) * 2.6;
          eyeMap.offset.x = EYE_BLINK_UV_OFFSET_X;
        }
      }
    }
  });

  return (
    <group position={[0, -1.06, 0]}>
      <primitive object={modelScene} />
    </group>
  );
}

/**
 * Mobile /shop carousel bookend featuring Monomo standing idly and looking
 * straight down at the shirts from the top or straight up from the bottom.
 */
export default function ShopCarouselMonomo({
  direction = "down",
  accentColor = "#9cc8ff",
  paused = false,
  onReady,
}) {
  const hostRef = useRef(null);
  const isTabHidden = useDocumentHidden();
  const [isVisible, setIsVisible] = useState(direction === "down");

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: "120px 0px", threshold: 0.01 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const shouldAnimate = isVisible && !isTabHidden && !paused;

  return (
    <div ref={hostRef} className={styles.stage} aria-hidden="true">
      <Canvas
        className={styles.canvas}
        dpr={CANVAS_DPR}
        frameloop={shouldAnimate ? "always" : "demand"}
        gl={CANVAS_GL}
        camera={CAMERA_CONFIG}
      >
        <Suspense fallback={null}>
          <ambientLight intensity={0.5} />
          <hemisphereLight args={HEMI_ARGS} />
          <directionalLight
            position={KEY_LIGHT_POS}
            intensity={1.95}
            color="#fff7e6"
          />
          <directionalLight
            position={RIM_LIGHT_POS}
            intensity={0.9}
            color={accentColor}
          />
          <IdleLookMonomoModel direction={direction} onReady={onReady} />
        </Suspense>
      </Canvas>
    </div>
  );
}

useGLTF.preload(MONOMO_GLB_PATH);
