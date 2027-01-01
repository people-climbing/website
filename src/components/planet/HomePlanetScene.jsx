"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";

import {
  DIRECTION_SECTORS,
  PLANET_COLLIDERS,
  PLANET_RADIUS,
  PLANET_SPOTS,
  SPOT_ENTER_ANGLE,
  SPOT_EXIT_ANGLE,
} from "@/config/planet";
import Ps2CrtEffect from "@/components/effects/Ps2CrtEffect";
import MonomoCharacter from "./MonomoCharacter";
import HomePlanet from "./HomePlanet";
import SelectiveAsciiEffect from "./SelectiveAsciiEffect";

const MAX_GROUND_SPEED = 2.65; // world units / sec across planet surface
// Experimental mobile portrait framing: shifts the planet to the upper portion of the screen
const MOBILE_TOP_PLANET = true;
const MOBILE_TOP_PLANET_SHIFT = 0.31;
// Mild forward tilt + low 3/4 camera angle keeps Monomo dead-center on screen
// while showing his face cleanly instead of looking down on the top of his head.
const PLANET_TILT_X = 0.18; // ~10.3 deg forward tilt
const MONOMO_LOCAL_CENTER_Y = PLANET_RADIUS + 0.62;
const MONOMO_WORLD_CENTER_Y = MONOMO_LOCAL_CENTER_Y * Math.cos(PLANET_TILT_X);
const MONOMO_WORLD_CENTER_Z = MONOMO_LOCAL_CENTER_Y * Math.sin(PLANET_TILT_X);
const DESKTOP_CAM_FOV = 42;
const DESKTOP_PLANET_SCREEN_SCALE =
  PLANET_RADIUS /
  (Math.hypot(MONOMO_WORLD_CENTER_Y - 0.04 + 1.55, MONOMO_WORLD_CENTER_Z + 6.95) *
    Math.tan(THREE.MathUtils.degToRad(DESKTOP_CAM_FOV * 0.5)));

const COSMOS_BODIES = [
  { pos: [-11, 6.5, -14], r: 0.72, color: "#ff8fb1", ring: true },
  { pos: [12.5, 5.2, -16], r: 0.56, color: "#7bdff2", ring: false },
  { pos: [-8.5, -5.8, -12], r: 0.44, color: "#f6df59", ring: false },
  { pos: [9.2, -4.6, -13], r: 0.62, color: "#b8f2e6", ring: true },
].map((body) => ({
  ...body,
  geoArgs: [body.r, 1],
  ringArgs: [body.r * 1.4, body.r * 1.82, 24],
}));

const COSMOS_RING_ROTATION = [Math.PI / 2.6, 0.35, 0];
const HEMI_ARGS = ["#e8f6ff", "#1a2820", 0.68];
const KEY_LIGHT_POS = [7.5, 12.5, 8.5];
const SHADOW_MAP_SIZE = [1024, 1024];
const RIM_LIGHT_POS = [-7, 4, -7];
const PLANET_TILT_ROT = [PLANET_TILT_X, 0, 0];
const MONOMO_POS = [0, PLANET_RADIUS, 0];

/**
 * Tiny Katamari-style colorful distant moons drifting gently in deep space.
 */
const DistantCosmosProps = memo(function DistantCosmosProps() {
  const groupRef = useRef(null);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);
    groupRef.current.rotation.y += dt * 0.025;
    const children = groupRef.current.children;
    for (let idx = 0; idx < children.length; idx++) {
      const child = children[idx];
      child.position.y =
        COSMOS_BODIES[idx].pos[1] + Math.sin(t * 0.6 + idx * 1.7) * 0.25;
      child.rotation.y += dt * 0.22;
    }
  });

  return (
    <group ref={groupRef}>
      {COSMOS_BODIES.map((b, i) => (
        <group key={i} position={b.pos}>
          <mesh>
            <icosahedronGeometry args={b.geoArgs} />
            <meshStandardMaterial
              color={b.color}
              emissive={b.color}
              emissiveIntensity={0.22}
              roughness={0.55}
              flatShading
            />
          </mesh>
          {b.ring && (
            <mesh rotation={COSMOS_RING_ROTATION}>
              <ringGeometry args={b.ringArgs} />
              <meshBasicMaterial
                color={b.color}
                transparent
                opacity={0.42}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
});

export default function HomePlanetScene({
  inputRef,
  activeSpotId,
  onActiveSpotChange,
  onDirectionChange,
  onSpotOverlayY,
  onSpotClick,
  onMonomoClick,
  onReady,
  disabled = false,
  isMobile = false,
}) {
  const cameraRef = useRef(null);
  const globeRef = useRef(null);
  const cosmosGroupRef = useRef(null);
  const planetGroupRef = useRef(null);
  const monomoGroupRef = useRef(null);
  const motionRef = useRef({ vx: 0, vz: 0, speed: 0 });
  const activeSpotIdRef = useRef(activeSpotId);
  const lastDirSectorRef = useRef(null);
  const lastOverlayYRef = useRef(null);
  const readyFramesRef = useRef(0);
  const readyNotifiedRef = useRef(false);

  const size = useThree((state) => state.size);
  const aspect = size.height > 0 ? size.width / size.height : 1;
  const isPortrait = aspect < 0.95;
  const isMobileTopFramed = MOBILE_TOP_PLANET && isMobile && isPortrait;

  const cameraFov = isPortrait ? 46 : DESKTOP_CAM_FOV;
  const distScale = isMobileTopFramed
    ? THREE.MathUtils.clamp(1.2 / Math.max(0.45, aspect), 1.85, 2.35)
    : isPortrait
      ? THREE.MathUtils.clamp(0.88 / Math.max(0.45, aspect), 1.15, 1.68)
      : 1;
  const lookAtY = MONOMO_WORLD_CENTER_Y - (isPortrait ? 0.1 : 0.04);
  const lookAtZ = MONOMO_WORLD_CENTER_Z;
  const camOffsetY = 1.55 * distScale;
  const camOffsetZ = 6.95 * distScale;
  const camBaseY = lookAtY + camOffsetY;
  const camBaseZ = lookAtZ + camOffsetZ;
  const planetScreenScale =
    PLANET_RADIUS /
    (Math.hypot(camBaseY, camBaseZ) *
      Math.tan(THREE.MathUtils.degToRad(cameraFov * 0.5)));
  const speedScale = THREE.MathUtils.clamp(
    DESKTOP_PLANET_SCREEN_SCALE / Math.max(0.01, planetScreenScale),
    1,
    2.5
  );

  useEffect(() => {
    activeSpotIdRef.current = activeSpotId;
  }, [activeSpotId]);

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.fov = cameraFov;
    cam.position.set(0, camBaseY, camBaseZ);
    cam.lookAt(0, lookAtY, lookAtZ);
    if (isMobileTopFramed && size.width > 0 && size.height > 0) {
      cam.setViewOffset(
        size.width,
        size.height,
        0,
        Math.round(size.height * MOBILE_TOP_PLANET_SHIFT),
        size.width,
        size.height
      );
    } else {
      cam.clearViewOffset();
    }
  }, [
    cameraFov,
    camBaseY,
    camBaseZ,
    lookAtY,
    lookAtZ,
    isMobileTopFramed,
    size.width,
    size.height,
  ]);

  const scratch = useMemo(
    () => ({
      monomoWorld: new THREE.Vector3(),
      planetTopWorld: new THREE.Vector3(),
      axis: new THREE.Vector3(),
      deltaQ: new THREE.Quaternion(),
      prevQ: new THREE.Quaternion(),
      pushAxis: new THREE.Vector3(),
      pushQ: new THREE.Quaternion(),
      colliderLocal: PLANET_COLLIDERS.map((c) =>
        new THREE.Vector3(...c.direction).normalize()
      ),
      colliderWorld: new THREE.Vector3(),
      spotLocal: PLANET_SPOTS.map((s) =>
        new THREE.Vector3(...s.direction).normalize()
      ),
      spotWorld: new THREE.Vector3(),
    }),
    []
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const cam = cameraRef.current;
    const globe = globeRef.current;
    if (!cam || !globe) return;

    if (!readyNotifiedRef.current) {
      readyFramesRef.current += 1;
      if (readyFramesRef.current >= 2) {
        readyNotifiedRef.current = true;
        onReady?.();
      }
    }

    // 1. Project Monomo's world center onto viewport pixels for exact mouse steering
    scratch.monomoWorld.set(0, MONOMO_WORLD_CENTER_Y, MONOMO_WORLD_CENTER_Z);
    scratch.monomoWorld.project(cam);
    const charScreenX = (scratch.monomoWorld.x * 0.5 + 0.5) * size.width;
    const charScreenY = (-scratch.monomoWorld.y * 0.5 + 0.5) * size.height;

    const inp = inputRef.current;

    // 2. Resolve walking vector (vx = screen right, vz = screen down/toward camera)
    let desiredVx = 0;
    let desiredVz = 0;

    if (!disabled && inp) {
      const keys = inp.keys;
      const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const kz = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);

      if (kx !== 0 || kz !== 0) {
        const len = Math.hypot(kx, kz);
        desiredVx = kx / len;
        desiredVz = kz / len;
      } else if (inp.touchDragging) {
        desiredVx = inp.touchVx;
        desiredVz = inp.touchVz;
      } else if (Math.hypot(inp.flickVx, inp.flickVz) > 0.02) {
        desiredVx = inp.flickVx;
        desiredVz = inp.flickVz;
        const decay = Math.exp(-3.4 * dt);
        inp.flickVx *= decay;
        inp.flickVz *= decay;
        if (Math.hypot(inp.flickVx, inp.flickVz) <= 0.02) {
          inp.flickVx = 0;
          inp.flickVz = 0;
        }
      } else if (inp.mouseActive && !inp.uiPaused) {
        const dx = inp.mouseX - charScreenX;
        const dy = inp.mouseY - charScreenY;
        const dist = Math.hypot(dx, dy);
        const stopRadius = THREE.MathUtils.clamp(
          Math.min(size.width, size.height) * 0.088,
          48,
          76
        );
        const rampSpan = 135;

        if (dist > stopRadius) {
          const strength = THREE.MathUtils.clamp(
            (dist - stopRadius) / rampSpan,
            0.18,
            1
          );
          desiredVx = (dx / dist) * strength;
          desiredVz = (dy / dist) * strength;
        }
      }
    }

    const accelRate = Math.hypot(desiredVx, desiredVz) > 0.01 ? 10.5 : 8.5;
    const blend = 1 - Math.exp(-accelRate * dt);
    const motion = motionRef.current;
    motion.vx += (desiredVx - motion.vx) * blend;
    motion.vz += (desiredVz - motion.vz) * blend;
    motion.speed = Math.hypot(motion.vx, motion.vz);

    if (motion.speed < 0.008 && desiredVx === 0 && desiredVz === 0) {
      motion.vx = 0;
      motion.vz = 0;
      motion.speed = 0;
    }

    // 3. Rotate the globe underneath Monomo's feet and resolve spherical collisions
    //    against landmarks & scenery props so Monomo slides cleanly around them.
    if (motion.speed > 0.005) {
      scratch.prevQ.copy(globe.quaternion);
      const requestedAngle =
        (motion.speed * MAX_GROUND_SPEED * speedScale * dt) / PLANET_RADIUS;
      scratch.axis.set(-motion.vz, 0, motion.vx).normalize();
      scratch.deltaQ.setFromAxisAngle(scratch.axis, requestedAngle);
      globe.quaternion.premultiply(scratch.deltaQ);
      globe.quaternion.normalize();

      // 2-pass spherical circle-collision projection (pushes overlapping obstacles
      // outward from Monomo at north pole [0, 1, 0], giving natural wall-sliding)
      let hitAny = false;
      for (let iter = 0; iter < 2; iter++) {
        let iterHit = false;
        for (let i = 0; i < PLANET_COLLIDERS.length; i++) {
          const col = PLANET_COLLIDERS[i];
          scratch.colliderWorld
            .copy(scratch.colliderLocal[i])
            .applyQuaternion(globe.quaternion);

          if (scratch.colliderWorld.y <= col.cosMinAngle) continue;

          const angle = Math.acos(
            THREE.MathUtils.clamp(scratch.colliderWorld.y, -1, 1)
          );
          const pushAngle = col.minAngle - angle;
          if (pushAngle <= 1e-5) continue;

          // Axis UP x colliderWorld = (w.z, 0, -w.x) rotates obstacle away from north pole
          const px = scratch.colliderWorld.z;
          const pz = -scratch.colliderWorld.x;
          const pLen = Math.hypot(px, pz);
          if (pLen > 1e-5) {
            scratch.pushAxis.set(px / pLen, 0, pz / pLen);
          } else {
            // Exact north-pole degeneracy fallback: reverse incoming step
            scratch.pushAxis.copy(scratch.axis).negate();
          }

          scratch.pushQ.setFromAxisAngle(scratch.pushAxis, pushAngle);
          globe.quaternion.premultiply(scratch.pushQ);
          globe.quaternion.normalize();
          iterHit = true;
          hitAny = true;

          // Strip inward component from touch flick momentum so flicks glide smoothly
          if (inp && (inp.flickVx !== 0 || inp.flickVz !== 0) && pLen > 1e-5) {
            const nx = scratch.colliderWorld.x / pLen;
            const nz = scratch.colliderWorld.z / pLen;
            const inward = inp.flickVx * nx + inp.flickVz * nz;
            if (inward > 0) {
              inp.flickVx -= inward * nx;
              inp.flickVz -= inward * nz;
            }
          }
        }
        if (!iterHit) break;
      }

      // If blocked nearly head-on so the globe barely moved, calm walk animation speed
      if (hitAny && requestedAngle > 1e-5) {
        const dotQ = Math.min(1, Math.abs(scratch.prevQ.dot(globe.quaternion)));
        const actualAngle = 2 * Math.acos(dotQ);
        const moveRatio = THREE.MathUtils.clamp(
          actualAngle / requestedAngle,
          0,
          1
        );
        motion.speed *= moveRatio;
      }
    }

    // Subtle playful camera tilt following movement direction
    const targetCamX = motion.vx * 0.45;
    const targetCamY = camBaseY - motion.vz * 0.22;
    const camBlend = 1 - Math.exp(-3.6 * dt);
    cam.position.x += (targetCamX - cam.position.x) * camBlend;
    cam.position.y += (targetCamY - cam.position.y) * camBlend;
    cam.lookAt(0, lookAtY, lookAtZ);

    // Project the planet's visible top horizon on desktop so the landmark label sits
    // vertically centered between the top of the planet and the bottom of the screen.
    if (onSpotOverlayY) {
      if (isMobile) {
        if (lastOverlayYRef.current !== null) {
          lastOverlayYRef.current = null;
          onSpotOverlayY(null);
        }
      } else {
        const camYZ = Math.hypot(cam.position.y, cam.position.z);
        if (camYZ > PLANET_RADIUS + 0.01) {
          const rOverD = PLANET_RADIUS / camYZ;
          const along = PLANET_RADIUS * rOverD;
          const perp =
            PLANET_RADIUS * Math.sqrt(Math.max(0, 1 - rOverD * rOverD));
          const cy = cam.position.y / camYZ;
          const cz = cam.position.z / camYZ;
          scratch.planetTopWorld.set(
            0,
            along * cy + perp * cz,
            along * cz - perp * cy
          );
          scratch.planetTopWorld.project(cam);
          const planetTopY =
            (-scratch.planetTopWorld.y * 0.5 + 0.5) * size.height;
          const targetY = Math.round(
            THREE.MathUtils.clamp(
              (planetTopY + size.height) * 0.5,
              48,
              size.height - 48
            )
          );
          if (targetY !== lastOverlayYRef.current) {
            lastOverlayYRef.current = targetY;
            onSpotOverlayY(targetY);
          }
        }
      }
    }

    // 4. Notify desktop directional mouse pointer only when quantized direction sector changes
    let dirSector = null;
    if (!disabled && inp) {
      const steerSpeed = Math.hypot(desiredVx, desiredVz);
      if (steerSpeed > 0.05) {
        const angle = Math.atan2(desiredVz, desiredVx);
        dirSector =
          (Math.round((angle / (Math.PI * 2)) * DIRECTION_SECTORS) +
            DIRECTION_SECTORS) %
          DIRECTION_SECTORS;
      }
    }
    if (dirSector !== lastDirSectorRef.current) {
      lastDirSectorRef.current = dirSector;
      onDirectionChange?.(dirSector);
    }

    // 5. Check angular proximity to each landmark
    const currentId = activeSpotIdRef.current;
    let closestSpot = null;
    let closestAngle = Infinity;
    let currentSpot = null;
    let currentAngle = Infinity;

    for (let i = 0; i < PLANET_SPOTS.length; i++) {
      const spot = PLANET_SPOTS[i];
      scratch.spotWorld
        .copy(scratch.spotLocal[i])
        .applyQuaternion(globe.quaternion);

      const angle = Math.acos(
        THREE.MathUtils.clamp(scratch.spotWorld.y, -1, 1)
      );
      if (angle < closestAngle) {
        closestAngle = angle;
        closestSpot = spot;
      }
      if (spot.id === currentId) {
        currentSpot = spot;
        currentAngle = angle;
      }
    }

    let nextSpot =
      currentSpot && currentAngle < SPOT_EXIT_ANGLE ? currentSpot : null;

    if (!nextSpot && closestSpot && closestAngle < SPOT_ENTER_ANGLE) {
      nextSpot = closestSpot;
    }

    const nextId = nextSpot ? nextSpot.id : null;
    if (nextId !== currentId) {
      activeSpotIdRef.current = nextId;
      onActiveSpotChange?.(nextSpot);
    }
  });

  return (
    <>
      <PerspectiveCamera
        ref={cameraRef}
        makeDefault
        fov={cameraFov}
        near={0.1}
        far={220}
      />

      {/* Transparent backdrop lets CartProvider's global ASCII StarryBackground shine through */}
      <group ref={cosmosGroupRef}>
        <DistantCosmosProps />
      </group>

      {/* Warm cheerful Katamari daylight key + cool cosmic rim light */}
      <ambientLight intensity={0.44} />
      <hemisphereLight args={HEMI_ARGS} />

      <directionalLight
        position={KEY_LIGHT_POS}
        intensity={2.05}
        color="#fff8e8"
        castShadow
        shadow-mapSize={SHADOW_MAP_SIZE}
        shadow-camera-near={2}
        shadow-camera-far={30}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-6.5}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />

      <directionalLight
        position={RIM_LIGHT_POS}
        intensity={0.74}
        color="#8cc4ff"
      />

      {/* Tilted Katamari diorama rig: places Monomo centered on screen */}
      <group rotation={PLANET_TILT_ROT}>
        <group ref={planetGroupRef}>
          <HomePlanet
            globeRef={globeRef}
            activeSpotId={activeSpotId}
            onSpotClick={onSpotClick}
          />
        </group>

        <group ref={monomoGroupRef}>
          <MonomoCharacter
            position={MONOMO_POS}
            scale={0.74}
            motionRef={motionRef}
            isNearSpot={Boolean(activeSpotId)}
            onClick={onMonomoClick}
          />
        </group>
      </group>

      {/* Postprocessing: retro console pass + selective ASCII on planet/landmarks only (Monomo stays smooth 3D) */}
      <EffectComposer multisampling={0}>
        <Ps2CrtEffect />
        <SelectiveAsciiEffect
          monomoGroupRef={monomoGroupRef}
          planetGroupRef={planetGroupRef}
          cosmosGroupRef={cosmosGroupRef}
          isMobile={isMobile}
        />
        <Bloom intensity={0.34} luminanceThreshold={1.08} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  );
}
