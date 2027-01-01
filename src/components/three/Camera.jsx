import { memo, useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";

const DEFAULT_BASE_POSITION = [0, 12, 12];
const DEFAULT_LOOK_AT = [0, 0, 0];

function Camera({
  responsivePortrait = false,
  basePosition = DEFAULT_BASE_POSITION,
  lookAt = DEFAULT_LOOK_AT,
  fov = 50,
  portraitFov = 56,
  targetHalfWidth = 7.2,
}) {
  const cameraRef = useRef(null);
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

  const position = useMemo(
    () => [baseX, baseY, baseZ],
    [baseX, baseY, baseZ]
  );

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.fov = effectiveFov;
    cam.position.set(baseX, baseY, baseZ);
    cam.lookAt(lx, ly, lz);
    cam.rotation.z = 0;
    cam.updateProjectionMatrix();
  }, [effectiveFov, baseX, baseY, baseZ, lx, ly, lz]);

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault
      position={position}
      fov={effectiveFov}
      far={120}
    />
  );
}

export default memo(Camera);
