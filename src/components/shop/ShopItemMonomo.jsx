"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

import { useDocumentHidden } from "@/hooks/useBrowserState";
import styles from "./ShopItemMonomo.module.css";

const MONOMO_GLB_PATH = "/models/monomo/monomo.glb";
const EYE_BLINK_UV_OFFSET_X = 0.25;
const CANVAS_DPR = [1, 1.5];
const CANVAS_GL = {
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
};
const CAMERA_CONFIG = {
  position: [0, 0, 4.9],
  fov: 34,
  near: 0.1,
  far: 20,
};
const HEMI_ARGS = ["#eef6ff", "#1c2432", 0.78];
const KEY_LIGHT_POS = [5.5, 9, 7.5];
const RIM_LIGHT_POS = [-5.5, 3.5, -5.5];

function SittingMonomoModel({ pointerTargetRef, onReady }) {
  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);

  const {
    modelScene,
    headBone,
    torsoUpperBone,
    antennaBones,
    clonedEyeMat,
    clonedEyeMap,
  } = useMemo(() => {
    const cloned = cloneSkinned(sourceScene);
    let head = null;
    let torsoUpper = null;
    const foundAntenna = [];
    let eyeMat = null;
    let eyeMap = null;

    cloned.traverse((node) => {
      if (node.isBone) {
        if (node.name === "head") head = node;
        if (node.name === "torso.upper.001") torsoUpper = node;
        const match = /^antenna[._]?(\d+)$/i.exec(node.name);
        if (match) {
          foundAntenna.push({ index: Number(match[1]), bone: node });
        }
      }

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

    foundAntenna.sort((a, b) => a.index - b.index);

    return {
      modelScene: cloned,
      headBone: head,
      torsoUpperBone: torsoUpper,
      antennaBones: foundAntenna.map((entry) => entry.bone),
      clonedEyeMat: eyeMat,
      clonedEyeMap: eyeMap,
    };
  }, [sourceScene]);

  const sittingClip = useMemo(
    () =>
      animations?.find((c) => c.name.toLowerCase() === "sitting") ??
      animations?.find((c) => c.name.toLowerCase() === "idle") ??
      null,
    [animations]
  );

  const readyFramesRef = useRef(0);
  const readyNotifiedRef = useRef(false);

  const animRef = useRef({
    mixer: null,
    headBone: null,
    torsoUpperBone: null,
    antennaBones: [],
    eyeMap: null,
    yaw: 0,
    pitch: 0,
    prevYaw: 0,
    bendZ: 0,
    velZ: 0,
    blinkTimer: 2.4,
    blinkRemaining: 0,
  });

  const scratch = useMemo(
    () => ({
      euler: new THREE.Euler(0, 0, 0, "YXZ"),
      quat: new THREE.Quaternion(),
      antEuler: new THREE.Euler(0, 0, 0, "XYZ"),
      antQuat: new THREE.Quaternion(),
    }),
    []
  );

  useEffect(() => {
    const state = animRef.current;
    state.headBone = headBone;
    state.torsoUpperBone = torsoUpperBone;
    state.antennaBones = antennaBones;
    state.eyeMap = clonedEyeMap;

    if (!sittingClip) {
      state.mixer = null;
      return () => {
        state.headBone = null;
        state.torsoUpperBone = null;
        state.antennaBones = [];
        state.eyeMap = null;
      };
    }

    const mixer = new THREE.AnimationMixer(modelScene);
    const action = mixer.clipAction(sittingClip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.play();
    mixer.update(0);
    state.mixer = mixer;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(modelScene);
      state.mixer = null;
      state.headBone = null;
      state.torsoUpperBone = null;
      state.antennaBones = [];
      state.eyeMap = null;
    };
  }, [modelScene, sittingClip, headBone, torsoUpperBone, antennaBones, clonedEyeMap]);

  useEffect(() => {
    return () => {
      clonedEyeMap?.dispose();
      clonedEyeMat?.dispose();
    };
  }, [clonedEyeMap, clonedEyeMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const anim = animRef.current;

    if (!readyNotifiedRef.current) {
      readyFramesRef.current += 1;
      if (readyFramesRef.current >= 2) {
        readyNotifiedRef.current = true;
        onReady?.();
      }
    }

    // 1. Seated idle breathing + gentle alternating leg swing
    anim.mixer?.update(dt);

    // 2. Smooth cursor-tracking head & subtle upper-torso turn
    const target = pointerTargetRef.current;
    const lookDamp = 1 - Math.exp(-9 * dt);
    anim.yaw = THREE.MathUtils.lerp(anim.yaw, target.yaw, lookDamp);
    anim.pitch = THREE.MathUtils.lerp(anim.pitch, target.pitch, lookDamp);

    if (anim.torsoUpperBone) {
      scratch.euler.set(anim.pitch * 0.22, anim.yaw * 0.24, 0, "YXZ");
      scratch.quat.setFromEuler(scratch.euler);
      anim.torsoUpperBone.quaternion.multiply(scratch.quat);
    }

    if (anim.headBone) {
      scratch.euler.set(anim.pitch * 0.85, anim.yaw * 0.82, -anim.yaw * 0.08, "YXZ");
      scratch.quat.setFromEuler(scratch.euler);
      anim.headBone.quaternion.multiply(scratch.quat);
    }

    // 3. Spring-damped secondary antenna sway following head turns
    const yawVel = (anim.yaw - anim.prevYaw) / Math.max(dt, 0.016);
    anim.prevYaw = anim.yaw;
    const impulseZ = THREE.MathUtils.clamp(-yawVel * 0.07, -0.55, 0.55);
    anim.velZ += ((impulseZ - anim.bendZ) * 32 - anim.velZ * 5.2) * dt;
    anim.bendZ = THREE.MathUtils.clamp(anim.bendZ + anim.velZ * dt, -0.4, 0.4);

    if (anim.antennaBones.length > 0) {
      for (let i = 0; i < anim.antennaBones.length; i++) {
        const weight = 0.028 + (i / anim.antennaBones.length) * 0.065;
        scratch.antEuler.set(0, 0, anim.bendZ * weight * 1.4);
        scratch.antQuat.setFromEuler(scratch.antEuler);
        anim.antennaBones[i].quaternion.multiply(scratch.antQuat);
      }
    }

    // 4. Periodic eye blink
    const eyeMap = anim.eyeMap;
    if (eyeMap) {
      if (anim.blinkRemaining > 0) {
        anim.blinkRemaining -= dt;
        if (anim.blinkRemaining <= 0) {
          eyeMap.offset.x = 0;
        }
      } else {
        anim.blinkTimer -= dt;
        if (anim.blinkTimer <= 0) {
          anim.blinkRemaining = 0.13;
          anim.blinkTimer = 2.6 + (Math.sin(t * 11.3) * 0.5 + 0.5) * 2.8;
          eyeMap.offset.x = EYE_BLINK_UV_OFFSET_X;
        }
      }
    }
  });

  return (
    <group position={[0, -1.05, 0]}>
      <primitive object={modelScene} />
    </group>
  );
}

/**
 * Small Monomo perched on the top edge of the /shop/[slug] info panel
 * right next to the price, resting both hands on the edge and following
 * the user's cursor with his head.
 */
export default function ShopItemMonomo({
  accentColor = "#9cc8ff",
  paused = false,
  onReady,
}) {
  const hostRef = useRef(null);
  const pointerTargetRef = useRef({ yaw: 0, pitch: 0 });
  const isTabHidden = useDocumentHidden();

  useEffect(() => {
    const handlePointerMove = (event) => {
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      // Head sits centered horizontally and ~46% down from top of canvas
      const headX = rect.left + rect.width * 0.5;
      const headY = rect.top + rect.height * 0.46;
      const dx = event.clientX - headX;
      const dy = event.clientY - headY;

      const normX = THREE.MathUtils.clamp(dx / 340, -1, 1);
      const normY = THREE.MathUtils.clamp(dy / 260, -1, 1);

      pointerTargetRef.current.yaw = normX * 0.72;
      pointerTargetRef.current.pitch = -normY * 0.44;
    };

    const handlePointerLeave = () => {
      pointerTargetRef.current.yaw = 0;
      pointerTargetRef.current.pitch = 0;
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", handlePointerLeave);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener(
        "pointerleave",
        handlePointerLeave
      );
    };
  }, []);

  const shouldAnimate = !isTabHidden && !paused;

  return (
    <div ref={hostRef} className={styles.perch} aria-hidden="true">
      <Canvas
        className={styles.canvas}
        dpr={CANVAS_DPR}
        frameloop={shouldAnimate ? "always" : "demand"}
        gl={CANVAS_GL}
        camera={CAMERA_CONFIG}
      >
        <Suspense fallback={null}>
          <ambientLight intensity={0.54} />
          <hemisphereLight args={HEMI_ARGS} />
          <directionalLight
            position={KEY_LIGHT_POS}
            intensity={1.9}
            color="#fff7e6"
          />
          <directionalLight
            position={RIM_LIGHT_POS}
            intensity={0.9}
            color={accentColor}
          />
          <SittingMonomoModel
            pointerTargetRef={pointerTargetRef}
            onReady={onReady}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}

useGLTF.preload(MONOMO_GLB_PATH);
