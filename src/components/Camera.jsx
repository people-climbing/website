import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";

export default function Camera({
  mouseDistort = false,
  distortionStrength = 10,
  rollStrength = 1,
  targetPointer = null,
  responsivePortrait = false,
  basePosition = [0, 12, 12],
  lookAt = [0, 0, 0],
  fov = 50,
  portraitFov = 56,
  targetHalfWidth = 7.2,
}) {
  const cameraRef = useRef(null);
  const smoothedPointerRef = useRef({ x: 0, y: 0 });
  const size = useThree((state) => state.size);

  const aspect = size.height > 0 ? size.width / size.height : 1;
  const isPortrait = responsivePortrait && aspect < 1;
  const effectiveFov = isPortrait ? portraitFov : fov;

  const [bx, by, bz] = basePosition;
  const [lx, ly, lz] = lookAt;

  let distanceScale = 1;
  if (responsivePortrait) {
    // Keep all columns comfortably inside narrow or portrait viewports
    const baseDistance = Math.hypot(bx - lx, by - ly, bz - lz);
    const halfTan = Math.tan(THREE.MathUtils.degToRad(effectiveFov / 2));
    const minDistanceForWidth =
      targetHalfWidth / Math.max(0.25, halfTan * aspect);
    distanceScale = THREE.MathUtils.clamp(
      minDistanceForWidth / Math.max(0.001, baseDistance),
      1,
      2.6
    );
  }

  const baseX = lx + (bx - lx) * distanceScale;
  const baseY = ly + (by - ly) * distanceScale;
  const baseZ = lz + (bz - lz) * distanceScale;
  // Scale portrait camera swing proportionally with pull-back distance so the
  // angular swoop and roll feel close to desktop without clipping side columns.
  const effectiveDistortion = isPortrait
    ? distortionStrength * 0.8 * Math.min(1.35, distanceScale)
    : distortionStrength;
  const effectiveRoll = isPortrait ? rollStrength * 0.85 : rollStrength;

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.fov = effectiveFov;
    cam.position.set(baseX, baseY, baseZ);
    cam.lookAt(lx, ly, lz);
    cam.rotation.z = 0;
    cam.updateProjectionMatrix();
  }, [effectiveFov, baseX, baseY, baseZ, lx, ly, lz]);

  useFrame((state, delta) => {
    if (!mouseDistort) return;
    const cam = cameraRef.current;
    if (!cam) return;

    const dt = Math.min(delta, 0.1);
    const alpha = 1 - Math.exp(-5 * dt);

    const desiredX = targetPointer ? targetPointer.x : state.pointer.x;
    const desiredY = targetPointer ? targetPointer.y : state.pointer.y;

    const smoothed = smoothedPointerRef.current;
    smoothed.x += (desiredX - smoothed.x) * alpha;
    smoothed.y += (desiredY - smoothed.y) * alpha;

    // Slightly drift the camera to create a soft lens warp feeling.
    const targetX = baseX + desiredX * effectiveDistortion;
    const verticalFactor = isPortrait ? 0.35 : 0.55;
    const targetY = baseY + desiredY * (effectiveDistortion * verticalFactor);
    const targetZ = baseZ + Math.abs(desiredX) * 0.35;

    cam.position.x += (targetX - cam.position.x) * alpha;
    cam.position.y += (targetY - cam.position.y) * alpha;
    cam.position.z += (targetZ - cam.position.z) * alpha;

    cam.lookAt(lx + smoothed.x * 0.9, ly + smoothed.y * 0.5, lz);
    // Use a constant blend weight here because lookAt() resets rotation.z each
    // frame; multiplying by a frame-varying `alpha` causes visible roll jitter.
    cam.rotation.z = THREE.MathUtils.lerp(
      cam.rotation.z,
      -smoothed.x * effectiveRoll,
      0.08
    );
  });

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault
      position={[baseX, baseY, baseZ]}
      fov={effectiveFov}
      far={5000}
      onUpdate={(self) => self.lookAt(lx, ly, lz)}
    />
  );
}
