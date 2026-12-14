"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { AsciiRenderer } from "@react-three/drei";
import Background from "@/components/Background";
import Camera from "@/components/Camera";

export default function StarryBackground({
  className,
  style,
  ascii = false,
  starCount = 2500,
  starFactor = 4,
  starRadius = 100,
  starDepth = 50,
  starFade = true,
  resolution = 0.22,
}) {
  return (
    <Canvas
      className={className}
      style={style}
      dpr={[1, 1.5]}
      performance={{ min: 0.5 }}
      gl={{ antialias: false }}
    >
      <Suspense fallback={null}>
        <Background
          count={starCount}
          factor={starFactor}
          radius={starRadius}
          depth={starDepth}
          fade={starFade}
        />
        <Camera />
      </Suspense>
      {ascii && (
        <AsciiRenderer
          fgColor="white"
          bgColor="transparent"
          invert={false}
          resolution={resolution}
        />
      )}
    </Canvas>
  );
}
