"use client";

import { useState } from "react";
import { Effect, BlendFunction } from "postprocessing";
import * as THREE from "three";

const PS2_CRT_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;

// Classic PS2 Graphics Synthesizer 4x4 ordered Bayer dither matrix
float bayer4x4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  int x = int(c.x);
  int y = int(c.y);
  int idx = y * 4 + x;

  if (idx == 0)  return 0.0 / 16.0;
  if (idx == 1)  return 8.0 / 16.0;
  if (idx == 2)  return 2.0 / 16.0;
  if (idx == 3)  return 10.0 / 16.0;
  if (idx == 4)  return 12.0 / 16.0;
  if (idx == 5)  return 4.0 / 16.0;
  if (idx == 6)  return 14.0 / 16.0;
  if (idx == 7)  return 6.0 / 16.0;
  if (idx == 8)  return 3.0 / 16.0;
  if (idx == 9)  return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

// Fast animated RF / phosphor snow hash
float crtNoise(vec2 p, float t) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031 + vec3(t * 0.17, t * 0.23, t * 0.31));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float aspect = resolution.x / max(1.0, resolution.y);

  // 1. Subtle PS2 480i virtual resolution quantization (~360 vertical lines)
  float virtualY = 360.0;
  vec2 virtualRes = vec2(floor(virtualY * aspect), virtualY);
  vec2 qUv = (floor(uv * virtualRes) + 0.5) / virtualRes;
  // Blend slightly with native UV so thin model geometry stays crisp and readable
  vec2 sampleUv = mix(uv, qUv, 0.72);

  // 2. Vintage NTSC composite horizontal RGB chroma bleed (preserving transparent alpha)
  vec2 chromaShift = vec2(1.45 / max(1.0, resolution.x), 0.0);
  vec4 texR = texture2D(inputBuffer, clamp(sampleUv + chromaShift, 0.0, 1.0));
  vec4 texG = texture2D(inputBuffer, sampleUv);
  vec4 texB = texture2D(inputBuffer, clamp(sampleUv - chromaShift, 0.0, 1.0));

  float alpha = max(texG.a, max(texR.a, texB.a) * 0.65);

  // Keep empty background pixels transparent so the ASCII StarryBackground shines through
  if (alpha < 0.004) {
    outputColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }

  vec3 col = vec3(texR.r, texG.g, texB.b);

  // Soft horizontal composite smear to emulate analog CRT bandwidth roll-off
  vec2 smearOffset = vec2(1.1 / max(1.0, resolution.x), 0.0);
  vec3 smear = (
    texture2D(inputBuffer, clamp(sampleUv - smearOffset, 0.0, 1.0)).rgb +
    texture2D(inputBuffer, clamp(sampleUv + smearOffset, 0.0, 1.0)).rgb
  ) * 0.5;
  col = mix(col, smear, 0.2);

  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float litMask = smoothstep(0.015, 0.12, lum);

  // 3. PS2 Graphics Synthesizer 4x4 Bayer ordered dithering + color step quantization
  float dither = bayer4x4(uv * virtualRes) - 0.5;
  float levels = 26.0;
  vec3 dithered = floor(max(col, 0.0) * levels + dither * 0.95 + 0.5) / levels;
  col = mix(col, dithered, 0.62 * litMask);

  // 4. Lively animated CRT analog grain over the models
  float grainTick = floor(uTime * 24.0);
  float n = crtNoise(floor(uv * virtualRes * 1.15), grainTick) - 0.5;
  col += n * 0.075 * alpha;

  // 5. Horizontal CRT 480i scanlines + subtle vertical RGB aperture grille
  float scanPhase = uv.y * virtualY * 3.14159265;
  float scanline = 1.0 - 0.16 * (0.5 + 0.5 * sin(scanPhase));
  float grille = 1.0 - 0.045 * (0.5 + 0.5 * sin(uv.x * resolution.x * 1.5));
  col *= scanline * grille;

  // 6. Gentle CRT tube corner falloff on the models
  vec2 centered = uv * 2.0 - 1.0;
  float vig = 1.0 - dot(centered * vec2(0.35, 0.42), centered * vec2(0.35, 0.42));
  col *= clamp(vig, 0.72, 1.0);

  outputColor = vec4(max(col, 0.0), alpha);
}
`;

class Ps2CrtEffectImpl extends Effect {
  constructor() {
    super("Ps2CrtEffect", PS2_CRT_FRAGMENT_SHADER, {
      blendFunction: BlendFunction.SET,
      uniforms: new Map([["uTime", new THREE.Uniform(0)]]),
    });
  }

  update(_renderer, _inputBuffer, deltaTime) {
    const timeUniform = this.uniforms.get("uTime");
    if (timeUniform) {
      timeUniform.value += deltaTime;
    }
  }
}

/**
 * Vintage PS2-on-a-CRT postprocessing filter: 480i quantization, composite
 * RGB bleed, 4x4 Bayer dithering, animated RF grain, scanlines, and tube vignette.
 */
export default function Ps2CrtEffect() {
  const [effect] = useState(() => new Ps2CrtEffectImpl());
  return <primitive object={effect} dispose={null} />;
}
