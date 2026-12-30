"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { createSeededRandom } from "@/config/planet";

const MOONBOARD_ANGLE_RAD = (40 * Math.PI) / 180;

// Deterministic MoonBoard 2016 hold layout (11 cols A-K x 18 rows, subsetted to bold readable
// holds so the yellow/white/black 2016 triad reads cleanly through the ASCII filter).
const MOONBOARD_HOLDS = (() => {
  const rand = createSeededRandom(2016);
  const palette = ["#f7d52a", "#f5f7fa", "#1c2028"]; // Original Yellow, Set A White, Set B Black
  const holds = [];

  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 8; col++) {
      if (rand() < 0.28) continue;
      const x = -0.245 + (col / 7) * 0.49 + (rand() - 0.5) * 0.018;
      const y = 0.065 + (row / 11) * 0.68 + (rand() - 0.5) * 0.014;
      const color = palette[Math.floor(rand() * palette.length)];
      const shapeRoll = rand();
      const shape =
        shapeRoll < 0.42 ? "crimp" : shapeRoll < 0.74 ? "pinch" : "jug";
      const rotZ = (rand() - 0.5) * 1.4;
      const size = 0.85 + rand() * 0.45;
      holds.push({ id: `${row}-${col}`, x, y, color, shape, rotZ, size });
    }
  }
  return holds;
})();

// Signature MoonBoard LED problem sequence (green starts -> blue moves -> red topout finish)
const MOONBOARD_LEDS = [
  { x: -0.17, y: 0.14, color: "#2dff6e" },
  { x: 0.08, y: 0.19, color: "#2dff6e" },
  { x: -0.05, y: 0.31, color: "#38b6ff" },
  { x: 0.16, y: 0.43, color: "#38b6ff" },
  { x: -0.11, y: 0.54, color: "#38b6ff" },
  { x: 0.06, y: 0.64, color: "#38b6ff" },
  { x: -0.03, y: 0.745, color: "#ff3b6b" },
  { x: 0.18, y: 0.745, color: "#ff3b6b" },
];

const KICKER_FOOTHOLDS_X = [-0.23, -0.15, -0.07, 0.01, 0.09, 0.17, 0.24];

/**
 * Stylized 40-degree MoonBoard 2016 training wall with vertical kickboard + yellow
 * footholds, birch plywood panels, Yellow/White/Black 2016 holds, glowing LED problem
 * lights, rear timber A-frame bracing, and a folding crash pad underneath.
 */
export function MoonBoard2016Landmark({ isActive }) {
  const ledIntensity = isActive ? 1.8 : 0.95;

  return (
    <group>
      {/* Folding crash pad resting under the 40-degree overhang */}
      <group position={[0, 0.028, 0.14]}>
        <mesh position={[-0.175, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.33, 0.055, 0.42]} />
          <meshStandardMaterial color="#2a5d6e" roughness={0.78} />
        </mesh>
        <mesh position={[0.175, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.33, 0.055, 0.42]} />
          <meshStandardMaterial color="#2a5d6e" roughness={0.78} />
        </mesh>
        {/* Center hinge seam & bright coral trim stripes */}
        <mesh position={[0, 0.002, 0]}>
          <boxGeometry args={[0.022, 0.056, 0.424]} />
          <meshStandardMaterial color="#182229" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.029, 0.195]}>
          <boxGeometry args={[0.67, 0.01, 0.032]} />
          <meshStandardMaterial color="#ff6f59" roughness={0.65} />
        </mesh>
        {/* Little chalk bucket sitting on the corner of the pad */}
        <mesh position={[0.25, 0.068, 0.12]} castShadow>
          <cylinderGeometry args={[0.034, 0.042, 0.085, 10]} />
          <meshStandardMaterial color="#f6df59" roughness={0.6} />
        </mesh>
        <mesh position={[0.25, 0.112, 0.12]}>
          <cylinderGeometry args={[0.031, 0.031, 0.01, 10]} />
          <meshStandardMaterial color="#f4f6f8" roughness={0.9} />
        </mesh>
      </group>

      {/* Rear timber support posts & angled A-frame braces */}
      <group position={[0, 0, -0.22]}>
        {[-0.295, 0.295].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            {/* Ground runner beam */}
            <mesh position={[0, 0.025, 0.12]} castShadow>
              <boxGeometry args={[0.045, 0.05, 0.56]} />
              <meshStandardMaterial color="#755030" roughness={0.82} />
            </mesh>
            {/* Vertical rear support post */}
            <mesh position={[0, 0.36, -0.1]} castShadow>
              <boxGeometry args={[0.042, 0.72, 0.042]} />
              <meshStandardMaterial color="#7d5634" roughness={0.8} />
            </mesh>
            {/* Horizontal top tie beam connecting rear post to back of overhang */}
            <mesh position={[0, 0.695, 0.155]} castShadow>
              <boxGeometry args={[0.038, 0.038, 0.52]} />
              <meshStandardMaterial color="#755030" roughness={0.82} />
            </mesh>
            {/* Forward diagonal knee brace supporting the overhanging top */}
            <mesh
              position={[0, 0.52, 0.14]}
              rotation={[0.983, 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.036, 0.58, 0.036]} />
              <meshStandardMaterial color="#6e4b2d" roughness={0.82} />
            </mesh>
          </group>
        ))}
        {/* Horizontal rear crossbar */}
        <mesh position={[0, 0.42, -0.1]} castShadow>
          <boxGeometry args={[0.62, 0.04, 0.036]} />
          <meshStandardMaterial color="#7d5634" roughness={0.82} />
        </mesh>
      </group>

      {/* Vertical MoonBoard kickboard + yellow footholds */}
      <group position={[0, 0.075, -0.22]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.64, 0.15, 0.045]} />
          <meshStandardMaterial color="#b39162" roughness={0.75} />
        </mesh>
        {KICKER_FOOTHOLDS_X.map((fx, idx) => (
          <mesh
            key={idx}
            position={[fx, -0.005 + (idx % 2) * 0.02, 0.032]}
            rotation={[-0.25, 0, 0]}
            castShadow
          >
            <boxGeometry args={[0.036, 0.024, 0.026]} />
            <meshStandardMaterial color="#f7d52a" roughness={0.45} />
          </mesh>
        ))}
      </group>

      {/* 40-degree overhanging MoonBoard 2016 wall */}
      <group
        position={[0, 0.145, -0.22]}
        rotation={[MOONBOARD_ANGLE_RAD, 0, 0]}
      >
        {/* Main birch plywood climbing surface */}
        <mesh position={[0, 0.43, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.64, 0.86, 0.045]} />
          <meshStandardMaterial color="#c9a875" roughness={0.72} />
        </mesh>

        {/* Side wooden trim rails */}
        <mesh position={[-0.325, 0.43, 0.005]} castShadow>
          <boxGeometry args={[0.028, 0.88, 0.06]} />
          <meshStandardMaterial color="#6e4b2d" roughness={0.8} />
        </mesh>
        <mesh position={[0.325, 0.43, 0.005]} castShadow>
          <boxGeometry args={[0.028, 0.88, 0.06]} />
          <meshStandardMaterial color="#6e4b2d" roughness={0.8} />
        </mesh>

        {/* Subtle panel seam lines dividing the plywood sheets */}
        {[0.28, 0.56].map((sy) => (
          <mesh key={sy} position={[0, sy, 0.0235]}>
            <boxGeometry args={[0.62, 0.006, 0.003]} />
            <meshStandardMaterial color="#8c6c42" roughness={0.85} />
          </mesh>
        ))}

        {/* Signature black top header banner with yellow Moon accent strip */}
        <mesh position={[0, 0.825, 0.025]}>
          <boxGeometry args={[0.62, 0.072, 0.012]} />
          <meshStandardMaterial color="#191d24" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.825, 0.033]}>
          <boxGeometry args={[0.34, 0.024, 0.008]} />
          <meshStandardMaterial
            color="#f7d52a"
            emissive="#f6df59"
            emissiveIntensity={isActive ? 0.55 : 0.2}
            roughness={0.35}
          />
        </mesh>

        {/* 2016 hold sets: Yellow (Original), White (Set A), Black (Set B) */}
        {MOONBOARD_HOLDS.map((h) => (
          <mesh
            key={h.id}
            position={[h.x, h.y, 0.032]}
            rotation={[0, 0, h.rotZ]}
            scale={h.size}
            castShadow
          >
            {h.shape === "crimp" && <boxGeometry args={[0.038, 0.018, 0.022]} />}
            {h.shape === "pinch" && <boxGeometry args={[0.022, 0.038, 0.024]} />}
            {h.shape === "jug" && <dodecahedronGeometry args={[0.02, 0]} />}
            <meshStandardMaterial
              color={h.color}
              roughness={h.color === "#1c2028" ? 0.65 : 0.45}
            />
          </mesh>
        ))}

        {/* Glowing LED problem lights beneath start / hand / finish holds */}
        {MOONBOARD_LEDS.map((led, idx) => (
          <mesh key={idx} position={[led.x, led.y - 0.024, 0.027]}>
            <sphereGeometry args={[0.014, 8, 8]} />
            <meshStandardMaterial
              color={led.color}
              emissive={led.color}
              emissiveIntensity={ledIntensity}
              roughness={0.2}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Procedurally sculpts a faceted Shawnee sandstone block modeled after the Holy
 * Boulders' Red Sea Boulder: steep overhanging front face + sharp left arête,
 * sloping Font-style topout lip, fractured cleft/seam, warm buff sandstone with
 * rust-red iron-oxide mineral bands, and mossy green cap patches.
 */
function createRedSeaBoulderGeometry() {
  const geom = new THREE.IcosahedronGeometry(0.46, 3);
  const nonIndexed = geom.index ? geom.toNonIndexed() : geom;
  if (nonIndexed !== geom) {
    geom.dispose();
  }

  const pos = nonIndexed.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const buffBase = new THREE.Color("#cfa070");
  const ochreMid = new THREE.Color("#ba8352");
  const ironRed = new THREE.Color("#b54d32");
  const darkBase = new THREE.Color("#6e5442");
  const mossCap = new THREE.Color("#4f7f42");
  const lichenCap = new THREE.Color("#7fa064");
  const chalkTint = new THREE.Color("#eceae4");
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Stretch into a tall, blocky sandstone boulder silhouette
    x *= 1.18;
    y *= 1.12;
    z *= 0.88;

    // Flatten bottom so the boulder sits solidly rooted in the earth
    if (y < -0.26) {
      y = -0.26 + (y + 0.26) * 0.22;
    }

    // Steep overhanging front face (+Z leans forward as y rises, undercut low-left)
    const heightT = THREE.MathUtils.clamp((y + 0.3) / 0.85, 0, 1);
    if (z > -0.05) {
      z += heightT * 0.16;
      // Low-left undercut for The Red Sea / See No Evil start
      if (x < 0.05 && heightT < 0.55) {
        z -= (0.55 - heightT) * 0.14;
      }
    }

    // Crisp left arête facet (See No Evil edge) & stepped right face (Moses)
    if (x < -0.24 && z > 0.04) {
      x = -0.24 + (x + 0.24) * 0.52;
    }

    // Sloping, rounded Fontainebleau-style topout lip tapering gently backward
    if (y > 0.26) {
      const topT = (y - 0.26) / 0.32;
      y -= topT * 0.08 * Math.max(0, z + 0.2);
      z -= topT * 0.07;
    }

    // Iconic vertical parting cleft / seam on the right-side shoulder
    const cleftDist = Math.abs(x - 0.21 + y * 0.14);
    if (cleftDist < 0.085 && z > -0.1) {
      const depth = (1 - cleftDist / 0.085) * 0.075;
      z -= depth;
    }

    // Layered horizontal sandstone strata & blocky fracture facets
    const strata =
      Math.sin(y * 19.0 + x * 2.2) * 0.016 +
      Math.cos(x * 9.5 + z * 8.5) * 0.02 +
      Math.sin((x - z) * 14.0 + y * 7.0) * 0.012;
    const len = Math.hypot(x, y, z) || 1;
    x += (x / len) * strata;
    y += (y / len) * strata * 0.65;
    z += (z / len) * strata;

    // Shift base cleanly onto y = 0
    const finalY = y + 0.31;
    pos.setXYZ(i, x, finalY, z);

    // Vertex color shading: Shawnee sandstone + iron-oxide Red Sea bands + moss cap
    tmpColor.copy(buffBase);

    // Subtle warm ochre variation across faces
    const faceVar = 0.5 + 0.5 * Math.sin(x * 6.0 + z * 5.0 + y * 3.0);
    tmpColor.lerp(ochreMid, faceVar * 0.42);

    // Distinctive horizontal rust-red iron-oxide sandstone bands ("Red Sea" patina)
    const ironBand =
      Math.pow(0.5 + 0.5 * Math.sin(finalY * 14.5 + x * 2.8), 3) * 0.68 +
      Math.pow(0.5 + 0.5 * Math.cos(finalY * 8.0 - z * 3.5), 4) * 0.28;
    if (finalY > 0.12 && finalY < 0.72) {
      tmpColor.lerp(ironRed, THREE.MathUtils.clamp(ironBand * 0.72, 0, 0.72));
    }

    // Darken the undercut base & cleft shadow
    if (finalY < 0.22) {
      tmpColor.lerp(darkBase, (0.22 - finalY) / 0.22 * 0.65);
    }
    if (cleftDist < 0.065 && z > -0.1) {
      tmpColor.lerp(darkBase, 0.45);
    }

    // Soft mossy & lichen cap across the topout
    if (finalY > 0.64) {
      const capT = THREE.MathUtils.clamp((finalY - 0.64) / 0.14, 0, 1);
      const mossPatch = 0.5 + 0.5 * Math.sin(x * 11.0 + z * 9.0);
      tmpColor.lerp(
        mossPatch > 0.45 ? mossCap : lichenCap,
        capT * (0.55 + mossPatch * 0.35)
      );
    }

    // Subtle chalk dusting along The Red Sea diagonal face line (low-left to mid-right)
    if (z > 0.24) {
      const lineDist = Math.abs(finalY - (0.34 + x * 0.65));
      if (lineDist < 0.075 && x > -0.28 && x < 0.24) {
        tmpColor.lerp(chalkTint, (1 - lineDist / 0.075) * 0.28);
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  nonIndexed.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

// Chalked sandstone edges & slopers tracing The Red Sea (V6) & Moses (V7) lines on the front face
const RED_SEA_HOLDS = [
  { pos: [-0.24, 0.22, 0.35], scale: [0.075, 0.028, 0.036], rot: [0.1, -0.35, 0.18] },
  { pos: [-0.14, 0.31, 0.39], scale: [0.068, 0.024, 0.032], rot: [0.05, -0.2, 0.12] },
  { pos: [-0.02, 0.41, 0.43], scale: [0.085, 0.028, 0.038], rot: [0.08, 0.05, -0.1] },
  { pos: [0.11, 0.49, 0.43], scale: [0.075, 0.026, 0.035], rot: [0.12, 0.2, -0.14] },
  { pos: [0.07, 0.61, 0.41], scale: [0.095, 0.032, 0.042], rot: [0.22, 0.1, 0.05] },
  // Left arête crimps (See No Evil)
  { pos: [-0.31, 0.42, 0.28], scale: [0.04, 0.055, 0.032], rot: [0, -0.7, 0.15] },
  { pos: [-0.29, 0.56, 0.3], scale: [0.048, 0.036, 0.034], rot: [0.1, -0.6, 0.05] },
  // Right horizontal rail (Moses start)
  { pos: [0.26, 0.33, 0.34], scale: [0.08, 0.025, 0.032], rot: [0.05, 0.45, -0.08] },
];

/**
 * Holy Boulders' Red Sea Boulder (Southern Illinois sandstone): sculpted overhanging
 * sandstone prow with iron-oxide red mineral bands, mossy topout cap, companion
 * corridor boulder block, chalked crimps/slopers, and bouldering crash pads at the base.
 */
export function RedSeaBoulderLandmark({ isActive }) {
  const boulderGeom = useMemo(() => createRedSeaBoulderGeometry(), []);

  useEffect(() => {
    return () => {
      boulderGeom.dispose();
    };
  }, [boulderGeom]);

  return (
    <group>
      {/* Main sculpted Red Sea sandstone boulder */}
      <mesh geometry={boulderGeom} castShadow receiveShadow>
        <meshStandardMaterial
          vertexColors
          roughness={0.86}
          metalness={0.02}
          flatShading
        />
      </mesh>

      {/* Companion split sandstone block framing the corridor side */}
      <mesh
        position={[0.48, 0.17, -0.08]}
        rotation={[0.08, -0.4, -0.12]}
        scale={[0.85, 0.92, 0.78]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[0.24, 1]} />
        <meshStandardMaterial color="#b98356" roughness={0.88} flatShading />
      </mesh>
      {/* Moss cap on companion block */}
      <mesh
        position={[0.47, 0.36, -0.09]}
        rotation={[0.05, 0.2, -0.1]}
        scale={[0.85, 0.24, 0.72]}
      >
        <dodecahedronGeometry args={[0.16, 0]} />
        <meshStandardMaterial color="#558446" roughness={0.9} flatShading />
      </mesh>

      {/* Smaller sandstone talus rocks nestled at the left base */}
      <mesh
        position={[-0.46, 0.08, 0.06]}
        rotation={[0.2, 0.5, 0.15]}
        scale={[1.1, 0.65, 0.9]}
        castShadow
      >
        <dodecahedronGeometry args={[0.12, 0]} />
        <meshStandardMaterial color="#a6744c" roughness={0.9} flatShading />
      </mesh>

      {/* Chalked sandstone crimps & slopey topout lip holds */}
      {RED_SEA_HOLDS.map((h, idx) => (
        <mesh
          key={idx}
          position={h.pos}
          rotation={h.rot}
          scale={h.scale}
          castShadow
        >
          <dodecahedronGeometry args={[0.62, 0]} />
          <meshStandardMaterial
            color="#f2efe9"
            emissive="#ffffff"
            emissiveIntensity={isActive ? 0.24 : 0.06}
            roughness={0.85}
            flatShading
          />
        </mesh>
      ))}

      {/* Two overlapping bouldering crash pads beneath the overhanging front face */}
      <group position={[-0.04, 0.025, 0.42]} rotation={[0, 0.08, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.38, 0.048, 0.26]} />
          <meshStandardMaterial color="#d95a3a" roughness={0.78} />
        </mesh>
        <mesh position={[0, 0.002, 0]}>
          <boxGeometry args={[0.016, 0.05, 0.264]} />
          <meshStandardMaterial color="#2a1d19" roughness={0.85} />
        </mesh>
      </group>
      <group position={[0.16, 0.052, 0.36]} rotation={[0.04, -0.22, -0.04]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.32, 0.044, 0.23]} />
          <meshStandardMaterial color="#3c6e52" roughness={0.8} />
        </mesh>
      </group>

      {/* Tiny chalk pot resting beside the pads */}
      <mesh position={[-0.29, 0.046, 0.38]} castShadow>
        <cylinderGeometry args={[0.032, 0.04, 0.08, 10]} />
        <meshStandardMaterial color="#f6df59" roughness={0.62} />
      </mesh>
      <mesh position={[-0.29, 0.088, 0.38]}>
        <cylinderGeometry args={[0.028, 0.028, 0.01, 10]} />
        <meshStandardMaterial color="#f7f7f5" roughness={0.92} />
      </mesh>
    </group>
  );
}
