"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import styles from "./ShopCarouselMonomo.module.css";

const CAMERA_CONFIG = {
  position: [0, 0, 4.35],
  fov: 36,
  near: 0.1,
  far: 20,
};

function IdleLookMonomoModel({ direction = "down", onReady }) {
  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);
  const markReadyFrame = useMonomoReady(onReady);

  const rig = useMemo(() => cloneMonomoRig(sourceScene), [sourceScene]);
  useMonomoRigDisposal(rig);

  const clip = useMemo(
    () =>
      findClip(
        animations,
        direction === "up" ? "lookup" : "lookdown",
        "idle"
      ),
    [animations, direction]
  );

  const mixerRef = useRef(null);
  const blinkRef = useRef({
    timer: direction === "up" ? 1.8 : 2.6,
    remaining: 0,
  });

  useEffect(() => {
    if (!clip) {
      mixerRef.current = null;
      return;
    }

    const mixer = new THREE.AnimationMixer(rig.modelScene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.enabled = true;
    action.setEffectiveWeight(1);
    action.play();

    // Evaluate immediately so frame 1 never flashes T-pose
    mixer.update(direction === "up" ? 0.8 : 0);
    mixerRef.current = mixer;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig.modelScene);
      mixerRef.current = null;
    };
  }, [rig, clip, direction]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    markReadyFrame();
    mixerRef.current?.update(dt);
    stepEyeBlink(rig.eyeMap, blinkRef.current, dt, state.clock.getElapsedTime());
  });

  return (
    <group position={[0, -1.06, 0]}>
      <primitive object={rig.modelScene} />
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
  const isTop = direction === "down";
  const hostRef = useRef(null);
  const [hasMountedCanvas, setHasMountedCanvas] = useState(isTop);
  const [isVisible, setIsVisible] = useState(isTop);

  // Lazy-mount the bottom bookend Canvas only once its host approaches the viewport
  useEffect(() => {
    if (hasMountedCanvas) return;
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const mountObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasMountedCanvas(true);
          mountObserver.disconnect();
        }
      },
      { rootMargin: "300px 0px", threshold: 0.01 }
    );

    mountObserver.observe(el);
    return () => mountObserver.disconnect();
  }, [hasMountedCanvas]);

  // Pause rendering whenever scrolled off-screen
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: "120px 0px", threshold: 0.01 }
    );

    visibilityObserver.observe(el);
    return () => visibilityObserver.disconnect();
  }, []);

  return (
    <div ref={hostRef} className={styles.stage} aria-hidden="true">
      {hasMountedCanvas && (
        <ShopMonomoCanvas
          camera={CAMERA_CONFIG}
          accentColor={accentColor}
          paused={paused || !isVisible}
          ambientIntensity={0.5}
          hemiIntensity={0.72}
          keyIntensity={1.95}
          rimIntensity={0.9}
        >
          <IdleLookMonomoModel direction={direction} onReady={onReady} />
        </ShopMonomoCanvas>
      )}
    </div>
  );
}
