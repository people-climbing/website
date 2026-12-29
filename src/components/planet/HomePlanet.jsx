"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PLANET_SPOTS, PLANET_RADIUS } from "@/config/planet";

const UP = new THREE.Vector3(0, 1, 0);

function createSeededRandom(seedInit = 42069) {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Equirectangular UV projection matching Three.js SphereGeometry:
 * Given unit normal (x, y, z) on the sphere, compute canvas pixel (px, py).
 */
function dirToEquirectUV([x, y, z]) {
  const phi = Math.acos(THREE.MathUtils.clamp(y, -1, 1)); // 0 at north pole, PI at south
  let theta = Math.atan2(z, -x); // matches Three.js SphereGeometry UV mapping
  if (theta < 0) theta += Math.PI * 2;
  const u = theta / (Math.PI * 2);
  const v = phi / Math.PI;
  return [u, v];
}

/**
 * Generates a vibrant, handcrafted Katamari Damacy Home Planet grass texture
 * with patchwork meadow tones, sunny clearings at each contact spot, soft
 * footpaths, and tiny wildflowers so ground rotation reads effortlessly.
 */
function createPlanetTexture() {
  if (typeof document === "undefined") return null;
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const rand = createSeededRandom(9001);

  // Base meadow green gradient (slightly brighter toward poles, lush green overall)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#79d860");
  bg.addColorStop(0.25, "#67c952");
  bg.addColorStop(0.5, "#59bd48");
  bg.addColorStop(0.75, "#63c44f");
  bg.addColorStop(1, "#72d15b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Helper to paint wrapped ellipses cleanly across the equirectangular seam
  const drawWrappedCircle = (u, v, radiusPx, fillStyle, alpha = 1) => {
    const cx = u * w;
    const cy = v * h;
    // Compensate horizontal stretch near poles
    const lat = (v - 0.5) * Math.PI;
    const stretchX = 1 / Math.max(0.22, Math.cos(lat));
    const rx = radiusPx * stretchX;
    const ry = radiusPx;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fillStyle;
    for (const offset of [-w, 0, w]) {
      ctx.beginPath();
      ctx.ellipse(cx + offset, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Katamari-style organic patchwork grass islands
  const grassPalette = [
    "#85e066",
    "#4fb040",
    "#73d459",
    "#92e66b",
    "#46a33a",
    "#64c44f",
  ];
  for (let i = 0; i < 85; i++) {
    const u = rand();
    const v = 0.08 + rand() * 0.84;
    const r = 16 + rand() * 44;
    const col = grassPalette[Math.floor(rand() * grassPalette.length)];
    drawWrappedCircle(u, v, r, col, 0.45);
  }

  // Paint soft stepping-stone paths from the north-pole clearing toward each spot
  const spawnDir = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  for (const spot of PLANET_SPOTS) {
    const targetDir = new THREE.Vector3(...spot.direction).normalize();
    const steps = 16;
    for (let s = 2; s < steps - 1; s++) {
      const t = s / steps;
      tmp.copy(spawnDir).lerp(targetDir, t).normalize();
      const [u, v] = dirToEquirectUV([tmp.x, tmp.y, tmp.z]);
      drawWrappedCircle(u, v, 8.5, "#e7dca8", 0.52);
      drawWrappedCircle(u, v, 5.2, "#f3ebd0", 0.45);
    }
  }

  // Sunny warm clearing at spawn (north pole)
  drawWrappedCircle(0.5, 0.01, 24, "#9ae973", 0.55);

  // Warm sand/cream circular plaza underneath each spot
  for (const spot of PLANET_SPOTS) {
    const [u, v] = dirToEquirectUV(spot.direction);
    drawWrappedCircle(u, v, 42, "#d9cc93", 0.72);
    drawWrappedCircle(u, v, 32, "#efe5bc", 0.78);
  }

  // Tiny scattered meadow daisies / grass tufts for lively motion feel
  const dotColors = ["#fff9c4", "#ffffff", "#ffe082", "#b9f6ca", "#ffab91"];
  for (let i = 0; i < 240; i++) {
    const u = rand();
    const v = 0.05 + rand() * 0.9;
    const r = 1.6 + rand() * 2.2;
    const col = dotColors[Math.floor(rand() * dotColors.length)];
    drawWrappedCircle(u, v, r, col, 0.75);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getSurfaceTransform(direction, heightOffset = 0, spin = 0) {
  const dir = new THREE.Vector3(...direction).normalize();
  const position = dir.clone().multiplyScalar(PLANET_RADIUS + heightOffset);
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  if (spin !== 0) {
    const spinQ = new THREE.Quaternion().setFromAxisAngle(UP, spin);
    quat.multiply(spinQ);
  }
  return { position, quaternion: quat };
}

/**
 * Generates decorative Katamari trees, boulders, mushrooms & flowers across the globe
 * while keeping clearings around the 4 contact spots and north pole unobstructed.
 */
function buildSceneryProps() {
  const rand = createSeededRandom(2026);
  const spotDirs = PLANET_SPOTS.map((s) =>
    new THREE.Vector3(...s.direction).normalize()
  );
  const spawnDir = new THREE.Vector3(0, 1, 0);

  const props = [];
  const chosenDirs = [];

  for (let attempt = 0; attempt < 260 && props.length < 44; attempt++) {
    // Uniform distribution on sphere
    const z = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const dir = new THREE.Vector3(r * Math.cos(theta), z, r * Math.sin(theta));

    // Keep north-pole spawn clearing clean
    if (dir.angleTo(spawnDir) < 0.34) continue;
    // Keep contact spot clearings open for the oversized landmarks
    if (spotDirs.some((sd) => dir.angleTo(sd) < 0.54)) continue;
    // Keep props well-spaced from one another
    if (chosenDirs.some((cd) => dir.angleTo(cd) < 0.28)) continue;

    chosenDirs.push(dir);
    const roll = rand();
    let type = "lollipopTree";
    if (roll < 0.32) type = "lollipopTree";
    else if (roll < 0.58) type = "pineTree";
    else if (roll < 0.78) type = "miniBoulder";
    else type = "mushroomCluster";

    const scale = 0.78 + rand() * 0.46;
    const spin = rand() * Math.PI * 2;
    const { position, quaternion } = getSurfaceTransform(
      [dir.x, dir.y, dir.z],
      -0.04,
      spin
    );

    const canopyPalette = [
      "#3bb54a",
      "#55d15c",
      "#2e9e44",
      "#7be05c",
      "#47c276",
    ];
    const accentPalette = ["#ff6f59", "#f6df59", "#6eb4e2", "#f08cd1"];

    props.push({
      id: `prop-${props.length}`,
      type,
      position,
      quaternion,
      scale,
      color: canopyPalette[Math.floor(rand() * canopyPalette.length)],
      accent: accentPalette[Math.floor(rand() * accentPalette.length)],
    });
  }

  return props;
}

function SceneryProp({ prop }) {
  const { type, position, quaternion, scale, color, accent } = prop;

  return (
    <group position={position} quaternion={quaternion} scale={scale}>
      {type === "lollipopTree" && (
        <>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.085, 0.44, 8]} />
            <meshStandardMaterial color="#8b5a34" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.56, 0]} castShadow>
            <icosahedronGeometry args={[0.28, 1]} />
            <meshStandardMaterial color={color} roughness={0.62} flatShading />
          </mesh>
        </>
      )}

      {type === "pineTree" && (
        <>
          <mesh position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.075, 0.28, 7]} />
            <meshStandardMaterial color="#7d4f2c" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.42, 0]} castShadow>
            <coneGeometry args={[0.26, 0.44, 7]} />
            <meshStandardMaterial color={color} roughness={0.65} flatShading />
          </mesh>
          <mesh position={[0, 0.68, 0]} castShadow>
            <coneGeometry args={[0.19, 0.36, 7]} />
            <meshStandardMaterial color={color} roughness={0.65} flatShading />
          </mesh>
        </>
      )}

      {type === "miniBoulder" && (
        <group>
          <mesh position={[0, 0.13, 0]} scale={[1.15, 0.82, 0.95]} castShadow>
            <dodecahedronGeometry args={[0.22, 0]} />
            <meshStandardMaterial color="#979ba6" roughness={0.82} flatShading />
          </mesh>
          {/* Tiny colorful climbing holds! */}
          <mesh position={[0.14, 0.18, 0.12]}>
            <sphereGeometry args={[0.042, 8, 8]} />
            <meshStandardMaterial color={accent} roughness={0.45} />
          </mesh>
          <mesh position={[-0.12, 0.24, 0.08]}>
            <sphereGeometry args={[0.036, 8, 8]} />
            <meshStandardMaterial color="#f6df59" roughness={0.45} />
          </mesh>
        </group>
      )}

      {type === "mushroomCluster" && (
        <group>
          <mesh position={[0, 0.08, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.045, 0.16, 8]} />
            <meshStandardMaterial color="#f4efe2" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.18, 0]} scale={[1, 0.65, 1]} castShadow>
            <sphereGeometry args={[0.11, 10, 8]} />
            <meshStandardMaterial color={accent} roughness={0.5} />
          </mesh>
          <mesh position={[0.12, 0.05, 0.06]} castShadow>
            <cylinderGeometry args={[0.022, 0.03, 0.1, 8]} />
            <meshStandardMaterial color="#f4efe2" roughness={0.75} />
          </mesh>
          <mesh position={[0.12, 0.11, 0.06]} scale={[1, 0.65, 1]} castShadow>
            <sphereGeometry args={[0.072, 10, 8]} />
            <meshStandardMaterial color="#f6df59" roughness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );
}

const LANDMARK_SCALE = 2.25;

function wrapAngle(angle) {
  const twoPi = Math.PI * 2;
  return ((((angle + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

function SpotLandmark({ spot, isActive, onSpotClick }) {
  const spotGroupRef = useRef(null);
  const landmarkRef = useRef(null);
  const ringRef = useRef(null);
  const beaconRef = useRef(null);
  const facingYawRef = useRef(0);

  const { position, quaternion } = useMemo(
    () => getSurfaceTransform(spot.direction, -0.08, 0),
    [spot.direction]
  );

  // Reusable scratch objects for zero-GC camera-facing calculation
  const scratch = useMemo(
    () => ({
      worldPos: new THREE.Vector3(),
      worldQuat: new THREE.Quaternion(),
      invWorldQuat: new THREE.Quaternion(),
      worldNormal: new THREE.Vector3(),
      toCamWorld: new THREE.Vector3(),
      toCamLocal: new THREE.Vector3(),
    }),
    []
  );

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);

    if (ringRef.current) {
      ringRef.current.rotation.z += dt * (isActive ? 1.8 : 0.45);
      const targetScale = isActive
        ? 1.14 + Math.sin(t * 5.2) * 0.08
        : 0.94 + Math.sin(t * 2.2) * 0.04;
      const s = THREE.MathUtils.lerp(
        ringRef.current.scale.x,
        targetScale,
        1 - Math.exp(-8 * dt)
      );
      ringRef.current.scale.set(s, s, 1);
    }

    if (landmarkRef.current && spotGroupRef.current) {
      const targetBounce = isActive ? Math.abs(Math.sin(t * 5.5)) * 0.16 : 0;
      landmarkRef.current.position.y = THREE.MathUtils.lerp(
        landmarkRef.current.position.y,
        targetBounce,
        1 - Math.exp(-10 * dt)
      );

      // Smoothly turn the landmark around its local surface normal to face the screen as you approach it
      spotGroupRef.current.getWorldPosition(scratch.worldPos);
      spotGroupRef.current.getWorldQuaternion(scratch.worldQuat);
      scratch.worldNormal.copy(UP).applyQuaternion(scratch.worldQuat);

      scratch.toCamWorld.copy(state.camera.position).sub(scratch.worldPos);
      const camDist = scratch.toCamWorld.length();
      const facingDot =
        camDist > 0.001
          ? scratch.worldNormal.dot(scratch.toCamWorld) / camDist
          : 0;

      // Turn progressively faster as the landmark rises into view & Monomo approaches
      if (facingDot > -0.2) {
        scratch.invWorldQuat.copy(scratch.worldQuat).invert();
        scratch.toCamLocal
          .copy(scratch.toCamWorld)
          .applyQuaternion(scratch.invWorldQuat);

        if (Math.hypot(scratch.toCamLocal.x, scratch.toCamLocal.z) > 0.05) {
          const desiredYaw = Math.atan2(
            scratch.toCamLocal.x,
            scratch.toCamLocal.z
          );
          const approachWeight = THREE.MathUtils.clamp(
            (facingDot + 0.2) / 0.9,
            0.15,
            1
          );
          const turnSpeed = isActive ? 10 : 2.5 + approachWeight * 5.5;
          const diff = wrapAngle(desiredYaw - facingYawRef.current);
          facingYawRef.current = wrapAngle(
            facingYawRef.current + diff * (1 - Math.exp(-turnSpeed * dt))
          );
        }
      }

      const activeWiggle = isActive ? Math.sin(t * 3.8) * 0.1 : 0;
      landmarkRef.current.rotation.y = facingYawRef.current + activeWiggle;
    }

    if (beaconRef.current) {
      beaconRef.current.position.y =
        2.45 + Math.sin(t * (isActive ? 5.2 : 2.6)) * 0.14;
      beaconRef.current.rotation.y += dt * (isActive ? 2.4 : 0.9);
      const bScale = isActive ? 1.25 : 0.94;
      const cur = THREE.MathUtils.lerp(
        beaconRef.current.scale.x,
        bScale,
        1 - Math.exp(-8 * dt)
      );
      beaconRef.current.scale.setScalar(cur);
    }
  });

  return (
    <group
      ref={spotGroupRef}
      position={position}
      quaternion={quaternion}
      onClick={(e) => {
        if (!onSpotClick) return;
        e.stopPropagation();
        onSpotClick(spot);
      }}
    >
      {/* Glowing Katamari ground ring */}
      <mesh
        ref={ringRef}
        position={[0, 0.095, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.78, 1.02, 32]} />
        <meshBasicMaterial
          color={spot.accent}
          transparent
          opacity={isActive ? 0.92 : 0.44}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Soft inner pad */}
      <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.78, 28]} />
        <meshBasicMaterial
          color={spot.accent}
          transparent
          opacity={isActive ? 0.24 : 0.08}
          depthWrite={false}
        />
      </mesh>

      {/* Oversized Katamari-ratio 3D landmark */}
      <group ref={landmarkRef} scale={LANDMARK_SCALE}>
        {spot.kind === "mailbox" && (
          <group>
            {/* Wooden post */}
            <mesh position={[0, 0.24, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.075, 0.48, 10]} />
              <meshStandardMaterial color="#8f5d38" roughness={0.8} />
            </mesh>
            {/* Rounded retro red-orange mailbox body */}
            <mesh position={[0, 0.56, 0]} castShadow>
              <boxGeometry args={[0.32, 0.22, 0.48]} />
              <meshStandardMaterial color="#e35633" roughness={0.45} />
            </mesh>
            <mesh
              position={[0, 0.67, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              castShadow
            >
              <cylinderGeometry args={[0.16, 0.16, 0.48, 16]} />
              <meshStandardMaterial color="#e35633" roughness={0.45} />
            </mesh>
            {/* White mail slot front door */}
            <mesh position={[0, 0.6, 0.245]}>
              <boxGeometry args={[0.24, 0.2, 0.025]} />
              <meshStandardMaterial color="#f5f3eb" roughness={0.5} />
            </mesh>
            {/* Golden mailbox flag */}
            <group
              position={[0.18, 0.62, 0.02]}
              rotation={[isActive ? -0.15 : 1.25, 0, 0]}
            >
              <mesh position={[0, 0.12, 0]} castShadow>
                <boxGeometry args={[0.025, 0.24, 0.035]} />
                <meshStandardMaterial color="#f6df59" roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.22, 0.055]} castShadow>
                <boxGeometry args={[0.028, 0.09, 0.11]} />
                <meshStandardMaterial color="#f6df59" roughness={0.35} />
              </mesh>
            </group>
          </group>
        )}

        {spot.kind === "store" && (
          <group>
            {/* Foundation plinth */}
            <mesh position={[0, 0.04, 0]} castShadow>
              <boxGeometry args={[0.68, 0.08, 0.54]} />
              <meshStandardMaterial color="#8f95a3" roughness={0.85} />
            </mesh>
            {/* Main cream storefront building */}
            <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.62, 0.46, 0.48]} />
              <meshStandardMaterial color="#f2efe4" roughness={0.62} />
            </mesh>
            {/* Sky-blue roof slab + decorative parapet fascia */}
            <mesh position={[0, 0.55, 0]} castShadow>
              <boxGeometry args={[0.68, 0.07, 0.54]} />
              <meshStandardMaterial color="#5aa3d6" roughness={0.48} />
            </mesh>
            <mesh position={[0, 0.65, 0.21]} castShadow>
              <boxGeometry args={[0.56, 0.14, 0.06]} />
              <meshStandardMaterial color="#6eb4e2" roughness={0.42} />
            </mesh>
            {/* Glowing storefront rooftop sign strip */}
            <mesh position={[0, 0.65, 0.246]}>
              <boxGeometry args={[0.42, 0.075, 0.016]} />
              <meshStandardMaterial
                color="#fff6c4"
                emissive="#f6df59"
                emissiveIntensity={isActive ? 1.15 : 0.48}
                roughness={0.25}
              />
            </mesh>
            {/* Cute striped storefront awning over front facade */}
            <group position={[0, 0.43, 0.31]} rotation={[0.36, 0, 0]}>
              {[-0.22, -0.11, 0, 0.11, 0.22].map((ax, idx) => (
                <mesh key={ax} position={[ax, 0, 0]} castShadow>
                  <boxGeometry args={[0.11, 0.04, 0.2]} />
                  <meshStandardMaterial
                    color={idx % 2 === 0 ? "#6eb4e2" : "#f7f5ee"}
                    roughness={0.45}
                  />
                </mesh>
              ))}
            </group>
            {/* Warm glowing shop display window (left side of front) */}
            <mesh position={[-0.13, 0.24, 0.246]}>
              <boxGeometry args={[0.24, 0.2, 0.02]} />
              <meshStandardMaterial
                color="#ffe9a6"
                emissive="#ffd26a"
                emissiveIntensity={isActive ? 1.15 : 0.55}
                roughness={0.22}
              />
            </mesh>
            {/* Window frame sill */}
            <mesh position={[-0.13, 0.135, 0.258]} castShadow>
              <boxGeometry args={[0.27, 0.028, 0.04]} />
              <meshStandardMaterial color="#5aa3d6" roughness={0.5} />
            </mesh>
            {/* Shop front door (right side of front) */}
            <mesh position={[0.15, 0.22, 0.244]} castShadow>
              <boxGeometry args={[0.16, 0.29, 0.022]} />
              <meshStandardMaterial color="#4a8ec2" roughness={0.52} />
            </mesh>
            {/* Door glass pane + golden doorknob */}
            <mesh position={[0.15, 0.27, 0.258]}>
              <boxGeometry args={[0.1, 0.11, 0.01]} />
              <meshStandardMaterial
                color="#d8f1ff"
                emissive="#9bd4ff"
                emissiveIntensity={isActive ? 0.9 : 0.4}
                roughness={0.2}
              />
            </mesh>
            <mesh position={[0.205, 0.19, 0.265]}>
              <sphereGeometry args={[0.018, 8, 8]} />
              <meshStandardMaterial color="#f6df59" roughness={0.35} />
            </mesh>
            {/* Little rooftop chimney/AC block for charming 3D silhouette */}
            <mesh position={[-0.18, 0.64, -0.1]} castShadow>
              <boxGeometry args={[0.14, 0.12, 0.14]} />
              <meshStandardMaterial color="#d8d6ce" roughness={0.7} />
            </mesh>
          </group>
        )}

        {spot.kind === "tv" && (
          <group>
            {/* Retro pedestal */}
            <mesh position={[0, 0.12, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.22, 0.24, 12]} />
              <meshStandardMaterial color="#2c2e38" roughness={0.6} />
            </mesh>
            {/* Chunky CRT body */}
            <mesh position={[0, 0.44, 0]} castShadow>
              <boxGeometry args={[0.52, 0.42, 0.42]} />
              <meshStandardMaterial color="#353844" roughness={0.55} />
            </mesh>
            {/* Glowing screen */}
            <mesh position={[-0.04, 0.45, 0.215]}>
              <boxGeometry args={[0.34, 0.27, 0.02]} />
              <meshStandardMaterial
                color="#ff9b7d"
                emissive="#ff7a59"
                emissiveIntensity={isActive ? 1.15 : 0.45}
                roughness={0.2}
              />
            </mesh>
            {/* Channel knobs */}
            <mesh position={[0.19, 0.5, 0.22]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.032, 0.032, 0.03, 10]} />
              <meshStandardMaterial color="#f6df59" roughness={0.4} />
            </mesh>
            <mesh position={[0.19, 0.39, 0.22]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.032, 0.032, 0.03, 10]} />
              <meshStandardMaterial color="#e6e6e6" roughness={0.4} />
            </mesh>
            {/* Rabbit ear antennas */}
            <mesh position={[-0.09, 0.78, -0.02]} rotation={[0, 0, 0.42]} castShadow>
              <cylinderGeometry args={[0.012, 0.016, 0.36, 8]} />
              <meshStandardMaterial color="#d8dde6" metalness={0.5} roughness={0.3} />
            </mesh>
            <mesh position={[0.09, 0.78, -0.02]} rotation={[0, 0, -0.42]} castShadow>
              <cylinderGeometry args={[0.012, 0.016, 0.36, 8]} />
              <meshStandardMaterial color="#d8dde6" metalness={0.5} roughness={0.3} />
            </mesh>
          </group>
        )}

        {spot.kind === "boulder" && (
          <group>
            {/* Chunky sculpted climbing boulder */}
            <mesh position={[0, 0.26, 0]} scale={[1.15, 0.98, 1.0]} castShadow>
              <dodecahedronGeometry args={[0.36, 0]} />
              <meshStandardMaterial color="#8d93a1" roughness={0.82} flatShading />
            </mesh>
            {/* Colorful climbing holds */}
            <mesh position={[0.24, 0.24, 0.22]} castShadow>
              <sphereGeometry args={[0.062, 10, 8]} />
              <meshStandardMaterial color="#f6df59" roughness={0.42} />
            </mesh>
            <mesh position={[-0.22, 0.36, 0.18]} castShadow>
              <sphereGeometry args={[0.058, 10, 8]} />
              <meshStandardMaterial color="#ff6b57" roughness={0.42} />
            </mesh>
            <mesh position={[0.04, 0.46, 0.24]} castShadow>
              <sphereGeometry args={[0.055, 10, 8]} />
              <meshStandardMaterial color="#6eb4e2" roughness={0.42} />
            </mesh>
            <mesh position={[0.26, 0.42, -0.1]} castShadow>
              <sphereGeometry args={[0.054, 10, 8]} />
              <meshStandardMaterial color="#7de395" roughness={0.42} />
            </mesh>
            {/* Summit pennant flag */}
            <mesh position={[0, 0.72, 0]} castShadow>
              <cylinderGeometry args={[0.018, 0.02, 0.46, 8]} />
              <meshStandardMaterial color="#f3f2ee" roughness={0.5} />
            </mesh>
            <mesh position={[0.13, 0.85, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
              <coneGeometry args={[0.095, 0.25, 4]} />
              <meshStandardMaterial color="#7de395" roughness={0.4} />
            </mesh>
          </group>
        )}
      </group>

      {/* Floating Katamari-style diamond beacon above the oversized landmark */}
      <group ref={beaconRef} position={[0, 2.45, 0]}>
        <mesh castShadow>
          <octahedronGeometry args={[0.2, 0]} />
          <meshStandardMaterial
            color={spot.accent}
            emissive={spot.accent}
            emissiveIntensity={isActive ? 1.15 : 0.45}
            roughness={0.25}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Orbiting puffy Katamari mini-clouds drifting gently above the planet.
 */
function OrbitingClouds() {
  const cloudsRef = useRef(null);

  const clouds = useMemo(() => {
    const dirs = [
      [0.75, 0.42, 0.5],
      [-0.8, 0.35, -0.45],
      [0.15, -0.78, 0.6],
      [-0.4, -0.55, 0.72],
      [0.52, -0.42, -0.74],
    ];
    return dirs.map((d, i) => {
      const { position, quaternion } = getSurfaceTransform(d, 1.45 + (i % 2) * 0.22, i * 1.1);
      return { id: i, position, quaternion, scale: 0.75 + (i % 3) * 0.14 };
    });
  }, []);

  useFrame((_, delta) => {
    if (!cloudsRef.current) return;
    const dt = Math.min(delta, 0.05);
    cloudsRef.current.rotation.y += dt * 0.075;
    cloudsRef.current.rotation.x += dt * 0.025;
  });

  return (
    <group ref={cloudsRef}>
      {clouds.map((c) => (
        <group
          key={c.id}
          position={c.position}
          quaternion={c.quaternion}
          scale={c.scale}
        >
          <mesh position={[0, 0, 0]}>
            <sphereGeometry args={[0.24, 12, 10]} />
            <meshStandardMaterial
              color="#ffffff"
              roughness={0.85}
              transparent
              opacity={0.86}
            />
          </mesh>
          <mesh position={[0.2, -0.04, 0.02]}>
            <sphereGeometry args={[0.17, 10, 8]} />
            <meshStandardMaterial
              color="#ffffff"
              roughness={0.85}
              transparent
              opacity={0.86}
            />
          </mesh>
          <mesh position={[-0.2, -0.05, -0.02]}>
            <sphereGeometry args={[0.16, 10, 8]} />
            <meshStandardMaterial
              color="#ffffff"
              roughness={0.85}
              transparent
              opacity={0.86}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * The rotating Katamari Damacy Home Planet sphere + scenery + 4 contact spots.
 */
export default function HomePlanet({
  globeRef,
  activeSpotId,
  onSpotClick,
}) {
  const planetTex = useMemo(() => createPlanetTexture(), []);
  const sceneryProps = useMemo(() => buildSceneryProps(), []);

  useEffect(() => {
    return () => {
      planetTex?.dispose();
    };
  }, [planetTex]);

  return (
    <group>
      {/* Subtle atmospheric halo around the mini-planet */}
      <mesh>
        <sphereGeometry args={[PLANET_RADIUS * 1.075, 32, 24]} />
        <meshBasicMaterial
          color="#7be895"
          transparent
          opacity={0.09}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Main rotating globe group driven by world-space quaternions */}
      <group ref={globeRef}>
        <mesh receiveShadow>
          <sphereGeometry args={[PLANET_RADIUS, 56, 40]} />
          <meshStandardMaterial
            map={planetTex}
            roughness={0.82}
            metalness={0.02}
          />
        </mesh>

        {/* Katamari scenery props */}
        {sceneryProps.map((prop) => (
          <SceneryProp key={prop.id} prop={prop} />
        ))}

        {/* Interactive planet landmarks (videos, shop, mailbox) */}
        {PLANET_SPOTS.map((spot) => (
          <SpotLandmark
            key={spot.id}
            spot={spot}
            isActive={activeSpotId === spot.id}
            onSpotClick={onSpotClick}
          />
        ))}
      </group>

      {/* Drifting fluffy clouds orbiting outside the planet */}
      <OrbitingClouds />
    </group>
  );
}
