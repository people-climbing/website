"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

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
  applyCursorHeadRig,
  useCursorHeadTracking,
} from "./monomo/useCursorHeadTracking";
import styles from "./ShopItemMonomo.module.css";

const CAMERA_CONFIG = {
  position: [0, 0, 4.9],
  fov: 34,
  near: 0.1,
  far: 20,
};

function SittingMonomoModel({ pointerTargetRef, onReady }) {
  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);
  const markReadyFrame = useMonomoReady(onReady);

  const rig = useMemo(() => cloneMonomoRig(sourceScene), [sourceScene]);
  useMonomoRigDisposal(rig);

  const sittingClip = useMemo(
    () => findClip(animations, "sitting", "idle"),
    [animations]
  );

  const animRef = useRef({
    mixer: null,
    yaw: 0,
    pitch: 0,
    prevYaw: 0,
    antennaSway: { bend: 0, vel: 0 },
    blink: { timer: 2.4, remaining: 0 },
  });

  const scratch = useMemo(
    () => ({
      euler: new THREE.Euler(0, 0, 0, "YXZ"),
      quat: new THREE.Quaternion(),
    }),
    []
  );

  useEffect(() => {
    const state = animRef.current;
    if (!sittingClip) {
      state.mixer = null;
      return;
    }

    const mixer = new THREE.AnimationMixer(rig.modelScene);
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
      mixer.uncacheRoot(rig.modelScene);
      state.mixer = null;
    };
  }, [rig, sittingClip]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const anim = animRef.current;

    markReadyFrame();

    // 1. Seated idle breathing + gentle alternating leg swing
    anim.mixer?.update(dt);

    // 2. Smooth cursor-tracking head, subtle upper-torso turn & secondary antenna sway
    const target = pointerTargetRef.current;
    applyCursorHeadRig(rig, anim, scratch, dt, {
      targetYaw: target.yaw,
      targetPitch: target.pitch,
      lookSpeed: 9,
      torsoPitch: 0.22,
      torsoYaw: 0.24,
      headPitch: 0.85,
      headYaw: 0.82,
      headRoll: -0.08,
    });

    // 3. Periodic eye blink
    stepEyeBlink(rig.eyeMap, anim.blink, dt, state.clock.getElapsedTime());
  });

  return (
    <group position={[0, -1.05, 0]}>
      <primitive object={rig.modelScene} />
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
  const pointerTargetRef = useCursorHeadTracking(hostRef, {
    headOffsetY: 0.46,
    rangeX: 340,
    rangeY: 260,
    paused,
  });

  return (
    <div ref={hostRef} className={styles.perch} aria-hidden="true">
      <ShopMonomoCanvas
        camera={CAMERA_CONFIG}
        accentColor={accentColor}
        paused={paused}
        ambientIntensity={0.54}
        hemiIntensity={0.78}
        keyIntensity={1.9}
        rimIntensity={0.9}
      >
        <SittingMonomoModel
          pointerTargetRef={pointerTargetRef}
          onReady={onReady}
        />
      </ShopMonomoCanvas>
    </div>
  );
}
