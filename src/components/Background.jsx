import { Stars } from "@react-three/drei";

export default function Background({
  count = 2500,
  depth = 50,
  radius = 100,
  factor = 4,
  fade = true,
}) {
  return (
    <group>
      <color attach="background" args={[0x000000]} />
      <Stars
        count={count}
        depth={depth}
        radius={radius}
        factor={factor}
        saturation={0}
        speed={0.005}
        fade={fade}
      />
    </group>
  );
}
