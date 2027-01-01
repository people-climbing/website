"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { wrapAngle } from "@/lib/math";
import {
  MONOMO_GLB_PATH,
  cloneMonomoRig,
  findClip,
  stepEyeBlink,
} from "@/lib/monomoRig";

const ZERO_MOTION = { vx: 0, vz: 0, speed: 0 };
const DEFAULT_POSITION = [0, 0, 0];
const SHADOW_POSITION = [0, 0.015, 0.02];
const SHADOW_ROTATION = [-Math.PI / 2, 0, 0];
const SHADOW_PLANE_ARGS = [1.08, 1.08];
const SHADOW_USER_DATA = { isMonomoShadow: true };

let cachedContactShadowTex = null;

function getContactShadowTexture() {
  if (cachedContactShadowTex) return cachedContactShadowTex;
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
  cachedContactShadowTex = tex;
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
function MonomoCharacter({
  position = DEFAULT_POSITION,
  scale = 0.74,
  motionRef,
  isNearSpot = false,
  onClick,
}) {
  const rootRef = useRef(null);
  const shadowRef = useRef(null);
  const activeRigRef = useRef(null);

  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);

  const shadowTex = useMemo(() => getContactShadowTexture(), []);

  // Clone the skinned hierarchy so multiple mounts/navigations stay isolated
  const rig = useMemo(
    () => cloneMonomoRig(sourceScene, { castShadow: true, receiveShadow: true }),
    [sourceScene]
  );

  const clips = useMemo(
    () => ({
      idle: findClip(animations, "idle"),
      walk: findClip(animations, "walk"),
      wave: findClip(animations, "wave"),
    }),
    [animations]
  );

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
    blink: { timer: 2.2, remaining: 0 },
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
    const mixer = new THREE.AnimationMixer(rig.modelScene);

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
    state.antennaBones = rig.antennaBones;
    state.eyeMap = rig.eyeMap;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig.modelScene);
      state.mixer = null;
      state.idleAction = null;
      state.walkAction = null;
      state.waveAction = null;
      state.antennaBones = [];
      state.eyeMap = null;
    };
  }, [rig, clips]);

  // StrictMode-safe disposal of cloned GPU resources & skeletons on real unmount
  useEffect(() => {
    activeRigRef.current = rig;
    return () => {
      activeRigRef.current = null;
      queueMicrotask(() => {
        if (activeRigRef.current !== rig) {
          rig.dispose();
        }
      });
    };
  }, [rig]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const anim = animRef.current;
    const mixerState = mixerStateRef.current;

    const motion = motionRef?.current || ZERO_MOTION;
    const speed = Math.min(1.2, Math.max(0, motion.speed || 0));
    const isMoving = speed > 0.04;

    // 1. Smoothly turn Monomo toward walking direction (facing +Z at yaw = 0)
    if (isMoving) {
      const targetYaw = Math.atan2(motion.vx, motion.vz);
      const diff = wrapAngle(targetYaw - anim.yaw);
      anim.yaw += diff * (1 - Math.exp(-12 * dt));
    } else if (isNearSpot) {
      // Friendly slight 3/4 turn when waving at a planet landmark
      const diff = wrapAngle(0.22 - anim.yaw);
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
    stepEyeBlink(mixerState.eyeMap, anim.blink, dt, t);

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
          position={SHADOW_POSITION}
          rotation={SHADOW_ROTATION}
          renderOrder={1}
          userData={SHADOW_USER_DATA}
        >
          <planeGeometry args={SHADOW_PLANE_ARGS} />
          <meshBasicMaterial
            map={shadowTex}
            transparent
            depthWrite={false}
            opacity={0.78}
          />
        </mesh>
      )}

      <group ref={rootRef}>
        <primitive object={rig.modelScene} />
      </group>
    </group>
  );
}

export default memo(MonomoCharacter);
