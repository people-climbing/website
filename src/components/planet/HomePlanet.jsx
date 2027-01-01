"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  PLANET_SPOTS,
  PLANET_RADIUS,
  PLANET_SCENERY_PROPS,
  createSeededRandom,
} from "@/config/planet";
import { wrapAngle } from "@/lib/math";

const UP = new THREE.Vector3(0, 1, 0);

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

const IDENTITY_QUAT = new THREE.Quaternion();

/**
 * Hydrates shared deterministic scenery props with Three.js surface transforms
 * and groups them into InstancedMesh batches by shared geometry/material.
 */
function buildSceneryBatches() {
  const groups = {
    lollipopTree: [],
    pineTree: [],
    miniBoulder: [],
    mushroomCluster: [],
  };

  for (let i = 0; i < PLANET_SCENERY_PROPS.length; i++) {
    const prop = PLANET_SCENERY_PROPS[i];
    const bucket = groups[prop.type];
    if (!bucket) continue;
    const { position, quaternion } = getSurfaceTransform(
      prop.direction,
      -0.04,
      prop.spin
    );
    bucket.push({ ...prop, position, quaternion });
  }

  const meshes = [];
  const geometries = [];
  const materials = [];

  const parentMatrix = new THREE.Matrix4();
  const localMatrix = new THREE.Matrix4();
  const finalMatrix = new THREE.Matrix4();
  const parentScale = new THREE.Vector3();
  const localPos = new THREE.Vector3();
  const localScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  const setParentMatrix = (prop) => {
    parentScale.setScalar(prop.scale);
    parentMatrix.compose(prop.position, prop.quaternion, parentScale);
  };

  const setInstance = (mesh, index, lx, ly, lz, sx, sy, sz, colorHex) => {
    localPos.set(lx, ly, lz);
    localScale.set(sx, sy, sz);
    localMatrix.compose(localPos, IDENTITY_QUAT, localScale);
    finalMatrix.multiplyMatrices(parentMatrix, localMatrix);
    mesh.setMatrixAt(index, finalMatrix);
    if (colorHex) {
      tmpColor.set(colorHex);
      mesh.setColorAt(index, tmpColor);
    }
  };

  const finalizeMesh = (mesh, castShadow) => {
    mesh.castShadow = castShadow;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    meshes.push(mesh);
  };

  // 1. Lollipop trees: trunks + colored canopies
  const lollipops = groups.lollipopTree;
  if (lollipops.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.055, 0.085, 0.44, 8);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: "#8b5a34",
      roughness: 0.85,
    });
    const canopyGeo = new THREE.IcosahedronGeometry(0.28, 1);
    const canopyMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.62,
      flatShading: true,
    });
    geometries.push(trunkGeo, canopyGeo);
    materials.push(trunkMat, canopyMat);

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, lollipops.length);
    const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, lollipops.length);
    for (let i = 0; i < lollipops.length; i++) {
      const prop = lollipops[i];
      setParentMatrix(prop);
      setInstance(trunkMesh, i, 0, 0.22, 0, 1, 1, 1, null);
      setInstance(canopyMesh, i, 0, 0.56, 0, 1, 1, 1, prop.color);
    }
    finalizeMesh(trunkMesh, true);
    finalizeMesh(canopyMesh, true);
  }

  // 2. Pine trees: trunks + lower & upper colored cones
  const pines = groups.pineTree;
  if (pines.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.075, 0.28, 7);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: "#7d4f2c",
      roughness: 0.85,
    });
    const lowerConeGeo = new THREE.ConeGeometry(0.26, 0.44, 7);
    const upperConeGeo = new THREE.ConeGeometry(0.19, 0.36, 7);
    const coneMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.65,
      flatShading: true,
    });
    geometries.push(trunkGeo, lowerConeGeo, upperConeGeo);
    materials.push(trunkMat, coneMat);

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length);
    const lowerMesh = new THREE.InstancedMesh(lowerConeGeo, coneMat, pines.length);
    const upperMesh = new THREE.InstancedMesh(upperConeGeo, coneMat, pines.length);
    for (let i = 0; i < pines.length; i++) {
      const prop = pines[i];
      setParentMatrix(prop);
      setInstance(trunkMesh, i, 0, 0.14, 0, 1, 1, 1, null);
      setInstance(lowerMesh, i, 0, 0.42, 0, 1, 1, 1, prop.color);
      setInstance(upperMesh, i, 0, 0.68, 0, 1, 1, 1, prop.color);
    }
    finalizeMesh(trunkMesh, true);
    finalizeMesh(lowerMesh, true);
    finalizeMesh(upperMesh, true);
  }

  // 3. Mini boulders: rocks + colorful climbing holds
  const boulders = groups.miniBoulder;
  if (boulders.length > 0) {
    const rockGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: "#979ba6",
      roughness: 0.82,
      flatShading: true,
    });
    const holdGeo = new THREE.SphereGeometry(1, 8, 8);
    const holdMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.45,
    });
    geometries.push(rockGeo, holdGeo);
    materials.push(rockMat, holdMat);

    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, boulders.length);
    const holdMesh = new THREE.InstancedMesh(holdGeo, holdMat, boulders.length * 2);
    for (let i = 0; i < boulders.length; i++) {
      const prop = boulders[i];
      setParentMatrix(prop);
      setInstance(rockMesh, i, 0, 0.13, 0, 1.15, 0.82, 0.95, null);
      setInstance(holdMesh, i * 2, 0.14, 0.18, 0.12, 0.042, 0.042, 0.042, prop.accent);
      setInstance(holdMesh, i * 2 + 1, -0.12, 0.24, 0.08, 0.036, 0.036, 0.036, "#f6df59");
    }
    finalizeMesh(rockMesh, true);
    finalizeMesh(holdMesh, false);
  }

  // 4. Mushroom clusters: stems + colored caps (2 mushrooms per cluster)
  const mushrooms = groups.mushroomCluster;
  if (mushrooms.length > 0) {
    const stemGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.16, 8);
    const stemMat = new THREE.MeshStandardMaterial({
      color: "#f4efe2",
      roughness: 0.75,
    });
    const capGeo = new THREE.SphereGeometry(1, 10, 8);
    const capMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.5,
    });
    geometries.push(stemGeo, capGeo);
    materials.push(stemMat, capMat);

    const stemMesh = new THREE.InstancedMesh(stemGeo, stemMat, mushrooms.length * 2);
    const capMesh = new THREE.InstancedMesh(capGeo, capMat, mushrooms.length * 2);
    for (let i = 0; i < mushrooms.length; i++) {
      const prop = mushrooms[i];
      setParentMatrix(prop);
      setInstance(stemMesh, i * 2, 0, 0.08, 0, 1, 1, 1, null);
      setInstance(stemMesh, i * 2 + 1, 0.12, 0.05, 0.06, 0.65, 0.625, 0.65, null);
      setInstance(capMesh, i * 2, 0, 0.18, 0, 0.11, 0.11 * 0.65, 0.11, prop.accent);
      setInstance(capMesh, i * 2 + 1, 0.12, 0.11, 0.06, 0.072, 0.072 * 0.65, 0.072, "#f6df59");
    }
    finalizeMesh(stemMesh, true);
    finalizeMesh(capMesh, true);
  }

  return { meshes, geometries, materials };
}

const SceneryBatches = memo(function SceneryBatches() {
  const batches = useMemo(() => buildSceneryBatches(), []);
  const activeRef = useRef(null);

  useEffect(() => {
    activeRef.current = batches;
    return () => {
      activeRef.current = null;
      queueMicrotask(() => {
        if (activeRef.current !== batches) {
          for (let i = 0; i < batches.meshes.length; i++) {
            batches.meshes[i].dispose();
          }
          for (let i = 0; i < batches.geometries.length; i++) {
            batches.geometries[i].dispose();
          }
          for (let i = 0; i < batches.materials.length; i++) {
            batches.materials[i].dispose();
          }
        }
      });
    };
  }, [batches]);

  return (
    <group>
      {batches.meshes.map((mesh, idx) => (
        <primitive key={idx} object={mesh} dispose={null} />
      ))}
    </group>
  );
});

const LANDMARK_SCALE = 2.25;

// Shared geometries & static materials across SpotLandmark instances and repeated subparts
const SPOT_RING_GEO = new THREE.RingGeometry(0.78, 1.02, 32);
const SPOT_PAD_GEO = new THREE.CircleGeometry(0.78, 28);
const SPOT_BEACON_GEO = new THREE.OctahedronGeometry(0.2, 0);
const MAILBOX_RED_MAT = new THREE.MeshStandardMaterial({
  color: "#e35633",
  roughness: 0.45,
});
const GOLD_ACCENT_MAT = new THREE.MeshStandardMaterial({
  color: "#f6df59",
  roughness: 0.35,
});
const STORE_AWNING_XS = [-0.22, -0.11, 0, 0.11, 0.22];
const STORE_AWNING_GEO = new THREE.BoxGeometry(0.11, 0.04, 0.2);
const STORE_AWNING_BLUE_MAT = new THREE.MeshStandardMaterial({
  color: "#6eb4e2",
  roughness: 0.45,
});
const STORE_AWNING_WHITE_MAT = new THREE.MeshStandardMaterial({
  color: "#f7f5ee",
  roughness: 0.45,
});
const STORE_ROOF_BLUE_MAT = new THREE.MeshStandardMaterial({
  color: "#5aa3d6",
  roughness: 0.48,
});
const TV_KNOB_GEO = new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10);
const TV_ANTENNA_GEO = new THREE.CylinderGeometry(0.012, 0.016, 0.36, 8);
const TV_ANTENNA_MAT = new THREE.MeshStandardMaterial({
  color: "#d8dde6",
  metalness: 0.5,
  roughness: 0.3,
});
const RING_POS = [0, 0.095, 0];
const PAD_POS = [0, 0.09, 0];
const FLAT_ROT = [-Math.PI / 2, 0, 0];
const BEACON_POS = [0, 2.45, 0];

const SpotLandmark = memo(function SpotLandmark({ spot, isActive, onSpotClick }) {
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
        position={RING_POS}
        rotation={FLAT_ROT}
        geometry={SPOT_RING_GEO}
        dispose={null}
      >
        <meshBasicMaterial
          color={spot.accent}
          transparent
          opacity={isActive ? 0.92 : 0.44}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Soft inner pad */}
      <mesh
        position={PAD_POS}
        rotation={FLAT_ROT}
        geometry={SPOT_PAD_GEO}
        dispose={null}
      >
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
            <mesh
              position={[0, 0.56, 0]}
              material={MAILBOX_RED_MAT}
              castShadow
              dispose={null}
            >
              <boxGeometry args={[0.32, 0.22, 0.48]} />
            </mesh>
            <mesh
              position={[0, 0.67, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              material={MAILBOX_RED_MAT}
              castShadow
              dispose={null}
            >
              <cylinderGeometry args={[0.16, 0.16, 0.48, 16]} />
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
              <mesh
                position={[0, 0.12, 0]}
                material={GOLD_ACCENT_MAT}
                castShadow
                dispose={null}
              >
                <boxGeometry args={[0.025, 0.24, 0.035]} />
              </mesh>
              <mesh
                position={[0, 0.22, 0.055]}
                material={GOLD_ACCENT_MAT}
                castShadow
                dispose={null}
              >
                <boxGeometry args={[0.028, 0.09, 0.11]} />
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
            <mesh
              position={[0, 0.55, 0]}
              material={STORE_ROOF_BLUE_MAT}
              castShadow
              dispose={null}
            >
              <boxGeometry args={[0.68, 0.07, 0.54]} />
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
              {STORE_AWNING_XS.map((ax, idx) => (
                <mesh
                  key={ax}
                  position={[ax, 0, 0]}
                  geometry={STORE_AWNING_GEO}
                  material={
                    idx % 2 === 0
                      ? STORE_AWNING_BLUE_MAT
                      : STORE_AWNING_WHITE_MAT
                  }
                  castShadow
                  dispose={null}
                />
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
            <mesh
              position={[-0.13, 0.135, 0.258]}
              material={STORE_ROOF_BLUE_MAT}
              castShadow
              dispose={null}
            >
              <boxGeometry args={[0.27, 0.028, 0.04]} />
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
            <mesh
              position={[0.205, 0.19, 0.265]}
              material={GOLD_ACCENT_MAT}
              dispose={null}
            >
              <sphereGeometry args={[0.018, 8, 8]} />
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
              <meshStandardMaterial color="#7f8794" roughness={0.6} />
            </mesh>
            {/* Chunky CRT body */}
            <mesh position={[0, 0.44, 0]} castShadow>
              <boxGeometry args={[0.52, 0.42, 0.42]} />
              <meshStandardMaterial color="#a8b0bd" roughness={0.52} />
            </mesh>
            {/* Dark CRT screen bezel */}
            <mesh position={[-0.04, 0.45, 0.212]}>
              <boxGeometry args={[0.37, 0.3, 0.014]} />
              <meshStandardMaterial color="#222630" roughness={0.6} />
            </mesh>
            {/* Glowing cool-white / ice-blue CRT phosphor screen */}
            <mesh position={[-0.04, 0.45, 0.218]}>
              <boxGeometry args={[0.32, 0.25, 0.016]} />
              <meshStandardMaterial
                color="#e4f6ff"
                emissive="#9cd8ff"
                emissiveIntensity={isActive ? 1.3 : 0.65}
                roughness={0.15}
              />
            </mesh>
            {/* Channel knobs */}
            <mesh
              position={[0.19, 0.5, 0.22]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={TV_KNOB_GEO}
              dispose={null}
            >
              <meshStandardMaterial color="#f6df59" roughness={0.4} />
            </mesh>
            <mesh
              position={[0.19, 0.39, 0.22]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={TV_KNOB_GEO}
              dispose={null}
            >
              <meshStandardMaterial color="#3c414d" roughness={0.4} />
            </mesh>
            {/* Rabbit ear antennas */}
            <mesh
              position={[-0.09, 0.78, -0.02]}
              rotation={[0, 0, 0.42]}
              geometry={TV_ANTENNA_GEO}
              material={TV_ANTENNA_MAT}
              castShadow
              dispose={null}
            />
            <mesh
              position={[0.09, 0.78, -0.02]}
              rotation={[0, 0, -0.42]}
              geometry={TV_ANTENNA_GEO}
              material={TV_ANTENNA_MAT}
              castShadow
              dispose={null}
            />
          </group>
        )}
      </group>

      {/* Floating Katamari-style diamond beacon above the oversized landmark */}
      <group ref={beaconRef} position={BEACON_POS}>
        <mesh geometry={SPOT_BEACON_GEO} castShadow dispose={null}>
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
});

const CLOUD_DIRS = [
  [0.75, 0.42, 0.5],
  [-0.8, 0.35, -0.45],
  [0.15, -0.78, 0.6],
  [-0.4, -0.55, 0.72],
  [0.52, -0.42, -0.74],
];

const CLOUD_PUFFS = [
  { pos: [0, 0, 0], radius: 0.24 },
  { pos: [0.2, -0.04, 0.02], radius: 0.17 },
  { pos: [-0.2, -0.05, -0.02], radius: 0.16 },
];

/**
 * Orbiting puffy Katamari mini-clouds drifting gently above the planet,
 * batched into a single InstancedMesh (5 clouds × 3 puffs = 15 instances).
 */
const OrbitingClouds = memo(function OrbitingClouds() {
  const cloudsRef = useRef(null);
  const activeRef = useRef(null);

  const cloudBatch = useMemo(() => {
    const geometry = new THREE.SphereGeometry(1, 12, 10);
    const material = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.85,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(
      geometry,
      material,
      CLOUD_DIRS.length * CLOUD_PUFFS.length
    );

    const parentMatrix = new THREE.Matrix4();
    const localMatrix = new THREE.Matrix4();
    const finalMatrix = new THREE.Matrix4();
    const parentScale = new THREE.Vector3();
    const localPos = new THREE.Vector3();
    const localScale = new THREE.Vector3();

    let instanceIdx = 0;
    for (let i = 0; i < CLOUD_DIRS.length; i++) {
      const { position, quaternion } = getSurfaceTransform(
        CLOUD_DIRS[i],
        1.45 + (i % 2) * 0.22,
        i * 1.1
      );
      parentScale.setScalar(0.75 + (i % 3) * 0.14);
      parentMatrix.compose(position, quaternion, parentScale);

      for (let p = 0; p < CLOUD_PUFFS.length; p++) {
        const puff = CLOUD_PUFFS[p];
        localPos.set(puff.pos[0], puff.pos[1], puff.pos[2]);
        localScale.setScalar(puff.radius);
        localMatrix.compose(localPos, IDENTITY_QUAT, localScale);
        finalMatrix.multiplyMatrices(parentMatrix, localMatrix);
        mesh.setMatrixAt(instanceIdx++, finalMatrix);
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();

    return { mesh, geometry, material };
  }, []);

  useEffect(() => {
    activeRef.current = cloudBatch;
    return () => {
      activeRef.current = null;
      queueMicrotask(() => {
        if (activeRef.current !== cloudBatch) {
          cloudBatch.mesh.dispose();
          cloudBatch.geometry.dispose();
          cloudBatch.material.dispose();
        }
      });
    };
  }, [cloudBatch]);

  useFrame((_, delta) => {
    if (!cloudsRef.current) return;
    const dt = Math.min(delta, 0.05);
    cloudsRef.current.rotation.y += dt * 0.075;
    cloudsRef.current.rotation.x += dt * 0.025;
  });

  return <primitive ref={cloudsRef} object={cloudBatch.mesh} dispose={null} />;
});

const HALO_SPHERE_ARGS = [PLANET_RADIUS * 1.075, 32, 24];
const PLANET_SPHERE_ARGS = [PLANET_RADIUS, 56, 40];

/**
 * The rotating Katamari Damacy Home Planet sphere + scenery + 3 contact spots.
 */
function HomePlanet({ globeRef, activeSpotId, onSpotClick }) {
  const planetTex = useMemo(() => createPlanetTexture(), []);
  const activeTexRef = useRef(null);

  useEffect(() => {
    activeTexRef.current = planetTex;
    return () => {
      activeTexRef.current = null;
      queueMicrotask(() => {
        if (activeTexRef.current !== planetTex) {
          planetTex?.dispose();
        }
      });
    };
  }, [planetTex]);

  return (
    <group>
      {/* Subtle atmospheric halo around the mini-planet */}
      <mesh>
        <sphereGeometry args={HALO_SPHERE_ARGS} />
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
          <sphereGeometry args={PLANET_SPHERE_ARGS} />
          <meshStandardMaterial
            map={planetTex}
            roughness={0.82}
            metalness={0.02}
          />
        </mesh>

        {/* Batched Katamari scenery props */}
        <SceneryBatches />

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

export default memo(HomePlanet);
