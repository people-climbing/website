"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const ANTENNA_BEAD_COUNT = 12;

function createClayBumpTexture() {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < size * size; i++) {
    const v = Math.floor(114 + rand() * 38);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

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
 * Sculpts Monomo's signature wide, chubby-cheeked, gently flat-jawed head
 * matching Mono2.png rather than a plain sphere.
 */
function createMonomoHeadGeometry() {
  const geo = new THREE.SphereGeometry(0.41, 36, 28);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ny = v.y / 0.41; // -1 (chin) .. +1 (crown)

    // Wide chubby silhouette: fuller across cheeks (ny ~ -0.15..-0.45), softly domed top
    const cheekFullness = 1 + 0.095 * Math.exp(-Math.pow((ny + 0.22) / 0.46, 2));
    const topTaper = ny > 0.25 ? 1 - (ny - 0.25) * 0.06 : 1;

    let x = v.x * 1.14 * cheekFullness * topTaper;
    let z = v.z * 1.03 * (1 + 0.045 * Math.exp(-Math.pow((ny + 0.18) / 0.5, 2)));
    let y = v.y * 0.93;

    // Softly flatten bottom jaw/chin so head sits snugly on the black t-shirt
    if (ny < -0.58) {
      const excess = (-0.58 - ny) / 0.42;
      y += excess * excess * 0.052;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted thick clay eyebrow arch matching Mono2.png's chunky curved brows.
 */
function createEyebrowGeometry(side = 1) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-side * 0.085, -0.008, 0.014),
    new THREE.Vector3(-side * 0.02, 0.018, 0.026),
    new THREE.Vector3(side * 0.055, 0.012, 0.012),
    new THREE.Vector3(side * 0.095, -0.018, -0.02),
  ]);
  const geo = new THREE.TubeGeometry(curve, 14, 0.038, 12, false);

  // Flatten slightly vertically & add rounded clay end-caps by scaling Z/Y subtly
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, pos.getY(i) * 0.88);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Oversized plush Mickey/clay-style white cartoon glove matching Mono2.png.
 */
function CartoonGlove({ side = 1, whiteMat, blackMat }) {
  return (
    <group position={[0, -0.18, 0.02]}>
      {/* Chunky white wrist cuff */}
      <mesh
        position={[0, 0.05, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={whiteMat}
        castShadow
      >
        <torusGeometry args={[0.068, 0.03, 12, 18]} />
      </mesh>

      {/* Big plump pillowy palm */}
      <mesh
        position={[0, -0.035, 0.012]}
        scale={[1.18, 1.02, 0.86]}
        material={whiteMat}
        castShadow
      >
        <sphereGeometry args={[0.104, 18, 14]} />
      </mesh>

      {/* Plump clay thumb */}
      <mesh
        position={[-side * 0.092, 0.006, 0.045]}
        rotation={[0.22, 0, side * 0.78]}
        material={whiteMat}
        castShadow
      >
        <capsuleGeometry args={[0.038, 0.044, 8, 12]} />
      </mesh>

      {/* Three chunky rounded bubble fingers */}
      <mesh
        position={[-side * 0.052, -0.122, 0.028]}
        rotation={[0.16, 0, side * 0.2]}
        material={whiteMat}
        castShadow
      >
        <capsuleGeometry args={[0.037, 0.046, 8, 12]} />
      </mesh>
      <mesh
        position={[0.004 * side, -0.136, 0.032]}
        rotation={[0.14, 0, 0]}
        material={whiteMat}
        castShadow
      >
        <capsuleGeometry args={[0.039, 0.052, 8, 12]} />
      </mesh>
      <mesh
        position={[side * 0.058, -0.118, 0.018]}
        rotation={[0.14, 0, -side * 0.22]}
        material={whiteMat}
        castShadow
      >
        <capsuleGeometry args={[0.036, 0.044, 8, 12]} />
      </mesh>

      {/* Two bold black stitched glove dashes on the outer back of the hand */}
      <mesh
        position={[side * 0.098, -0.015, -0.016]}
        rotation={[0.08, side * 1.48, 0.22]}
        material={blackMat}
      >
        <capsuleGeometry args={[0.013, 0.058, 6, 8]} />
      </mesh>
      <mesh
        position={[side * 0.098, -0.046, -0.002]}
        rotation={[0.08, side * 1.48, 0.22]}
        material={blackMat}
      >
        <capsuleGeometry args={[0.013, 0.058, 6, 8]} />
      </mesh>
    </group>
  );
}

/**
 * Big bulbous sky-blue sneaker with padded ankle collar & chunky white sole
 * matching Mono2.png's stout playful footwear.
 */
function ChunkySneaker({ blueMat, whiteMat }) {
  return (
    <group position={[0, -0.34, 0.042]}>
      {/* Padded sky-blue shoe ankle collar */}
      <mesh
        position={[0, 0.088, -0.036]}
        rotation={[Math.PI / 2, 0, 0]}
        material={blueMat}
        castShadow
      >
        <torusGeometry args={[0.072, 0.034, 12, 18]} />
      </mesh>
      <mesh position={[0, 0.068, -0.036]} material={blueMat} castShadow>
        <cylinderGeometry args={[0.084, 0.098, 0.068, 18]} />
      </mesh>

      {/* Bulbous sky-blue sneaker upper dome */}
      <mesh
        position={[0, 0.022, 0.018]}
        scale={[1.08, 0.78, 1.38]}
        material={blueMat}
        castShadow
      >
        <sphereGeometry args={[0.118, 20, 16]} />
      </mesh>

      {/* Thick flat white midsole/outsole resting cleanly at local y = -0.06 */}
      <mesh
        position={[0, -0.032, 0.018]}
        scale={[1.12, 1, 1.42]}
        material={whiteMat}
        castShadow
      >
        <cylinderGeometry args={[0.116, 0.12, 0.056, 22]} />
      </mesh>
    </group>
  );
}

/**
 * Procedural 3D model of Monomo faithfully proportioned after Mono2.png:
 * - Large, wide chubby-cheeked clay-yellow head (~40% of body height)
 * - Prominent sculpted clay eyebrows, glossy wide-set oval eyes with highlights,
 *   plump red-orange nose, lower-set C-shaped ears
 * - Tall sweeping 12-bead black antenna with spring physics & large yellow ball tip
 * - Compact black tee, chunky white shorts, huge cartoon gloves & bulbous sky-blue sneakers
 */
export default function MonomoCharacter({
  position = [0, 0, 0],
  scale = 0.74,
  motionRef,
  isNearSpot = false,
  onClick,
}) {
  const rootRef = useRef(null);
  const bodyBounceRef = useRef(null);
  const headRef = useRef(null);
  const armLRef = useRef(null);
  const armRRef = useRef(null);
  const legLRef = useRef(null);
  const legRRef = useRef(null);
  const eyeLRef = useRef(null);
  const eyeRRef = useRef(null);
  const shadowRef = useRef(null);

  const antennaBeadRefs = useRef([]);
  const antennaCollarRef = useRef(null);
  const antennaTipRef = useRef(null);

  const animRef = useRef({
    walkPhase: 0,
    yaw: 0,
    prevVx: 0,
    prevVz: 0,
    bendX: 0,
    bendZ: 0,
    velX: 0,
    velZ: 0,
    blinkTimer: 2.2,
    blinkProgress: 0,
    waveBlend: 0,
  });

  const {
    bumpTex,
    shadowTex,
    headGeo,
    browLGeo,
    browRGeo,
    yellowMat,
    earInnerMat,
    noseMat,
    shirtMat,
    antennaBlackMat,
    eyeBlackMat,
    whiteMat,
    eyeHighlightMat,
    blueMat,
  } = useMemo(() => {
    const bump = createClayBumpTexture();
    const shadow = createContactShadowTexture();

    return {
      bumpTex: bump,
      shadowTex: shadow,
      headGeo: createMonomoHeadGeometry(),
      browLGeo: createEyebrowGeometry(-1),
      browRGeo: createEyebrowGeometry(1),
      yellowMat: new THREE.MeshStandardMaterial({
        color: "#ecd632",
        roughness: 0.56,
        metalness: 0.03,
        bumpMap: bump,
        bumpScale: 0.014,
      }),
      earInnerMat: new THREE.MeshStandardMaterial({
        color: "#cdb21b",
        roughness: 0.68,
        metalness: 0.02,
      }),
      noseMat: new THREE.MeshStandardMaterial({
        color: "#de4e1e",
        roughness: 0.42,
        metalness: 0.04,
        bumpMap: bump,
        bumpScale: 0.01,
      }),
      shirtMat: new THREE.MeshStandardMaterial({
        color: "#1b1b1e",
        roughness: 0.74,
        metalness: 0.04,
        bumpMap: bump,
        bumpScale: 0.018,
      }),
      antennaBlackMat: new THREE.MeshStandardMaterial({
        color: "#1d1e22",
        roughness: 0.34,
        metalness: 0.14,
        bumpMap: bump,
        bumpScale: 0.008,
      }),
      eyeBlackMat: new THREE.MeshStandardMaterial({
        color: "#101114",
        roughness: 0.09,
        metalness: 0.16,
      }),
      whiteMat: new THREE.MeshStandardMaterial({
        color: "#f2f1ed",
        roughness: 0.58,
        metalness: 0.02,
        bumpMap: bump,
        bumpScale: 0.011,
      }),
      eyeHighlightMat: new THREE.MeshBasicMaterial({
        color: "#ffffff",
      }),
      blueMat: new THREE.MeshStandardMaterial({
        color: "#6eb3e3",
        roughness: 0.48,
        metalness: 0.04,
        bumpMap: bump,
        bumpScale: 0.012,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      bumpTex?.dispose();
      shadowTex?.dispose();
      headGeo.dispose();
      browLGeo.dispose();
      browRGeo.dispose();
      yellowMat.dispose();
      earInnerMat.dispose();
      noseMat.dispose();
      shirtMat.dispose();
      antennaBlackMat.dispose();
      eyeBlackMat.dispose();
      whiteMat.dispose();
      eyeHighlightMat.dispose();
      blueMat.dispose();
    };
  }, [
    bumpTex,
    shadowTex,
    headGeo,
    browLGeo,
    browRGeo,
    yellowMat,
    earInnerMat,
    noseMat,
    shirtMat,
    antennaBlackMat,
    eyeBlackMat,
    whiteMat,
    eyeHighlightMat,
    blueMat,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const anim = animRef.current;

    const motion = motionRef?.current || { vx: 0, vz: 0, speed: 0 };
    const speed = Math.min(1.2, Math.max(0, motion.speed || 0));
    const isMoving = speed > 0.04;

    // Smoothly turn Monomo toward walking direction (facing +Z at yaw = 0)
    if (isMoving) {
      const targetYaw = Math.atan2(motion.vx, motion.vz);
      let diff = targetYaw - anim.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      anim.yaw += diff * (1 - Math.exp(-12 * dt));
    } else if (isNearSpot) {
      // Friendly slight 3/4 turn matching Mono2.png when greeting at a spot
      let diff = 0.24 - anim.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      anim.yaw += diff * (1 - Math.exp(-3.8 * dt));
    }

    if (rootRef.current) {
      rootRef.current.rotation.y = anim.yaw;
    }

    // Walk cycle phase
    if (isMoving) {
      anim.walkPhase += dt * (7.8 + speed * 5.2);
    } else {
      anim.walkPhase = THREE.MathUtils.lerp(
        anim.walkPhase,
        Math.round(anim.walkPhase / Math.PI) * Math.PI,
        1 - Math.exp(-8 * dt)
      );
    }

    const swing = Math.sin(anim.walkPhase) * Math.min(1, speed);
    const hop = Math.abs(Math.sin(anim.walkPhase)) * Math.min(1, speed);
    const idleBreath = Math.sin(t * 2.4) * 0.016;

    if (bodyBounceRef.current) {
      bodyBounceRef.current.position.y =
        hop * 0.095 + (1 - Math.min(1, speed)) * idleBreath;
      bodyBounceRef.current.rotation.x = THREE.MathUtils.lerp(
        bodyBounceRef.current.rotation.x,
        speed * 0.12,
        1 - Math.exp(-10 * dt)
      );
      bodyBounceRef.current.rotation.z = -swing * 0.08;
    }

    if (shadowRef.current) {
      const shadowScale = 1 - hop * 0.16;
      shadowRef.current.scale.set(shadowScale, shadowScale, 1);
    }

    if (headRef.current) {
      headRef.current.rotation.z =
        swing * 0.055 +
        (isNearSpot && !isMoving ? Math.sin(t * 2.6) * 0.045 : 0);
      headRef.current.rotation.x = Math.sin(anim.walkPhase * 2) * 0.03 * speed;
    }

    // Sturdy short-leg waddle stride
    if (legLRef.current && legRRef.current) {
      legLRef.current.rotation.x = swing * 0.62;
      legRRef.current.rotation.x = -swing * 0.62;
    }

    // Iconic Mono2.png waving pose when parked at a contact spot
    const targetWave = isNearSpot && !isMoving ? 1 : 0;
    anim.waveBlend = THREE.MathUtils.lerp(
      anim.waveBlend,
      targetWave,
      1 - Math.exp(-7 * dt)
    );

    if (armLRef.current && armRRef.current) {
      const walkArmL = -swing * 0.62;
      const walkArmR = swing * 0.62;

      const waveZ = 1.95 + Math.sin(t * 7.2) * 0.22;
      const waveX = -0.32;
      armLRef.current.rotation.x = THREE.MathUtils.lerp(
        walkArmL,
        waveX,
        anim.waveBlend
      );
      armLRef.current.rotation.z = THREE.MathUtils.lerp(
        0.22 + Math.abs(swing) * 0.08,
        waveZ,
        anim.waveBlend
      );

      // Right arm rests playfully near hip when waving (just like Mono2.png)
      armRRef.current.rotation.x = THREE.MathUtils.lerp(
        walkArmR,
        0.3,
        anim.waveBlend
      );
      armRRef.current.rotation.z = THREE.MathUtils.lerp(
        -0.22 - Math.abs(swing) * 0.08,
        -0.44,
        anim.waveBlend
      );
    }

    // Cute blink
    anim.blinkTimer -= dt;
    if (anim.blinkTimer <= 0) {
      anim.blinkProgress += dt * 9.5;
      if (anim.blinkProgress >= Math.PI) {
        anim.blinkProgress = 0;
        anim.blinkTimer = 2.6 + (Math.sin(t * 13.7) * 0.5 + 0.5) * 2.4;
      }
    }
    const eyeScaleY =
      anim.blinkProgress > 0
        ? Math.max(0.12, 1 - Math.sin(anim.blinkProgress))
        : 1;
    if (eyeLRef.current && eyeRRef.current) {
      eyeLRef.current.scale.y = 0.124 * eyeScaleY;
      eyeRRef.current.scale.y = 0.124 * eyeScaleY;
    }

    // Tall sweeping spring-damped antenna physics (matching Mono2.png's long arched stalk)
    const accelWorldX = (motion.vx - anim.prevVx) / Math.max(dt, 0.016);
    const accelWorldZ = (motion.vz - anim.prevVz) / Math.max(dt, 0.016);
    anim.prevVx = motion.vx;
    anim.prevVz = motion.vz;

    const cosY = Math.cos(anim.yaw);
    const sinY = Math.sin(anim.yaw);
    const localAccelX = accelWorldX * cosY - accelWorldZ * sinY;
    const localAccelZ = accelWorldX * sinY + accelWorldZ * cosY;

    const impulseX =
      THREE.MathUtils.clamp(-localAccelX * 0.05, -1.7, 1.7) -
      swing * 0.42 +
      Math.sin(t * 2.1) * 0.05;
    const impulseZ =
      THREE.MathUtils.clamp(-localAccelZ * 0.05, -1.7, 1.7) -
      speed * 0.3 +
      Math.cos(t * 1.7) * 0.04;

    const stiffness = 32;
    const damping = 5.0;
    anim.velX +=
      ((impulseX - anim.bendX) * stiffness - anim.velX * damping) * dt;
    anim.velZ +=
      ((impulseZ - anim.bendZ) * stiffness - anim.velZ * damping) * dt;
    anim.bendX = THREE.MathUtils.clamp(anim.bendX + anim.velX * dt, -0.58, 0.58);
    anim.bendZ = THREE.MathUtils.clamp(anim.bendZ + anim.velZ * dt, -0.58, 0.58);

    const placeAntennaPoint = (u) => {
      // Sweeps gracefully upward and curves gently outward-right/back like Mono2.png
      const curve = Math.pow(u, 1.75);
      const baseHeight = 0.405 + u * 0.68;
      const restX = curve * 0.34;
      const restZ = -curve * 0.11;
      const bx = restX + anim.bendX * curve * 0.52;
      const bz = restZ + anim.bendZ * curve * 0.52;
      const droopY = -0.15 * (bx * bx + bz * bz) * u;
      return [bx, baseHeight + droopY, bz];
    };

    for (let i = 0; i < ANTENNA_BEAD_COUNT; i++) {
      const bead = antennaBeadRefs.current[i];
      if (!bead) continue;
      const u = (i + 0.8) / (ANTENNA_BEAD_COUNT + 0.35);
      const [bx, by, bz] = placeAntennaPoint(u);
      bead.position.set(bx, by, bz);
    }

    if (antennaCollarRef.current) {
      const [cx, cy, cz] = placeAntennaPoint(0.99);
      antennaCollarRef.current.position.set(cx, cy, cz);
    }
    if (antennaTipRef.current) {
      const [tx, ty, tz] = placeAntennaPoint(1.1);
      antennaTipRef.current.position.set(tx, ty, tz);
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
      {/* Grounding contact shadow disc */}
      {shadowTex && (
        <mesh
          ref={shadowRef}
          position={[0, 0.015, 0.02]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={1}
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
        <group ref={bodyBounceRef}>
          {/* === HUGE WIDE CHUBBY-CHEEKED HEAD (centered at y = 1.15) === */}
          <group ref={headRef} position={[0, 1.15, 0]}>
            {/* Custom sculpted Monomo head */}
            <mesh
              geometry={headGeo}
              material={yellowMat}
              castShadow
              receiveShadow
            />

            {/* Lower-side chunky C-shaped yellow ears */}
            {[-1, 1].map((side) => (
              <group
                key={side}
                position={[side * 0.465, -0.055, -0.01]}
                rotation={[0, side * 0.22, -side * 0.08]}
              >
                <mesh
                  scale={[0.56, 1.05, 0.84]}
                  material={yellowMat}
                  castShadow
                >
                  <sphereGeometry args={[0.128, 18, 14]} />
                </mesh>
                {/* Carved inner ear hollow */}
                <mesh
                  position={[side * 0.028, -0.005, 0.032]}
                  scale={[0.38, 0.62, 0.48]}
                  material={earInnerMat}
                >
                  <sphereGeometry args={[0.082, 14, 10]} />
                </mesh>
              </group>
            ))}

            {/* Prominent thick curved clay eyebrows */}
            <group position={[-0.17, 0.185, 0.365]} rotation={[0.08, -0.22, 0.05]}>
              <mesh geometry={browLGeo} material={yellowMat} castShadow />
              <mesh position={[0.085, -0.008, 0.014]} material={yellowMat} castShadow>
                <sphereGeometry args={[0.036, 10, 10]} />
              </mesh>
              <mesh position={[-0.095, -0.018, -0.02]} material={yellowMat} castShadow>
                <sphereGeometry args={[0.036, 10, 10]} />
              </mesh>
            </group>

            <group position={[0.17, 0.185, 0.365]} rotation={[0.08, 0.22, -0.05]}>
              <mesh geometry={browRGeo} material={yellowMat} castShadow />
              <mesh position={[-0.085, -0.008, 0.014]} material={yellowMat} castShadow>
                <sphereGeometry args={[0.036, 10, 10]} />
              </mesh>
              <mesh position={[0.095, -0.018, -0.02]} material={yellowMat} castShadow>
                <sphereGeometry args={[0.036, 10, 10]} />
              </mesh>
            </group>

            {/* Big wide-set glossy black vertical-oval eyes + crisp highlights */}
            <group position={[-0.168, 0.012, 0.382]} rotation={[0, -0.28, 0]}>
              <mesh
                ref={eyeLRef}
                scale={[0.076, 0.124, 0.048]}
                material={eyeBlackMat}
              >
                <sphereGeometry args={[1, 18, 16]} />
              </mesh>
              <mesh
                position={[0.024, 0.048, 0.04]}
                material={eyeHighlightMat}
              >
                <sphereGeometry args={[0.028, 12, 10]} />
              </mesh>
            </group>

            <group position={[0.168, 0.012, 0.382]} rotation={[0, 0.28, 0]}>
              <mesh
                ref={eyeRRef}
                scale={[0.076, 0.124, 0.048]}
                material={eyeBlackMat}
              >
                <sphereGeometry args={[1, 18, 16]} />
              </mesh>
              <mesh
                position={[0.024, 0.048, 0.04]}
                material={eyeHighlightMat}
              >
                <sphereGeometry args={[0.028, 12, 10]} />
              </mesh>
            </group>

            {/* Big plump jellybean red-orange nose */}
            <mesh
              position={[0, -0.074, 0.438]}
              scale={[1.34, 0.92, 1.04]}
              material={noseMat}
              castShadow
            >
              <sphereGeometry args={[0.1, 20, 16]} />
            </mesh>

            {/* Wide rounded yellow crown collar base for the antenna */}
            <mesh position={[0, 0.375, 0]} material={yellowMat} castShadow>
              <cylinderGeometry args={[0.088, 0.106, 0.068, 18]} />
            </mesh>
            <mesh
              position={[0, 0.405, 0]}
              scale={[1, 0.42, 1]}
              material={yellowMat}
              castShadow
            >
              <sphereGeometry args={[0.09, 16, 12]} />
            </mesh>

            {/* Tall 12-bead black curving antenna */}
            {Array.from({ length: ANTENNA_BEAD_COUNT }, (_, idx) => {
              const radius = 0.046 - idx * 0.0008;
              return (
                <mesh
                  key={idx}
                  ref={(el) => {
                    antennaBeadRefs.current[idx] = el;
                  }}
                  position={[0, 0.44 + idx * 0.056, 0]}
                  scale={[1, 0.88, 1]}
                  material={antennaBlackMat}
                  castShadow
                >
                  <sphereGeometry args={[radius, 12, 10]} />
                </mesh>
              );
            })}

            {/* Antenna tip black collar + large sunny-yellow ball */}
            <mesh
              ref={antennaCollarRef}
              position={[0.34, 1.08, -0.11]}
              material={antennaBlackMat}
              castShadow
            >
              <sphereGeometry args={[0.064, 14, 12]} />
            </mesh>
            <mesh
              ref={antennaTipRef}
              position={[0.38, 1.15, -0.12]}
              material={yellowMat}
              castShadow
            >
              <sphereGeometry args={[0.122, 20, 18]} />
            </mesh>
          </group>

          {/* === COMPACT BLACK T-SHIRT TORSO (y = 0.62 .. 0.88) === */}
          <group position={[0, 0.74, 0]}>
            <mesh
              scale={[1.08, 1, 0.92]}
              material={shirtMat}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[0.185, 0.2, 0.27, 22]} />
            </mesh>
            {/* Rounded upper chest / shoulders tucked right under the chin */}
            <mesh
              position={[0, 0.1, 0]}
              scale={[1.1, 0.56, 0.94]}
              material={shirtMat}
              castShadow
            >
              <sphereGeometry args={[0.19, 18, 14]} />
            </mesh>
            {/* Puffy short black sleeves */}
            <mesh
              position={[-0.215, 0.055, 0]}
              rotation={[0, 0, 0.68]}
              material={shirtMat}
              castShadow
            >
              <cylinderGeometry args={[0.072, 0.082, 0.12, 16]} />
            </mesh>
            <mesh
              position={[0.215, 0.055, 0]}
              rotation={[0, 0, -0.68]}
              material={shirtMat}
              castShadow
            >
              <cylinderGeometry args={[0.072, 0.082, 0.12, 16]} />
            </mesh>
          </group>

          {/* === CHUNKY WHITE SHORTS (y = 0.44 .. 0.63) === */}
          <group position={[0, 0.54, 0]}>
            <mesh
              scale={[1.06, 1, 0.92]}
              material={whiteMat}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[0.195, 0.192, 0.14, 20]} />
            </mesh>
            {/* Two plump side-by-side white shorts legs */}
            <mesh position={[-0.105, -0.078, 0]} material={whiteMat} castShadow>
              <cylinderGeometry args={[0.102, 0.108, 0.115, 16]} />
            </mesh>
            <mesh position={[0.105, -0.078, 0]} material={whiteMat} castShadow>
              <cylinderGeometry args={[0.102, 0.108, 0.115, 16]} />
            </mesh>
          </group>

          {/* === LEFT ARM (+X) + HUGE CARTOON GLOVE === */}
          <group
            ref={armLRef}
            position={[0.235, 0.78, 0.01]}
            rotation={[0, 0, 0.22]}
          >
            <mesh position={[0, -0.085, 0]} material={yellowMat} castShadow>
              <capsuleGeometry args={[0.044, 0.11, 8, 12]} />
            </mesh>
            <CartoonGlove
              side={1}
              whiteMat={whiteMat}
              blackMat={antennaBlackMat}
            />
          </group>

          {/* === RIGHT ARM (-X) + HUGE CARTOON GLOVE === */}
          <group
            ref={armRRef}
            position={[-0.235, 0.78, 0.01]}
            rotation={[0, 0, -0.22]}
          >
            <mesh position={[0, -0.085, 0]} material={yellowMat} castShadow>
              <capsuleGeometry args={[0.044, 0.11, 8, 12]} />
            </mesh>
            <CartoonGlove
              side={-1}
              whiteMat={whiteMat}
              blackMat={antennaBlackMat}
            />
          </group>

          {/* === LEFT LEG (+X) + BIG SKY-BLUE SNEAKER === */}
          <group ref={legLRef} position={[0.122, 0.4, 0]}>
            {/* Short sturdy yellow shin */}
            <mesh position={[0, -0.085, 0]} material={yellowMat} castShadow>
              <cylinderGeometry args={[0.056, 0.054, 0.15, 14]} />
            </mesh>
            {/* White sock cuff */}
            <mesh position={[0, -0.175, 0]} material={whiteMat} castShadow>
              <cylinderGeometry args={[0.068, 0.068, 0.078, 16]} />
            </mesh>
            <ChunkySneaker blueMat={blueMat} whiteMat={whiteMat} />
          </group>

          {/* === RIGHT LEG (-X) + BIG SKY-BLUE SNEAKER === */}
          <group ref={legRRef} position={[-0.122, 0.4, 0]}>
            {/* Short sturdy yellow shin */}
            <mesh position={[0, -0.085, 0]} material={yellowMat} castShadow>
              <cylinderGeometry args={[0.056, 0.054, 0.15, 14]} />
            </mesh>
            {/* White sock cuff */}
            <mesh position={[0, -0.175, 0]} material={whiteMat} castShadow>
              <cylinderGeometry args={[0.068, 0.068, 0.078, 16]} />
            </mesh>
            <ChunkySneaker blueMat={blueMat} whiteMat={whiteMat} />
          </group>
        </group>
      </group>
    </group>
  );
}
