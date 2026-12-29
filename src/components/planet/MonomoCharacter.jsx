"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

const MONOMO_GLB_PATH = "/models/monomo/monomo.glb";
// In mono-eyes.psd, open eye sits at u=0.125 and blink arc sits at u=0.375 (+0.25 U)
const EYE_BLINK_UV_OFFSET_X = 0.25;

function createContactShadowTexture() {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.1,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, "rgba(0, 0, 0, 0.45)");
  grad.addColorStop(0.55, "rgba(0, 0, 0, 0.2)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rigged 3D Monomo character loaded from `/models/monomo/monomo.glb` (exported
 * from `mono-final.blend` with full skeleton, clay-doh normal maps, and looping
 * Idle / Walk / Wave animations), enhanced at runtime with:
 * - Smooth 3-way AnimationMixer crossfading + speed-adaptive walk cadence
 * - Real-time spring-damped inertia layered across the 10-bone antenna
 * - Periodic eye blinking via the eye texture's blink row
 */
export default function MonomoCharacter({
  position = [0, 0, 0],
  scale = 0.74,
  motionRef,
  isNearSpot = false,
  onClick,
}) {
  const rootRef = useRef(null);
  const shadowRef = useRef(null);

  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);

  const shadowTex = useMemo(() => createContactShadowTexture(), []);

  // Clone the skinned hierarchy so multiple mounts/navigations stay isolated
  const { modelScene, antennaBones, clonedEyeMat, clonedEyeMap } = useMemo(() => {
    const cloned = cloneSkinned(sourceScene);
    const foundAntenna = [];
    let eyeMat = null;
    let eyeMap = null;

    cloned.traverse((node) => {
      if (node.isBone) {
        const match = /^antenna[._]?(\d+)$/i.exec(node.name);
        if (match) {
          foundAntenna.push({ index: Number(match[1]), bone: node });
        }
      }

      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;

        if (node.isSkinnedMesh) {
          node.boundingBox = null;
          node.boundingSphere = null;
          node.frustumCulled = false;
        }

        // Clone mat_eyes + its texture once so blinking offset never mutates cache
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
      antennaBones: foundAntenna.map((entry) => entry.bone),
      clonedEyeMat: eyeMat,
      clonedEyeMap: eyeMap,
    };
  }, [sourceScene]);

  const clips = useMemo(() => {
    const findClip = (name) =>
      animations?.find((clip) => clip.name.toLowerCase() === name) ?? null;
    return {
      idle: findClip("idle"),
      walk: findClip("walk"),
      wave: findClip("wave"),
    };
  }, [animations]);

  const mixerStateRef = useRef({
    mixer: null,
    idleAction: null,
    walkAction: null,
    waveAction: null,
    antennaBones: [],
    eyeMap: null,
  });

  const animRef = useRef({
    yaw: 0,
    walkWeight: 0,
    waveWeight: 0,
    walkTimeScale: 0.78,
    prevVx: 0,
    prevVz: 0,
    bendX: 0,
    bendZ: 0,
    velX: 0,
    velZ: 0,
    blinkTimer: 2.2,
    blinkRemaining: 0,
    isBlinking: false,
  });

  const scratch = useMemo(
    () => ({
      springEuler: new THREE.Euler(0, 0, 0, "XYZ"),
      springQuat: new THREE.Quaternion(),
    }),
    []
  );

  // Set up AnimationMixer & immediately evaluate Idle so frame 1 never flashes T-pose
  useEffect(() => {
    const state = mixerStateRef.current;
    const mixer = new THREE.AnimationMixer(modelScene);

    const setupAction = (clip, initialWeight) => {
      if (!clip) return null;
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      action.enabled = true;
      action.setEffectiveWeight(initialWeight);
      action.play();
      return action;
    };

    const idleAction = setupAction(clips.idle, 1);
    const walkAction = setupAction(clips.walk, 0);
    const waveAction = setupAction(clips.wave, 0);

    mixer.update(0);

    state.mixer = mixer;
    state.idleAction = idleAction;
    state.walkAction = walkAction;
    state.waveAction = waveAction;
    state.antennaBones = antennaBones;
    state.eyeMap = clonedEyeMap;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(modelScene);
      state.mixer = null;
      state.idleAction = null;
      state.walkAction = null;
      state.waveAction = null;
      state.antennaBones = [];
      state.eyeMap = null;
    };
  }, [modelScene, clips, antennaBones, clonedEyeMap]);

  // Clean up locally created resources on unmount
  useEffect(() => {
    return () => {
      shadowTex?.dispose();
      clonedEyeMap?.dispose();
      clonedEyeMat?.dispose();
    };
  }, [shadowTex, clonedEyeMap, clonedEyeMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const anim = animRef.current;
    const mixerState = mixerStateRef.current;

    const motion = motionRef?.current || { vx: 0, vz: 0, speed: 0 };
    const speed = Math.min(1.2, Math.max(0, motion.speed || 0));
    const isMoving = speed > 0.04;

    // 1. Smoothly turn Monomo toward walking direction (facing +Z at yaw = 0)
    if (isMoving) {
      const targetYaw = Math.atan2(motion.vx, motion.vz);
      let diff = targetYaw - anim.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      anim.yaw += diff * (1 - Math.exp(-12 * dt));
    } else if (isNearSpot) {
      // Friendly slight 3/4 turn when waving at a planet landmark
      let diff = 0.22 - anim.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      anim.yaw += diff * (1 - Math.exp(-4.2 * dt));
    }

    if (rootRef.current) {
      rootRef.current.rotation.y = anim.yaw;
    }

    // 2. Smoothly crossfade Idle / Walk / Wave skeletal animations
    const targetWalk = isMoving
      ? THREE.MathUtils.clamp((speed - 0.03) / 0.28, 0, 1)
      : 0;
    const targetWave = isNearSpot && !isMoving ? 1 : 0;

    anim.walkWeight = THREE.MathUtils.lerp(
      anim.walkWeight,
      targetWalk,
      1 - Math.exp(-10 * dt)
    );
    anim.waveWeight = THREE.MathUtils.lerp(
      anim.waveWeight,
      targetWave * (1 - anim.walkWeight),
      1 - Math.exp(-7 * dt)
    );
    anim.walkTimeScale = THREE.MathUtils.lerp(
      anim.walkTimeScale,
      0.78 + speed * 0.92,
      1 - Math.exp(-12 * dt)
    );
    const idleWeight = Math.max(0, 1 - anim.walkWeight - anim.waveWeight);

    if (mixerState.mixer) {
      if (mixerState.idleAction) {
        mixerState.idleAction.setEffectiveWeight(idleWeight);
      }
      if (mixerState.walkAction) {
        mixerState.walkAction.setEffectiveWeight(anim.walkWeight);
        mixerState.walkAction.setEffectiveTimeScale(anim.walkTimeScale);
      }
      if (mixerState.waveAction) {
        mixerState.waveAction.setEffectiveWeight(anim.waveWeight);
      }
      mixerState.mixer.update(dt);
    }

    // 3. Layer spring-damped inertia across the 10-bone antenna for juicy turns/stops
    const accelWorldX = (motion.vx - anim.prevVx) / Math.max(dt, 0.016);
    const accelWorldZ = (motion.vz - anim.prevVz) / Math.max(dt, 0.016);
    anim.prevVx = motion.vx;
    anim.prevVz = motion.vz;

    const cosY = Math.cos(anim.yaw);
    const sinY = Math.sin(anim.yaw);
    const localAccelX = accelWorldX * cosY - accelWorldZ * sinY;
    const localAccelZ = accelWorldX * sinY + accelWorldZ * cosY;

    const impulseX = THREE.MathUtils.clamp(localAccelX * 0.045, -1.2, 1.2);
    const impulseZ = THREE.MathUtils.clamp(localAccelZ * 0.045, -1.2, 1.2);

    const stiffness = 34;
    const damping = 5.4;
    anim.velX +=
      ((impulseX - anim.bendX) * stiffness - anim.velX * damping) * dt;
    anim.velZ +=
      ((impulseZ - anim.bendZ) * stiffness - anim.velZ * damping) * dt;
    anim.bendX = THREE.MathUtils.clamp(anim.bendX + anim.velX * dt, -0.55, 0.55);
    anim.bendZ = THREE.MathUtils.clamp(anim.bendZ + anim.velZ * dt, -0.55, 0.55);

    const activeAntennaBones = mixerState.antennaBones;
    if (activeAntennaBones.length > 0) {
      for (let i = 0; i < activeAntennaBones.length; i++) {
        const weight = 0.03 + (i / activeAntennaBones.length) * 0.065;
        // Local bone X bends backward/forward, local Z bends side-to-side
        scratch.springEuler.set(
          anim.bendZ * weight * 1.4,
          0,
          anim.bendX * weight * 1.4
        );
        scratch.springQuat.setFromEuler(scratch.springEuler);
        activeAntennaBones[i].quaternion.multiply(scratch.springQuat);
      }
    }

    // 4. Periodic blink by shifting eye texture horizontally to the artist's blink cell
    const eyeMap = mixerState.eyeMap;
    if (eyeMap) {
      if (anim.blinkRemaining > 0) {
        anim.blinkRemaining -= dt;
        if (anim.blinkRemaining <= 0 && anim.isBlinking) {
          anim.isBlinking = false;
          eyeMap.offset.x = 0;
        }
      } else {
        anim.blinkTimer -= dt;
        if (anim.blinkTimer <= 0) {
          anim.isBlinking = true;
          anim.blinkRemaining = 0.12;
          anim.blinkTimer = 2.6 + (Math.sin(t * 13.7) * 0.5 + 0.5) * 2.5;
          eyeMap.offset.x = EYE_BLINK_UV_OFFSET_X;
        }
      }
    }

    // 5. Smooth contact shadow pulse synced to Walk's 0.8s double-step cadence
    if (shadowRef.current) {
      let walkPulse = 0;
      if (anim.walkWeight > 0.02 && mixerState.walkAction) {
        const duration = mixerState.walkAction.getClip().duration || 0.8;
        const phase = (mixerState.walkAction.time / duration) * Math.PI * 2;
        const smoothHop = 0.5 + 0.5 * Math.cos(phase * 2);
        walkPulse = smoothHop * anim.walkWeight * 0.11;
      }
      const shadowScale = 1 - walkPulse;
      shadowRef.current.scale.set(shadowScale, shadowScale, 1);
    }
  });

  return (
    <group
      position={position}
      scale={scale}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick(e);
      }}
    >
      {/* Grounding contact shadow disc (excluded from Monomo's ASCII mask so it darkens the ASCII grass) */}
      {shadowTex && (
        <mesh
          ref={shadowRef}
          position={[0, 0.015, 0.02]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={1}
          userData={{ isMonomoShadow: true }}
        >
          <planeGeometry args={[1.08, 1.08]} />
          <meshBasicMaterial
            map={shadowTex}
            transparent
            depthWrite={false}
            opacity={0.78}
          />
        </mesh>
      )}

      <group ref={rootRef}>
        <primitive object={modelScene} />
      </group>
    </group>
  );
}

useGLTF.preload(MONOMO_GLB_PATH);
