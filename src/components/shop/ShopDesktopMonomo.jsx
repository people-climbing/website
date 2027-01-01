"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

import { wrapAngle } from "@/lib/math";
import {
  MONOMO_GLB_PATH,
  cloneMonomoRig,
  findClip,
  stepEyeBlink,
} from "@/lib/monomoRig";
import ShopMonomoCanvas, {
  useMonomoReady,
  useMonomoRigDisposal,
} from "./monomo/ShopMonomoCanvas";
import {
  applyShirtAtlasToRig,
  buildIsolatedShirtGeometry,
  getCachedShirtAtlas,
  getOrBuildShirtAtlas,
} from "./monomo/shirtAtlas";
import {
  applyCursorHeadRig,
  useCursorHeadTracking,
} from "./monomo/useCursorHeadTracking";
import styles from "./ShopDesktopMonomo.module.css";

const CONTRAST_SHORTS_COLOR = "#25272d";
const CAMERA_CONFIG = {
  position: [0, 0.02, 4.65],
  fov: 36,
  near: 0.1,
  far: 20,
};

// Back-showcase choreography timings (seconds)
const SPIN_TO_BACK_SEC = 0.42;
const HOLD_BACK_SEC = 1.45;
const SPIN_TO_FRONT_SEC = 0.45;
const DRAG_RADIANS_PER_PX = 0.012;

function findShirtSkeleton(scene) {
  let skeleton = null;
  scene.traverse((node) => {
    if (skeleton || !node.isSkinnedMesh) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    if (node.name === "o-shirt" || mats.some((m) => m?.name === "mat_shirt")) {
      skeleton = node.skeleton;
    }
  });
  return skeleton;
}

function DesktopTryOnMonomoModel({
  pointerTargetRef,
  tryOnItem,
  isCartOpen,
  dragStateRef,
  onReady,
}) {
  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);
  const invalidate = useThree((state) => state.invalidate);
  const markReadyFrame = useMonomoReady(onReady);

  const rig = useMemo(() => {
    const shirtSkeleton = findShirtSkeleton(sourceScene);
    return cloneMonomoRig(sourceScene, {
      cloneShirt: true,
      cloneShorts: true,
      transformShirtGeometry: (geometry) =>
        buildIsolatedShirtGeometry(geometry, shirtSkeleton),
    });
  }, [sourceScene]);

  useMonomoRigDisposal(rig);

  const clips = useMemo(
    () => ({
      idle: findClip(animations, "idle"),
      backShowcase: findClip(animations, "backshowcase"),
    }),
    [animations]
  );

  const rootGroupRef = useRef(null);

  const animRef = useRef({
    mixer: null,
    idleAction: null,
    backAction: null,
    yaw: 0,
    pitch: 0,
    prevYaw: 0,
    antennaSway: { bend: 0, vel: 0 },
    popEnergy: 0,
    // Back-showcase & manual-drag rotation state (owned locally by model)
    showcasePhase: "idle",
    showcaseTimer: 0,
    spinAngle: 0,
    showcaseStartAngle: 0,
    showcaseTargetAngle: Math.PI,
    showcaseDuration: SPIN_TO_BACK_SEC,
    returnStartAngle: Math.PI,
    returnStartBackWeight: 1,
    returnDuration: SPIN_TO_FRONT_SEC,
    manualTarget: 0,
    manualVel: 0,
    wasDragging: false,
    lastDragSeq: 0,
    lastResetToken: 0,
    backWeight: 0,
    lastTriedSlug: null,
    blink: { timer: 2.1, remaining: 0 },
  });

  const scratch = useMemo(
    () => ({
      euler: new THREE.Euler(0, 0, 0, "YXZ"),
      quat: new THREE.Quaternion(),
    }),
    []
  );

  const triggerBackShowcase = useCallback(() => {
    const state = animRef.current;
    if (dragStateRef?.current?.isDragging) return;
    state.popEnergy = 1;

    if (state.showcasePhase === "holdBack") {
      state.showcaseTimer = 0;
      return;
    }

    if (state.showcasePhase === "spinToFront") {
      const progress = THREE.MathUtils.clamp(
        Math.abs(state.spinAngle) / Math.PI,
        0,
        1
      );
      const wrapped = wrapAngle(state.spinAngle);
      state.spinAngle = wrapped;
      state.showcaseStartAngle = wrapped;
      state.showcaseTargetAngle = wrapped < 0 ? -Math.PI : Math.PI;
      state.showcaseDuration = Math.max(0.12, (1 - progress) * SPIN_TO_BACK_SEC);
      state.showcasePhase = "spinToBack";
      state.showcaseTimer = 0;
      return;
    }

    if (state.showcasePhase === "idle") {
      const wrapped = wrapAngle(state.spinAngle);
      state.spinAngle = wrapped;
      state.manualTarget = wrapped;
      state.manualVel = 0;
      state.showcaseStartAngle = wrapped;
      state.showcaseTargetAngle = wrapped < 0 ? -Math.PI : Math.PI;
      state.showcaseDuration = SPIN_TO_BACK_SEC;
      state.showcasePhase = "spinToBack";
      state.showcaseTimer = 0;
      if (state.backAction) {
        state.backAction.reset();
        state.backAction.play();
      }
    }
  }, [dragStateRef]);

  // Set up AnimationMixer with Idle + BackShowcase clips
  useEffect(() => {
    const state = animRef.current;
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
    const backAction = setupAction(clips.backShowcase, 0);
    mixer.update(0);

    state.mixer = mixer;
    state.idleAction = idleAction;
    state.backAction = backAction;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig.modelScene);
      state.mixer = null;
      state.idleAction = null;
      state.backAction = null;
    };
  }, [rig, clips]);

  // Swap Monomo's 3D shirt texture (and contrast shorts for light tees) & launch BackShowcase
  useEffect(() => {
    let cancelled = false;
    const state = animRef.current;
    if (!rig.shirtMat) return;

    const applyAtlas = (atlas, shouldSpin) => {
      applyShirtAtlasToRig(rig, atlas, CONTRAST_SHORTS_COLOR);
      invalidate();
      if (shouldSpin) {
        triggerBackShowcase();
      }
    };

    if (!tryOnItem) {
      state.lastTriedSlug = null;
      applyShirtAtlasToRig(rig, null, CONTRAST_SHORTS_COLOR);
      invalidate();
      return;
    }

    // Launch BackShowcase on subsequent shirt changes (skip spinning immediately on initial load)
    const key = tryOnItem.slug;
    const hadPreviousShirt = state.lastTriedSlug !== null;
    const isNewShirt = state.lastTriedSlug !== key;
    state.lastTriedSlug = key;

    const frontSrc = tryOnItem.primaryImg?.shopSrc || tryOnItem.primaryImg?.src;
    const backSrc = tryOnItem.hoverImg?.shopSrc || tryOnItem.hoverImg?.src;
    const shouldSpin = isNewShirt && hadPreviousShirt;

    const cached = getCachedShirtAtlas(frontSrc, backSrc, tryOnItem.blobColor);
    if (cached) {
      applyAtlas(cached, shouldSpin);
      return;
    }

    getOrBuildShirtAtlas(frontSrc, backSrc, tryOnItem.blobColor).then(
      (atlas) => {
        if (!atlas || cancelled) return;
        applyAtlas(atlas, shouldSpin);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [rig, tryOnItem, triggerBackShowcase, invalidate]);

  // If the cart opens while mid-showcase, smoothly spin back to front so Monomo looks up at the cart
  useEffect(() => {
    if (!isCartOpen) return;
    const state = animRef.current;
    if (
      state.showcasePhase === "spinToBack" ||
      state.showcasePhase === "holdBack"
    ) {
      const progress = THREE.MathUtils.clamp(
        Math.abs(state.spinAngle) / Math.PI,
        0,
        1
      );
      state.returnStartAngle = state.spinAngle;
      state.returnStartBackWeight = state.backWeight;
      state.returnDuration = Math.max(0.08, progress * SPIN_TO_FRONT_SEC);
      state.showcasePhase = "spinToFront";
      state.showcaseTimer = 0;
    }
  }, [isCartOpen]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const anim = animRef.current;

    markReadyFrame();

    // 1. Read immutable pointer-drag input (parent) and advance local rotation/showcase physics
    const drag = dragStateRef?.current;
    const isDraggingNow = Boolean(drag?.isDragging);

    if (drag) {
      if (drag.resetToken !== anim.lastResetToken) {
        anim.lastResetToken = drag.resetToken;
        anim.showcasePhase = "idle";
        anim.showcaseTimer = 0;
        anim.spinAngle = wrapAngle(anim.spinAngle);
        anim.manualTarget = 0;
        anim.manualVel = 0;
      }

      if (isDraggingNow && !anim.wasDragging) {
        // Grabbed Monomo: seamlessly inherit current angle (even mid-showcase)
        anim.showcasePhase = "idle";
        anim.showcaseTimer = 0;
        anim.manualTarget = anim.spinAngle;
        anim.manualVel = 0;
        anim.lastDragSeq = drag.cumAngle;
      } else if (isDraggingNow) {
        const dragDelta = drag.cumAngle - anim.lastDragSeq;
        anim.lastDragSeq = drag.cumAngle;
        anim.manualTarget += dragDelta;
      } else if (!isDraggingNow && anim.wasDragging) {
        // Released Monomo: inherit release angular velocity for smooth glide
        anim.manualVel = drag.releaseVelocity;
      }
      anim.wasDragging = isDraggingNow;
    }

    let targetBackWeight = 0;
    if (isDraggingNow) {
      const follow = 1 - Math.exp(-22 * dt);
      anim.spinAngle = THREE.MathUtils.lerp(
        anim.spinAngle,
        anim.manualTarget,
        follow
      );
      targetBackWeight = 0;
    } else if (anim.showcasePhase === "spinToBack") {
      anim.showcaseTimer += dt;
      const p = THREE.MathUtils.clamp(
        anim.showcaseTimer / anim.showcaseDuration,
        0,
        1
      );
      const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
      anim.spinAngle = THREE.MathUtils.lerp(
        anim.showcaseStartAngle,
        anim.showcaseTargetAngle,
        ease
      );
      targetBackWeight = ease;
      if (p >= 1) {
        anim.showcasePhase = "holdBack";
        anim.showcaseTimer = 0;
        anim.spinAngle = anim.showcaseTargetAngle;
      }
    } else if (anim.showcasePhase === "holdBack") {
      anim.showcaseTimer += dt;
      anim.spinAngle = anim.showcaseTargetAngle;
      targetBackWeight = 1;
      if (anim.showcaseTimer >= HOLD_BACK_SEC) {
        anim.returnStartAngle = anim.spinAngle;
        anim.returnStartBackWeight = 1;
        anim.returnDuration = SPIN_TO_FRONT_SEC;
        anim.showcasePhase = "spinToFront";
        anim.showcaseTimer = 0;
      }
    } else if (anim.showcasePhase === "spinToFront") {
      anim.showcaseTimer += dt;
      const p = THREE.MathUtils.clamp(
        anim.showcaseTimer / anim.returnDuration,
        0,
        1
      );
      const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
      anim.spinAngle = THREE.MathUtils.lerp(anim.returnStartAngle, 0, ease);
      targetBackWeight = THREE.MathUtils.lerp(
        anim.returnStartBackWeight,
        0,
        ease
      );
      if (p >= 1) {
        anim.showcasePhase = "idle";
        anim.showcaseTimer = 0;
        anim.spinAngle = 0;
        anim.manualTarget = 0;
        anim.manualVel = 0;
        targetBackWeight = 0;
      }
    } else if (drag) {
      // Smooth inertia glide after releasing a manual drag (or smooth reset to 0)
      if (Math.abs(anim.manualVel) > 0.002) {
        anim.manualTarget += anim.manualVel * dt;
        anim.manualVel *= Math.exp(-5.5 * dt);
      } else {
        anim.manualVel = 0;
      }
      const follow = 1 - Math.exp(-14 * dt);
      anim.spinAngle = THREE.MathUtils.lerp(
        anim.spinAngle,
        anim.manualTarget,
        follow
      );
      if (
        Math.abs(anim.manualTarget - anim.spinAngle) < 0.0005 &&
        anim.manualVel === 0
      ) {
        anim.spinAngle = anim.manualTarget;
      }
      targetBackWeight = 0;
    } else {
      anim.spinAngle = 0;
      targetBackWeight = 0;
    }

    const weightDamp = 1 - Math.exp(-12 * dt);
    anim.backWeight = THREE.MathUtils.lerp(
      anim.backWeight,
      targetBackWeight,
      weightDamp
    );
    if (anim.backWeight < 0.002 && targetBackWeight === 0) anim.backWeight = 0;
    if (anim.backWeight > 0.998 && targetBackWeight === 1) anim.backWeight = 1;

    if (anim.mixer) {
      anim.idleAction?.setEffectiveWeight(1 - anim.backWeight);
      anim.backAction?.setEffectiveWeight(anim.backWeight);
      anim.mixer.update(dt);
    }

    // 2. Smoothly turn head & torso to follow the cursor (or look up at the cart drawer when open),
    // faded cleanly during BackShowcase or when manually rotated to face backward.
    const isShowcasing = anim.showcasePhase !== "idle";
    const frontFacing = Math.max(0, Math.cos(anim.spinAngle));
    let targetYaw = 0;
    let targetPitch = 0;
    if (!isShowcasing && !isDraggingNow) {
      if (isCartOpen) {
        targetYaw = 0.58;
        targetPitch = 0.54;
      } else if (pointerTargetRef?.current) {
        targetYaw = pointerTargetRef.current.yaw;
        targetPitch = pointerTargetRef.current.pitch;
      }
    }

    applyCursorHeadRig(rig, anim, scratch, dt, {
      targetYaw,
      targetPitch,
      lookInfluence: (1 - anim.backWeight) * frontFacing,
      lookSpeed: 8.5,
      torsoPitch: 0.28,
      torsoYaw: 0.32,
      headPitch: 0.82,
      headYaw: 0.74,
      headRoll: -0.1,
    });

    // 3. Tactile pop bounce + smooth 180° turntable rotation
    if (anim.popEnergy > 0.001) {
      anim.popEnergy *= Math.exp(-8 * dt);
    } else {
      anim.popEnergy = 0;
    }

    if (rootGroupRef.current) {
      const pop = Math.sin(anim.popEnergy * Math.PI) * 0.045;
      rootGroupRef.current.position.y = -1.04 + pop * 1.1;
      rootGroupRef.current.scale.set(
        1 - pop * 0.3,
        1 + pop * 0.55,
        1 - pop * 0.3
      );
      rootGroupRef.current.rotation.y = anim.spinAngle;
    }

    // 4. Periodic natural eye blink
    stepEyeBlink(rig.eyeMap, anim.blink, dt, t);
  });

  return (
    <group ref={rootGroupRef} position={[0, -1.04, 0]}>
      <primitive object={rig.modelScene} />
    </group>
  );
}

/**
 * Desktop /shop interactive Monomo standing beside the orbiting shirts:
 * - Follows the user's cursor with his head & upper torso (and looks up at the cart when open).
 * - Live-swaps his 3D shirt mesh with isolated chest/back prints and solid sleeves.
 * - Spins 180° on shirt change to show off the back design, and supports click-and-drag 360° rotation.
 */
export default function ShopDesktopMonomo({
  tryOnItem = null,
  accentColor = "#9cc8ff",
  isCartOpen = false,
  paused = false,
  onReady,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const hostRef = useRef(null);

  const pointerTargetRef = useCursorHeadTracking(hostRef, {
    headOffsetY: 0.36,
    rangeX: 460,
    rangeY: 340,
    paused,
  });

  const dragStateRef = useRef({
    isDragging: false,
    pointerId: null,
    lastX: 0,
    lastTime: 0,
    cumAngle: 0,
    liveVelocity: 0,
    releaseVelocity: 0,
    resetToken: 0,
  });

  const handlePointerDown = useCallback((event) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const drag = dragStateRef.current;
    drag.isDragging = true;
    drag.pointerId = event.pointerId;
    drag.lastX = event.clientX;
    drag.lastTime = performance.now();
    drag.liveVelocity = 0;
    drag.releaseVelocity = 0;
    setIsDragging(true);
  }, []);

  const handlePointerMove = useCallback((event) => {
    const drag = dragStateRef.current;
    if (!drag.isDragging || drag.pointerId !== event.pointerId) {
      return;
    }
    const now = performance.now();
    const dx = event.clientX - drag.lastX;
    const dt = Math.max(0.008, (now - drag.lastTime) / 1000);
    drag.lastX = event.clientX;
    drag.lastTime = now;

    const deltaAngle = dx * DRAG_RADIANS_PER_PX;
    drag.cumAngle += deltaAngle;
    const instVel = THREE.MathUtils.clamp(deltaAngle / dt, -14, 14);
    drag.liveVelocity = drag.liveVelocity * 0.45 + instVel * 0.55;
  }, []);

  const endDrag = useCallback((event) => {
    const drag = dragStateRef.current;
    if (!drag.isDragging || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drag.releaseVelocity =
      performance.now() - drag.lastTime > 80 ? 0 : drag.liveVelocity;
    drag.isDragging = false;
    drag.pointerId = null;
    setIsDragging(false);
  }, []);

  const handleDoubleClick = useCallback(() => {
    dragStateRef.current.resetToken += 1;
  }, []);

  const stageClassName = [
    styles.stage,
    styles.stageDraggable,
    isDragging ? styles.stageDragging : "",
  ]
    .filter(Boolean)
    .join(" ");

  const label = tryOnItem
    ? `Monomo wearing ${tryOnItem.title} — drag to rotate`
    : "Monomo — drag to rotate";

  return (
    <div
      ref={hostRef}
      role="img"
      className={stageClassName}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={handleDoubleClick}
      aria-label={label}
      title={
        tryOnItem
          ? `wearing ${tryOnItem.title} — drag to rotate`
          : "drag to rotate"
      }
    >
      <ShopMonomoCanvas
        camera={CAMERA_CONFIG}
        accentColor={accentColor}
        paused={paused}
        activeInteraction={isDragging}
        ambientIntensity={0.54}
        hemiIntensity={0.76}
        keyIntensity={1.9}
        frontFillIntensity={0.42}
        rimIntensity={0.95}
        interactive
      >
        <DesktopTryOnMonomoModel
          pointerTargetRef={pointerTargetRef}
          tryOnItem={tryOnItem}
          isCartOpen={isCartOpen}
          dragStateRef={dragStateRef}
          onReady={onReady}
        />
      </ShopMonomoCanvas>
    </div>
  );
}
