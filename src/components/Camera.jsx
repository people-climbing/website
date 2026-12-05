import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";

export default function Camera({
  mouseDistort = false,
  distortionStrength = 10,
  rollStrength = 1,
  targetPointer = null,
}) {
  const cameraRef = useRef(null);
  const smoothedPointerRef = useRef({ x: 0, y: 0 });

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
    const targetX = desiredX * distortionStrength;
    const targetY = 12 + desiredY * (distortionStrength * 0.55);
    const targetZ = 12 + Math.abs(desiredX) * 0.35;

    cam.position.x += (targetX - cam.position.x) * 0.08;
    cam.position.y += (targetY - cam.position.y) * 0.08;
    cam.position.z += (targetZ - cam.position.z) * 0.08;

    cam.lookAt(smoothed.x * 0.9, smoothed.y * 0.5, 0);
    cam.rotation.z += (-smoothed.x * rollStrength - cam.rotation.z) * 0.08;
  });

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault
      position={[0, 12, 12]}
      fov={50}
      far={5000}
      onUpdate={(self) => self.lookAt(0, 0, 0)}
    />
  );
}
