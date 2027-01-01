"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { AsciiRenderer } from "@react-three/drei";
import ScrollingBannerText from "./ScrollingBannerText";

const BG_ARGS = ["black"];
const LIGHT_POS = [-5, -5, 5];

export default function FallbackBannerCanvas() {
  return (
    <Canvas>
      <color attach="background" args={BG_ARGS} />
      <directionalLight color="white" position={LIGHT_POS} intensity={10} />
      <Suspense fallback={null}>
        <ScrollingBannerText />
      </Suspense>
      <AsciiRenderer fgColor="white" bgColor="transparent" />
    </Canvas>
  );
}
