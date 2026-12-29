"use client";
import { useRef, useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

const DANCE_BPM = 124;
const BEATS_PER_SECOND = DANCE_BPM / 60;
const BEATS_PER_MOVE = 8;
const FALL_GRAVITY = 18;

function wrapAngle(angle) {
  const twoPi = Math.PI * 2;
  return ((((angle + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

function getDancePose(moveIndex, beat, dir) {
  const beatAngle = beat * Math.PI;
  const sinBeat = Math.sin(beatAngle);
  const cosBeat = Math.cos(beatAngle);
  const absSin = Math.abs(sinBeat);
  const hop = Math.pow(absSin, 0.75);
  const impact = Math.pow(Math.abs(cosBeat), 4);

  switch (moveIndex) {
    case 0: // Two-step bounce
      return {
        x: sinBeat * 0.34 * dir,
        y: hop * 0.44,
        z: Math.cos(beatAngle * 2) * 0.09,
        rotX: Math.sin(beatAngle * 2) * 0.14,
        rotZ: -sinBeat * 0.26 * dir,
        twistY: sinBeat * 0.38 * dir,
        scaleY: 1 - 0.16 * impact + 0.11 * hop,
        spinSpeed: -0.55,
      };

    case 1: { // Disco groove & spin flourish
      const spinAccent = Math.pow(Math.max(0, sinBeat), 2);
      const discoHop = Math.pow(absSin, 0.65);
      return {
        x: Math.sin(beatAngle * 0.5) * 0.28 * dir,
        y: discoHop * 0.35,
        z: Math.cos(beatAngle * 0.5) * 0.2,
        rotX: -0.11 + Math.sin(beatAngle * 2) * 0.16,
        rotZ: sinBeat * 0.28 * dir,
        twistY: 0,
        scaleY: 1 - 0.13 * impact + 0.12 * discoHop,
        spinSpeed: (-0.7 - spinAccent * 4.4) * dir,
      };
    }

    case 2: { // Twist & double-time shimmy
      const doubleHop = Math.abs(Math.sin(beatAngle * 2));
      const doubleImpact = Math.pow(Math.cos(beatAngle * 2), 4);
      return {
        x: sinBeat * 0.4 * dir,
        y: doubleHop * 0.22,
        z: 0,
        rotX: cosBeat * 0.14,
        rotZ: Math.sin(beatAngle * 2) * 0.22 * dir,
        twistY: Math.sin(beatAngle * 2) * 0.55 * dir,
        scaleY: 1 - 0.14 * doubleImpact + 0.08 * doubleHop,
        spinSpeed: -0.45,
      };
    }

    case 3: // Party hop & sway
    default: {
      const highHop = Math.pow(absSin, 0.6);
      return {
        x: Math.sin(beatAngle * 0.5) * 0.32 * dir,
        y: highHop * 0.62,
        z: sinBeat * 0.17,
        rotX: -Math.sin(beatAngle * 2) * 0.18,
        rotZ: sinBeat * 0.3 * dir,
        twistY: sinBeat * 0.44 * dir,
        scaleY: 1 - 0.2 * impact + 0.15 * highHop,
        spinSpeed: -0.65,
      };
    }
  }
}

export default function Model({
  model,
  idx,
  gridCols = 4,
  gridRows = 2,
  spacingX = 3.6,
  spacingZ = 5.4,
  select,
  setHash,
  toggleOverlay,
  overlayOpen,
  isSelected,
  isMobile = false,
  isSwipingRef = null,
  onMobileSwipeHover = null,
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
  const climbRef = useRef({
    mixer: null,
    climbAction: null,
    idleAction: null,
    blend: 0,
    elapsed: 0,
  });
  const { scene, animations } = useGLTF(`/models/${model.name}/scene.gltf`);

  const climbClip = useMemo(
    () => animations?.find((clip) => /^climb$/i.test(clip.name)) ?? null,
    [animations]
  );
  const climbIdleClip = useMemo(
    () => animations?.find((clip) => /^climbidle$/i.test(clip.name)) ?? null,
    [animations]
  );
  const hasClimbAnimation = Boolean(climbClip);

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

  // Set up AnimationMixer for any model with a "Climb" clip (using "ClimbIdle" instead of T-pose)
  useEffect(() => {
    const climb = climbRef.current;
    if (!climbClip) {
      climb.mixer = null;
      climb.climbAction = null;
      climb.idleAction = null;
      climb.blend = 0;
      climb.elapsed = 0;
      return;
    }

    const mixer = new THREE.AnimationMixer(scene);
    const climbAction = mixer.clipAction(climbClip);
    climbAction.setLoop(THREE.LoopRepeat, Infinity);
    climbAction.clampWhenFinished = false;
    climbAction.enabled = true;

    let idleAction = null;
    if (climbIdleClip) {
      idleAction = mixer.clipAction(climbIdleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.clampWhenFinished = false;
      idleAction.enabled = true;
      idleAction.setEffectiveWeight(1);
      idleAction.play();

      climbAction.setEffectiveWeight(0);
      climbAction.play();
    } else {
      climbAction.setEffectiveWeight(1);
      climbAction.setEffectiveTimeScale(0);
      climbAction.play();
    }

    // Evaluate immediately so the model never flashes its T-pose rest state on mount
    mixer.update(0);

    climb.mixer = mixer;
    climb.climbAction = climbAction;
    climb.idleAction = idleAction;
    climb.blend = 0;
    climb.elapsed = 0;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      climb.mixer = null;
      climb.climbAction = null;
      climb.idleAction = null;
      climb.blend = 0;
      climb.elapsed = 0;
    };
  }, [scene, climbClip, climbIdleClip]);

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

  // Base floor height is -1
  const floorY = -1;
  // Lift the model itself based on its origin (feet vs center)
  const modelOffsetY = model.relativeOffsetY / 100;
  const baseScale = model.relativeScale / 100;
  const baseRotationY = model.relativeRotationY ?? 0;

  // Tight per-model hitbox fitted to the actual scaled resting bounds so hover
  // never floats above shorter models or blocks the row behind them.
  const [hitbox, setHitbox] = useState(() => ({
    size: [1.45, 1.45, 1.45],
    center: [0, floorY + 0.72, 0],
  }));

  // Measure after ClimbIdle mixer evaluates so skinned models are measured in standing pose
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
      floorY + nextH * 0.45,
      floorY + 1.1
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
  }, [scene, climbClip, climbIdleClip, baseScale, modelOffsetY, baseRotationY, floorY]);

  const handlePointerOver = (e) => {
    if (isMobile) {
      if (isSwipingRef?.current) {
        e.stopPropagation();
        onMobileSwipeHover?.(idx);
      }
      return;
    }
    e.stopPropagation();
    isHoveredRef.current = true;
    select(idx);
  };

  const handlePointerMove = (e) => {
    if (!isMobile || !isSwipingRef?.current) return;
    e.stopPropagation();
    onMobileSwipeHover?.(idx);
  };

  const handlePointerOut = (e) => {
    if (isMobile) return;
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
    if (isMobile) return;
    e.stopPropagation();
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e) => {
    if (isMobile) return;
    e.stopPropagation();
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 14) {
      clickedRef.current = true;
      select(idx);
      setHash(model.hash);
      toggleOverlay(true);
    }
  };

  // Play embedded "Climb" animation if available; otherwise dance while hovered/selected
  useFrame((_, delta) => {
    const danceGroup = danceRef.current;
    const modelGroup = modelRef.current;
    if (!danceGroup || !modelGroup) return;

    const dt = Math.min(delta, 0.1);

    if (hasClimbAnimation) {
      const climb = climbRef.current;
      const isClimbing = isDancingRef.current;
      const targetBlend = isClimbing ? 1 : 0;
      const blendDamp = 1 - Math.exp(-9 * dt);

      climb.blend = THREE.MathUtils.lerp(climb.blend, targetBlend, blendDamp);
      if (climb.blend < 0.001 && !isClimbing) climb.blend = 0;
      if (climb.blend > 0.999 && isClimbing) climb.blend = 1;

      if (climb.mixer && climb.climbAction) {
        if (climb.idleAction) {
          climb.climbAction.setEffectiveWeight(climb.blend);
          climb.idleAction.setEffectiveWeight(1 - climb.blend);
          climb.mixer.update(dt);
        } else {
          climb.climbAction.setEffectiveWeight(1);
          climb.climbAction.setEffectiveTimeScale(climb.blend);
          climb.mixer.update(dt);
        }
        if (isClimbing) {
          climb.elapsed += dt;
        }
      }

      // Subtle 3/4 yaw sway while climbing so arms, knees, and tails read clearly from front camera
      const targetSpin = isClimbing
        ? Math.sin(climb.elapsed * 1.1) * 0.36
        : 0;
      spinAngleRef.current = THREE.MathUtils.lerp(
        spinAngleRef.current,
        targetSpin,
        blendDamp
      );
      if (!isClimbing && Math.abs(spinAngleRef.current) < 0.0005) {
        spinAngleRef.current = 0;
      }

      if (ringRef.current) {
        const targetRing = isClimbing
          ? 1 + 0.1 * Math.pow(Math.abs(Math.sin(climb.elapsed * 2.2)), 2)
          : 1;
        const s = THREE.MathUtils.lerp(
          ringRef.current.scale.x,
          targetRing,
          blendDamp
        );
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
      const pose = getDancePose(moveIndex, beat, danceDir);

      const targetX = pose.x;
      const targetY = floorY + pose.y;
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
      // Fall back to the floor under gravity
      if (danceGroup.position.y > floorY || velYRef.current > 0) {
        velYRef.current -= FALL_GRAVITY * dt;
        danceGroup.position.y += velYRef.current * dt;

        if (danceGroup.position.y <= floorY) {
          danceGroup.position.y = floorY;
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
        danceGroup.position.y = floorY;
        velYRef.current = 0;
      }

      // Smoothly return horizontal offset, tilt, twist, and scale to resting pose
      const returnDamp = 1 - Math.exp(-10 * dt);
      danceGroup.position.x = THREE.MathUtils.lerp(danceGroup.position.x, 0, returnDamp);
      danceGroup.position.z = THREE.MathUtils.lerp(danceGroup.position.z, 0, returnDamp);
      danceGroup.rotation.x = THREE.MathUtils.lerp(danceGroup.rotation.x, 0, returnDamp);
      danceGroup.rotation.z = THREE.MathUtils.lerp(danceGroup.rotation.z, 0, returnDamp);
      danceGroup.scale.x = THREE.MathUtils.lerp(danceGroup.scale.x, 1, returnDamp);
      danceGroup.scale.y = THREE.MathUtils.lerp(danceGroup.scale.y, 1, returnDamp);
      danceGroup.scale.z = THREE.MathUtils.lerp(danceGroup.scale.z, 1, returnDamp);
      twistRef.current = THREE.MathUtils.lerp(twistRef.current, 0, returnDamp);

      if (Math.abs(danceGroup.position.x) < 0.0005) danceGroup.position.x = 0;
      if (Math.abs(danceGroup.position.z) < 0.0005) danceGroup.position.z = 0;
      if (Math.abs(danceGroup.rotation.x) < 0.0005) danceGroup.rotation.x = 0;
      if (Math.abs(danceGroup.rotation.z) < 0.0005) danceGroup.rotation.z = 0;
      if (Math.abs(danceGroup.scale.x - 1) < 0.0005) danceGroup.scale.x = 1;
      if (Math.abs(danceGroup.scale.y - 1) < 0.0005) danceGroup.scale.y = 1;
      if (Math.abs(danceGroup.scale.z - 1) < 0.0005) danceGroup.scale.z = 1;
      if (Math.abs(twistRef.current) < 0.0005) twistRef.current = 0;

      // Smoothly turn back to face forward (rotation.y = 0) along shortest path
      spinAngleRef.current = THREE.MathUtils.lerp(
        spinAngleRef.current,
        0,
        returnDamp
      );
      if (Math.abs(spinAngleRef.current) < 0.0005) spinAngleRef.current = 0;

      if (ringRef.current) {
        const s = THREE.MathUtils.lerp(ringRef.current.scale.x, 1, returnDamp);
        ringRef.current.scale.set(s, s, 1);
      }
    }

    modelGroup.rotation.y = baseRotationY + spinAngleRef.current + twistRef.current;
  });

  return (
    <group position={[x, 0, z]}>
      {/* Selection Circle - always exactly on the floor */}
      {isSelected && (
        <mesh
          ref={ringRef}
          position={[0, floorY + 0.01, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <circleGeometry args={[0.6, 64]} />
          <meshStandardMaterial
            color="white"
            emissive="white"
            emissiveIntensity={4}
            transparent
            opacity={0.8}
            toneMapped={false}
          />
        </mesh>
      )}

      <group
        ref={hoverGroupRef}
        onPointerOver={handlePointerOver}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        {/* Stationary tightly-fitted hitbox so hover matches each model's real silhouette */}
        <mesh position={hitbox.center}>
          <boxGeometry args={hitbox.size} />
          <meshBasicMaterial
            color="#000000"
            colorWrite={false}
            transparent
            opacity={0}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Dance pivot anchored on the floor so squash-and-stretch and leans pivot from the feet */}
        <group ref={danceRef} position={[0, floorY, 0]} rotation-order="ZXY">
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
