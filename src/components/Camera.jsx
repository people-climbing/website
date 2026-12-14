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
}) {
  const cameraRef = useRef(null);
  const smoothedPointerRef = useRef({ x: 0, y: 0 });
  const size = useThree((state) => state.size);

  const aspect = size.height > 0 ? size.width / size.height : 1;
  const isPortrait = responsivePortrait && aspect < 1;
  const effectiveFov = isPortrait ? 56 : 50;

  let distanceScale = 1;
  if (isPortrait) {
    // Keep all 3 columns comfortably inside narrow portrait viewports
    const targetHalfWidth = 7.2;
    const baseDistance = Math.hypot(12, 12);
    const halfTan = Math.tan(THREE.MathUtils.degToRad(effectiveFov / 2));
    const minDistanceForWidth =
      targetHalfWidth / Math.max(0.25, halfTan * aspect);
    distanceScale = THREE.MathUtils.clamp(
      minDistanceForWidth / baseDistance,
      1,
      2.2
    );
  }

  const baseY = 12 * distanceScale;
  const baseZ = 12 * distanceScale;
  const effectiveDistortion = isPortrait
    ? distortionStrength * 0.35
    : distortionStrength;
  const effectiveRoll = isPortrait ? rollStrength * 0.35 : rollStrength;

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.fov = effectiveFov;
    cam.position.set(0, baseY, baseZ);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [effectiveFov, baseY, baseZ]);

  useFrame((state) => {
    if (!mouseDistort) return;
    const cam = cameraRef.current;
    if (!cam) return;

    const desiredX = targetPointer ? targetPointer.x : state.pointer.x;
    const desiredY = targetPointer ? targetPointer.y : state.pointer.y;

    const smoothed = smoothedPointerRef.current;
    smoothed.x += (desiredX - smoothed.x) * 0.08;
    smoothed.y += (desiredY - smoothed.y) * 0.08;

    // Slightly drift the camera to create a soft lens warp feeling.
    const targetX = desiredX * effectiveDistortion;
    const targetY = baseY + desiredY * (effectiveDistortion * 0.55);
    const targetZ = baseZ + Math.abs(desiredX) * 0.35;

    cam.position.x += (targetX - cam.position.x) * 0.08;
    cam.position.y += (targetY - cam.position.y) * 0.08;
    cam.position.z += (targetZ - cam.position.z) * 0.08;

    cam.lookAt(smoothed.x * 0.9, smoothed.y * 0.5, 0);
    cam.rotation.z += (-smoothed.x * effectiveRoll - cam.rotation.z) * 0.08;
  });

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault
      position={[0, baseY, baseZ]}
      fov={effectiveFov}
      far={5000}
      onUpdate={(self) => self.lookAt(0, 0, 0)}
    />
  );
}
