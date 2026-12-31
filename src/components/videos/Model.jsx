"use client";
import { memo, useRef, useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { wrapAngle } from "@/lib/math";

const DANCE_BPM = 124;
const BEATS_PER_SECOND = DANCE_BPM / 60;
const BEATS_PER_MOVE = 8;
const FALL_GRAVITY = 18;
const FLOOR_Y = -1;

const SHARED_HITBOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const SHARED_HITBOX_MAT = new THREE.MeshBasicMaterial({
  colorWrite: false,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const SHARED_RING_GEO = new THREE.CircleGeometry(0.6, 64);
const SHARED_RING_MAT = new THREE.MeshStandardMaterial({
  color: "white",
  emissive: "white",
  emissiveIntensity: 4,
  transparent: true,
  opacity: 0.8,
  toneMapped: false,
});

const DANCE_POSE_SCRATCH = {
  x: 0,
  y: 0,
  z: 0,
  rotX: 0,
  rotZ: 0,
  twistY: 0,
  scaleY: 1,
  spinSpeed: 0,
};

function dampSnap(current, target, alpha) {
  const next = THREE.MathUtils.lerp(current, target, alpha);
  return Math.abs(next - target) < 0.0005 ? target : next;
}

function resetHoverAnimState(anim) {
  anim.mixer = null;
  anim.hoverAction = null;
  anim.idleAction = null;
  anim.blend = 0;
  anim.elapsed = 0;
}

function getDancePose(moveIndex, beat, dir, out = DANCE_POSE_SCRATCH) {
  const beatAngle = beat * Math.PI;
  const sinBeat = Math.sin(beatAngle);
  const cosBeat = Math.cos(beatAngle);
  const absSin = Math.abs(sinBeat);
  const hop = Math.pow(absSin, 0.75);
  const impact = Math.pow(Math.abs(cosBeat), 4);

  switch (moveIndex) {
    case 0: // Two-step bounce
      out.x = sinBeat * 0.34 * dir;
      out.y = hop * 0.44;
      out.z = Math.cos(beatAngle * 2) * 0.09;
      out.rotX = Math.sin(beatAngle * 2) * 0.14;
      out.rotZ = -sinBeat * 0.26 * dir;
      out.twistY = sinBeat * 0.38 * dir;
      out.scaleY = 1 - 0.16 * impact + 0.11 * hop;
      out.spinSpeed = -0.55;
      return out;

    case 1: { // Disco groove & spin flourish
      const spinAccent = Math.pow(Math.max(0, sinBeat), 2);
      const discoHop = Math.pow(absSin, 0.65);
      out.x = Math.sin(beatAngle * 0.5) * 0.28 * dir;
      out.y = discoHop * 0.35;
      out.z = Math.cos(beatAngle * 0.5) * 0.2;
      out.rotX = -0.11 + Math.sin(beatAngle * 2) * 0.16;
      out.rotZ = sinBeat * 0.28 * dir;
      out.twistY = 0;
      out.scaleY = 1 - 0.13 * impact + 0.12 * discoHop;
      out.spinSpeed = (-0.7 - spinAccent * 4.4) * dir;
      return out;
    }

    case 2: { // Twist & double-time shimmy
      const doubleHop = Math.abs(Math.sin(beatAngle * 2));
      const doubleImpact = Math.pow(Math.cos(beatAngle * 2), 4);
      out.x = sinBeat * 0.4 * dir;
      out.y = doubleHop * 0.22;
      out.z = 0;
      out.rotX = cosBeat * 0.14;
      out.rotZ = Math.sin(beatAngle * 2) * 0.22 * dir;
      out.twistY = Math.sin(beatAngle * 2) * 0.55 * dir;
      out.scaleY = 1 - 0.14 * doubleImpact + 0.08 * doubleHop;
      out.spinSpeed = -0.45;
      return out;
    }

    case 3: // Party hop & sway
    default: {
      const highHop = Math.pow(absSin, 0.6);
      out.x = Math.sin(beatAngle * 0.5) * 0.32 * dir;
      out.y = highHop * 0.62;
      out.z = sinBeat * 0.17;
      out.rotX = -Math.sin(beatAngle * 2) * 0.18;
      out.rotZ = sinBeat * 0.3 * dir;
      out.twistY = sinBeat * 0.44 * dir;
      out.scaleY = 1 - 0.2 * impact + 0.15 * highHop;
      out.spinSpeed = -0.65;
      return out;
    }
  }
}

function Model({
  model,
  idx,
  gridCols = 4,
  gridRows = 2,
  spacingX = 3.6,
  spacingZ = 5.4,
  select,
  onOpen,
  overlayOpen,
  isSelected,
  isMobile = false,
}) {
  const hoverGroupRef = useRef();
  const danceRef = useRef();
  const modelRef = useRef();
  const ringRef = useRef();
  const clickedRef = useRef(false);
  const pointerDownRef = useRef(null);
  const spinAngleRef = useRef(0);
  const twistRef = useRef(0);
  const velYRef = useRef(0);
  const danceTimeRef = useRef(0);
  const danceCycleRef = useRef(0);
  const isHoveredRef = useRef(false);
  const isDancingRef = useRef(false);
  const hoverAnimRef = useRef({
    mixer: null,
    hoverAction: null,
    idleAction: null,
    blend: 0,
    elapsed: 0,
  });
  const modelPath = model.path ?? `/models/${model.name}/scene.gltf`;
  const { scene: sourceScene, animations } = useGLTF(modelPath);
  const scene = useMemo(() => cloneSkinned(sourceScene), [sourceScene]);

  const hoverClip = useMemo(
    () => animations?.find((clip) => /^onhover$/i.test(clip.name)) ?? null,
    [animations]
  );
  const idleClip = useMemo(
    () => animations?.find((clip) => /^idle$/i.test(clip.name)) ?? null,
    [animations]
  );
  const hasHoverAnimation = Boolean(hoverClip);
  const shouldLoopHover = model.hoverLoop !== false;

  const shouldDance = !overlayOpen && isSelected;

  useEffect(() => {
    if (shouldDance && !isDancingRef.current) {
      isDancingRef.current = true;
      danceTimeRef.current = 0;
      danceCycleRef.current += 1;
    } else if (!shouldDance && isDancingRef.current) {
      spinAngleRef.current = wrapAngle(spinAngleRef.current + twistRef.current);
      twistRef.current = 0;
      isDancingRef.current = false;
    }
  }, [shouldDance]);

  // Set up AnimationMixer for any model with an "onHover" clip (blending from "Idle" instead of T-pose)
  useEffect(() => {
    const anim = hoverAnimRef.current;
    if (!hoverClip) {
      resetHoverAnimState(anim);
      return;
    }

    const mixer = new THREE.AnimationMixer(scene);
    const hoverAction = mixer.clipAction(hoverClip);
    if (shouldLoopHover) {
      hoverAction.setLoop(THREE.LoopRepeat, Infinity);
      hoverAction.clampWhenFinished = false;
    } else {
      hoverAction.setLoop(THREE.LoopOnce, 1);
      hoverAction.clampWhenFinished = true;
    }
    hoverAction.enabled = true;

    let idleAction = null;
    if (idleClip) {
      idleAction = mixer.clipAction(idleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.clampWhenFinished = false;
      idleAction.enabled = true;
      idleAction.setEffectiveWeight(1);
      idleAction.play();

      hoverAction.setEffectiveWeight(0);
      hoverAction.setEffectiveTimeScale(0);
      hoverAction.play();
    } else {
      hoverAction.setEffectiveWeight(1);
      hoverAction.setEffectiveTimeScale(0);
      hoverAction.play();
    }

    // Evaluate immediately so the model never flashes its T-pose rest state on mount
    mixer.update(0);

    anim.mixer = mixer;
    anim.hoverAction = hoverAction;
    anim.idleAction = idleAction;
    anim.blend = 0;
    anim.elapsed = 0;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      resetHoverAnimState(anim);
    };
  }, [scene, hoverClip, idleClip, shouldLoopHover]);

  useEffect(() => {
    if (overlayOpen) {
      isHoveredRef.current = false;
      pointerDownRef.current = null;
    } else {
      clickedRef.current = false;
    }
  }, [overlayOpen]);

  // Enable self-shadowing & floor shadows and clear stale SkinnedMesh bounds
  useEffect(() => {
    scene.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
      if (node.isSkinnedMesh) {
        node.boundingBox = null;
        node.boundingSphere = null;
        node.frustumCulled = false;
      }
    });
  }, [scene]);

  // Calculate centered grid position for any gridCols x gridRows layout
  const row = Math.floor(idx / gridCols);
  const col = idx % gridCols;
  const danceDir = (row + col) % 2 === 0 ? 1 : -1;

  const x = (col - (gridCols - 1) / 2) * spacingX;
  const z = (row - (gridRows - 1) / 2) * spacingZ;

  // Lift the model itself based on its origin (feet vs center)
  const modelOffsetY = model.relativeOffsetY / 100;
  const baseScale = model.relativeScale / 100;
  const baseRotationY = model.relativeRotationY ?? 0;

  // Tight per-model hitbox fitted to the actual scaled resting bounds so hover
  // never floats above shorter models or blocks the row behind them.
  const [hitbox, setHitbox] = useState(() => ({
    size: [1.45, 1.45, 1.45],
    center: [0, FLOOR_Y + 0.72, 0],
  }));

  // Measure after Idle mixer evaluates so skinned models are measured in standing pose
  useEffect(() => {
    const hoverGroup = hoverGroupRef.current;
    const modelGroup = modelRef.current;
    if (!hoverGroup || !modelGroup) return;

    hoverGroup.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(modelGroup);
    if (box.isEmpty()) return;

    const hoverWorldPos = new THREE.Vector3();
    hoverGroup.getWorldPosition(hoverWorldPos);
    box.translate(hoverWorldPos.negate());

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    if (
      !Number.isFinite(size.x) ||
      !Number.isFinite(size.y) ||
      !Number.isFinite(size.z) ||
      size.y < 0.05 ||
      size.y > 10
    ) {
      return;
    }

    const padXZ = 0.28;
    const padY = 0.12;
    const nextW = THREE.MathUtils.clamp(size.x + padXZ, 0.9, 2.15);
    const nextH = THREE.MathUtils.clamp(size.y + padY, 0.85, 2.05);
    const nextD = THREE.MathUtils.clamp(size.z + padXZ, 0.9, 1.95);
    const clampedCenterY = THREE.MathUtils.clamp(
      center.y,
      FLOOR_Y + nextH * 0.45,
      FLOOR_Y + 1.1
    );

    const rafId = requestAnimationFrame(() => {
      setHitbox({
        size: [nextW, nextH, nextD],
        center: [
          THREE.MathUtils.clamp(center.x, -0.45, 0.45),
          clampedCenterY,
          THREE.MathUtils.clamp(center.z, -0.45, 0.45),
        ],
      });
    });

    return () => cancelAnimationFrame(rafId);
  }, [scene, hoverClip, idleClip, baseScale, modelOffsetY, baseRotationY]);

  const handlePointerOver = (e) => {
    if (isMobile || e.pointerType === "touch") return;
    e.stopPropagation();
    isHoveredRef.current = true;
    select(idx);
  };

  const handlePointerOut = (e) => {
    if (isMobile || e.pointerType === "touch") return;
    e.stopPropagation();
    const stillInside = e.intersections?.some((hit) => {
      let obj = hit.object;
      while (obj) {
        if (obj === hoverGroupRef.current) return true;
        obj = obj.parent;
      }
      return false;
    });

    if (!stillInside) {
      pointerDownRef.current = null;
      if (isHoveredRef.current) {
        isHoveredRef.current = false;
        if (!clickedRef.current) {
          select((prev) => (prev === idx ? null : prev));
        }
      }
    }
  };

  const handlePointerDown = (e) => {
    if (isMobile || e.pointerType === "touch") return;
    e.stopPropagation();
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e) => {
    if (isMobile || e.pointerType === "touch") return;
    e.stopPropagation();
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 14) {
      clickedRef.current = true;
      select(idx);
      onOpen(model.hash);
    }
  };

  // Play embedded "onHover" animation if available; otherwise dance procedurally while hovered/selected
  useFrame((_, delta) => {
    const danceGroup = danceRef.current;
    const modelGroup = modelRef.current;
    if (!danceGroup || !modelGroup) return;

    const dt = Math.min(delta, 0.1);

    if (hasHoverAnimation) {
      const anim = hoverAnimRef.current;
      const isHoverActive = isDancingRef.current;

      if (
        !isHoverActive &&
        anim.blend === 0 &&
        spinAngleRef.current === 0 &&
        (!ringRef.current || ringRef.current.scale.x === 1) &&
        (!anim.hoverAction ||
          (anim.hoverAction.getEffectiveTimeScale() === 0 &&
            (!anim.idleAction || anim.hoverAction.time === 0)))
      ) {
        if (anim.idleAction && anim.mixer) {
          anim.mixer.update(dt);
        }
        return;
      }

      const targetBlend = isHoverActive ? 1 : 0;
      const blendRate = isHoverActive ? 8.5 : 7.5;
      const blendDamp = 1 - Math.exp(-blendRate * dt);

      anim.blend = THREE.MathUtils.lerp(anim.blend, targetBlend, blendDamp);
      if (anim.blend < 0.002 && !isHoverActive) anim.blend = 0;
      if (anim.blend > 0.998 && isHoverActive) anim.blend = 1;

      if (anim.mixer && anim.hoverAction) {
        if (anim.idleAction) {
          anim.hoverAction.setEffectiveWeight(anim.blend);
          anim.idleAction.setEffectiveWeight(1 - anim.blend);

          // Pause & reset onHover at beat 0 once fully blended back to Idle so the next hover starts cleanly
          if (anim.blend === 0 && !isHoverActive) {
            if (anim.hoverAction.time !== 0 || anim.hoverAction.paused) {
              anim.hoverAction.reset();
              anim.hoverAction.play();
            }
            anim.hoverAction.setEffectiveWeight(0);
            anim.hoverAction.setEffectiveTimeScale(0);
            anim.elapsed = 0;
          } else if (isHoverActive) {
            anim.hoverAction.setEffectiveTimeScale(1);
          }
        } else {
          anim.hoverAction.setEffectiveWeight(1);
          anim.hoverAction.setEffectiveTimeScale(anim.blend);
        }
        anim.mixer.update(dt);
        if (isHoverActive) {
          anim.elapsed += dt;
        }
      }

      // Optional subtle 3/4 yaw sway while active so climbing arms, knees, and tails read clearly
      const useHoverSway = model.hoverSway !== false;
      const targetSpin =
        isHoverActive && useHoverSway
          ? Math.sin(anim.elapsed * 1.1) * 0.36
          : 0;
      spinAngleRef.current = THREE.MathUtils.lerp(
        spinAngleRef.current,
        targetSpin,
        blendDamp
      );
      if (!isHoverActive && Math.abs(spinAngleRef.current) < 0.0005) {
        spinAngleRef.current = 0;
      }

      if (ringRef.current) {
        const targetRing = isHoverActive
          ? 1 + 0.1 * Math.pow(Math.abs(Math.sin(anim.elapsed * 2.2)), 2)
          : 1;
        const s = dampSnap(ringRef.current.scale.x, targetRing, blendDamp);
        ringRef.current.scale.set(s, s, 1);
      }

      modelGroup.rotation.y = baseRotationY + spinAngleRef.current;
      return;
    }

    if (isDancingRef.current) {
      danceTimeRef.current += dt;
      const beat = danceTimeRef.current * BEATS_PER_SECOND;
      const moveIndex =
        (idx + danceCycleRef.current - 1 + Math.floor(beat / BEATS_PER_MOVE)) % 4;
      const pose = getDancePose(moveIndex, beat, danceDir, DANCE_POSE_SCRATCH);

      const targetX = pose.x;
      const targetY = FLOOR_Y + pose.y;
      const targetZ = pose.z;
      const targetScaleY = THREE.MathUtils.clamp(pose.scaleY, 0.72, 1.32);
      const targetScaleXZ = 1 / Math.sqrt(targetScaleY);

      const damp = 1 - Math.exp(-14 * dt);
      const prevY = danceGroup.position.y;

      danceGroup.position.x = THREE.MathUtils.lerp(danceGroup.position.x, targetX, damp);
      danceGroup.position.y = THREE.MathUtils.lerp(danceGroup.position.y, targetY, damp);
      danceGroup.position.z = THREE.MathUtils.lerp(danceGroup.position.z, targetZ, damp);
      danceGroup.rotation.x = THREE.MathUtils.lerp(danceGroup.rotation.x, pose.rotX, damp);
      danceGroup.rotation.z = THREE.MathUtils.lerp(danceGroup.rotation.z, pose.rotZ, damp);
      danceGroup.scale.x = THREE.MathUtils.lerp(danceGroup.scale.x, targetScaleXZ, damp);
      danceGroup.scale.y = THREE.MathUtils.lerp(danceGroup.scale.y, targetScaleY, damp);
      danceGroup.scale.z = THREE.MathUtils.lerp(danceGroup.scale.z, targetScaleXZ, damp);
      twistRef.current = THREE.MathUtils.lerp(twistRef.current, pose.twistY, damp);

      if (dt > 0) {
        velYRef.current = THREE.MathUtils.clamp(
          (danceGroup.position.y - prevY) / dt,
          -3,
          3
        );
      }

      spinAngleRef.current += pose.spinSpeed * dt;

      if (ringRef.current) {
        const pulse = 1 + 0.14 * Math.pow(Math.abs(Math.cos(beat * Math.PI)), 4);
        ringRef.current.scale.set(pulse, pulse, 1);
      }
    } else {
      if (
        danceGroup.position.y === FLOOR_Y &&
        velYRef.current === 0 &&
        danceGroup.position.x === 0 &&
        danceGroup.position.z === 0 &&
        danceGroup.rotation.x === 0 &&
        danceGroup.rotation.z === 0 &&
        danceGroup.scale.x === 1 &&
        danceGroup.scale.y === 1 &&
        danceGroup.scale.z === 1 &&
        twistRef.current === 0 &&
        spinAngleRef.current === 0 &&
        (!ringRef.current || ringRef.current.scale.x === 1)
      ) {
        return;
      }

      // Fall back to the floor under gravity
      if (danceGroup.position.y > FLOOR_Y || velYRef.current > 0) {
        velYRef.current -= FALL_GRAVITY * dt;
        danceGroup.position.y += velYRef.current * dt;

        if (danceGroup.position.y <= FLOOR_Y) {
          danceGroup.position.y = FLOOR_Y;
          const impactSpeed = Math.abs(velYRef.current);
          if (impactSpeed > 0.4) {
            const landingSquash = Math.min(0.16, impactSpeed * 0.025);
            danceGroup.scale.y = Math.min(danceGroup.scale.y, 1 - landingSquash);
            const xz = 1 / Math.sqrt(danceGroup.scale.y);
            danceGroup.scale.x = xz;
            danceGroup.scale.z = xz;
          }
          velYRef.current = 0;
        }
      } else {
        danceGroup.position.y = FLOOR_Y;
        velYRef.current = 0;
      }

      // Smoothly return horizontal offset, tilt, twist, and scale to resting pose
      const returnDamp = 1 - Math.exp(-10 * dt);
      danceGroup.position.x = dampSnap(danceGroup.position.x, 0, returnDamp);
      danceGroup.position.z = dampSnap(danceGroup.position.z, 0, returnDamp);
      danceGroup.rotation.x = dampSnap(danceGroup.rotation.x, 0, returnDamp);
      danceGroup.rotation.z = dampSnap(danceGroup.rotation.z, 0, returnDamp);
      danceGroup.scale.x = dampSnap(danceGroup.scale.x, 1, returnDamp);
      danceGroup.scale.y = dampSnap(danceGroup.scale.y, 1, returnDamp);
      danceGroup.scale.z = dampSnap(danceGroup.scale.z, 1, returnDamp);
      twistRef.current = dampSnap(twistRef.current, 0, returnDamp);
      spinAngleRef.current = dampSnap(spinAngleRef.current, 0, returnDamp);

      if (ringRef.current) {
        const s = dampSnap(ringRef.current.scale.x, 1, returnDamp);
        ringRef.current.scale.set(s, s, 1);
      }
    }

    modelGroup.rotation.y = baseRotationY + spinAngleRef.current + twistRef.current;
  });

  return (
    <group position={[x, 0, z]}>
      {/* Selection Circle - always mounted on shared geo/mat, toggled via visibility */}
      <mesh
        ref={ringRef}
        visible={isSelected}
        position={[0, FLOOR_Y + 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_RING_GEO}
        material={SHARED_RING_MAT}
        receiveShadow
        dispose={null}
      />

      <group
        ref={hoverGroupRef}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        {/* Stationary tightly-fitted hitbox so hover matches each model's real silhouette */}
        <mesh
          position={hitbox.center}
          scale={hitbox.size}
          geometry={SHARED_HITBOX_GEO}
          material={SHARED_HITBOX_MAT}
          dispose={null}
        />

        {/* Dance pivot anchored on the floor so squash-and-stretch and leans pivot from the feet */}
        <group ref={danceRef} position={[0, FLOOR_Y, 0]} rotation-order="ZXY">
          {/* Model - positioned with its specific lift */}
          <group position={[0, modelOffsetY, 0]}>
            <group
              scale={baseScale}
              rotation={[0, baseRotationY, 0]}
              ref={modelRef}
            >
              <primitive object={scene} />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

export default memo(Model);
