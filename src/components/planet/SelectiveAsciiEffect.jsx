"use client";

import { memo, useEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { Effect, BlendFunction } from "postprocessing";
import * as THREE from "three";

// Matches ppl's signature pPlL ASCII ramp used in climberAscii.js & AsciiAura.jsx
const ASCII_RAMP = " .lLpP";
const GLYPH_COUNT = ASCII_RAMP.length;
const DESKTOP_CELL_WIDTH = 7.0;
const DESKTOP_CELL_HEIGHT = 11.0;
const MOBILE_CELL_WIDTH = 3.5;
const MOBILE_CELL_HEIGHT = 5.5;

function createAsciiAtlasTexture() {
  if (typeof document === "undefined") return null;
  const cellW = 48;
  const cellH = 64;
  const canvas = document.createElement("canvas");
  canvas.width = cellW * GLYPH_COUNT;
  canvas.height = cellH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 52px "Courier New", ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < GLYPH_COUNT; i++) {
    ctx.fillText(ASCII_RAMP[i], i * cellW + cellW * 0.5, cellH * 0.53);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const SELECTIVE_ASCII_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uAsciiAtlas;
uniform sampler2D uMonomoMask;
uniform vec2 uCellSize;
uniform float uGlyphCount;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  // Pixels belonging to Monomo (depth-tested against planet & landmarks) stay untouched
  float isMonomo = texture2D(uMonomoMask, uv).r;
  if (isMonomo > 0.5) {
    outputColor = inputColor;
    return;
  }

  // Snap pixel into an ASCII character cell aligned to screen pixels
  vec2 pixelCoord = uv * resolution;
  vec2 cellIndex = floor(pixelCoord / uCellSize);
  vec2 cellCenterUv = (cellIndex + 0.5) * uCellSize / resolution;
  vec2 localUv = fract(pixelCoord / uCellSize);

  // If the cell center falls onto Monomo's silhouette, sample the current non-Monomo
  // pixel instead so Monomo's colors never bleed into adjacent planet ASCII cells.
  float centerIsMonomo = texture2D(uMonomoMask, clamp(cellCenterUv, 0.0, 1.0)).r;
  vec2 sampleUv = centerIsMonomo > 0.5 ? uv : clamp(cellCenterUv, 0.0, 1.0);

  vec4 cellSample = texture2D(inputBuffer, sampleUv);
  float alpha = cellSample.a;

  // Keep empty space transparent so the global ASCII StarryBackground shines through
  if (alpha < 0.04) {
    outputColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }

  // Map surface luminance cleanly across the " .lLpP" ramp (shadows drop to '.' / ' ', brights hit 'p' / 'P')
  float lum = dot(cellSample.rgb, vec3(0.299, 0.587, 0.114));
  float mapped = clamp(pow(max(lum, 0.0), 0.8) * 1.16, 0.14, 1.0);
  float glyphIdx = floor(mapped * (uGlyphCount - 0.001));

  // Sample the crisp monospace glyph from the horizontal atlas
  vec2 atlasUv = vec2((glyphIdx + localUv.x) / uGlyphCount, localUv.y);
  float glyphMask = texture2D(uAsciiAtlas, atlasUv).r;

  // Preserve the planet & landmarks' vivid Katamari colors while keeping a dark solid
  // cell backing so stars behind the globe stay properly occluded.
  vec3 glyphColor = cellSample.rgb * 1.28 + vec3(0.04);
  vec3 cellBacking = cellSample.rgb * 0.08;
  vec3 finalRgb = mix(cellBacking, glyphColor, glyphMask);

  outputColor = vec4(finalRgb, alpha);
}
`;

class SelectiveAsciiEffectImpl extends Effect {
  constructor() {
    const atlasTex = createAsciiAtlasTexture();
    const maskRT = new THREE.WebGLRenderTarget(1, 1, {
      format: THREE.RedFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    super("SelectiveAsciiEffect", SELECTIVE_ASCII_FRAGMENT_SHADER, {
      blendFunction: BlendFunction.SET,
      uniforms: new Map([
        ["uAsciiAtlas", new THREE.Uniform(atlasTex)],
        ["uMonomoMask", new THREE.Uniform(maskRT.texture)],
        ["uCellSize", new THREE.Uniform(new THREE.Vector2(7.0, 11.0))],
        ["uGlyphCount", new THREE.Uniform(GLYPH_COUNT)],
      ]),
    });

    this.atlasTex = atlasTex;
    this.maskRT = maskRT;
    this.blackOccluderMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      colorWrite: false,
    });
    this.whiteMaskMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.clearColorBackup = new THREE.Color();

    this.sceneRef = null;
    this.cameraRef = null;
    this.monomoGroupRef = null;
    this.planetGroupRef = null;
    this.cosmosGroupRef = null;
    this.isMobile = false;
    this.lastDpr = -1;
    this.lastIsMobile = null;

    this.cachedPlanetGroup = null;
    this.cachedMonomoGroup = null;
    this.excludedMeshes = [];
    this.excludedPrevVis = [];
  }

  rebuildExcludedMeshes(planetGroup, monomoGroup) {
    this.cachedPlanetGroup = planetGroup;
    this.cachedMonomoGroup = monomoGroup;
    this.excludedMeshes.length = 0;
    this.excludedPrevVis.length = 0;

    if (planetGroup) {
      planetGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        if (mat && mat.depthWrite === false) {
          this.excludedMeshes.push(obj);
          this.excludedPrevVis.push(true);
        }
      });
    }

    if (monomoGroup) {
      monomoGroup.traverse((obj) => {
        if (obj.isMesh && obj.userData?.isMonomoShadow) {
          this.excludedMeshes.push(obj);
          this.excludedPrevVis.push(true);
        }
      });
    }
  }

  setTargets({
    scene,
    camera,
    monomoGroupRef,
    planetGroupRef,
    cosmosGroupRef,
    isMobile = false,
  }) {
    this.sceneRef = scene;
    this.cameraRef = camera;
    this.monomoGroupRef = monomoGroupRef;
    this.planetGroupRef = planetGroupRef;
    this.cosmosGroupRef = cosmosGroupRef;
    this.isMobile = isMobile;
  }

  update(renderer, inputBuffer) {
    const scene = this.sceneRef;
    const camera = this.cameraRef;
    const monomoGroup = this.monomoGroupRef?.current;
    const planetGroup = this.planetGroupRef?.current;
    const cosmosGroup = this.cosmosGroupRef?.current;

    if (!scene || !camera || !monomoGroup || !inputBuffer) return;

    const w = Math.max(1, inputBuffer.width);
    const h = Math.max(1, inputBuffer.height);
    if (this.maskRT.width !== w || this.maskRT.height !== h) {
      this.maskRT.setSize(w, h);
    }

    const dpr = renderer.getPixelRatio();
    if (dpr !== this.lastDpr || this.isMobile !== this.lastIsMobile) {
      this.lastDpr = dpr;
      this.lastIsMobile = this.isMobile;
      const cellSizeUniform = this.uniforms.get("uCellSize");
      if (cellSizeUniform) {
        if (this.isMobile) {
          const cellW = Math.max(5, Math.round(MOBILE_CELL_WIDTH * dpr));
          const cellH = Math.max(8, Math.round(MOBILE_CELL_HEIGHT * dpr));
          cellSizeUniform.value.set(cellW, cellH);
        } else {
          cellSizeUniform.value.set(
            DESKTOP_CELL_WIDTH * dpr,
            DESKTOP_CELL_HEIGHT * dpr
          );
        }
      }
    }

    // Save renderer & scene state
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevShadowEnabled = renderer.shadowMap.enabled;
    const prevOverride = scene.overrideMaterial;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColorBackup);

    const prevMonomoVis = monomoGroup.visible;
    const prevPlanetVis = planetGroup ? planetGroup.visible : true;
    const prevCosmosVis = cosmosGroup ? cosmosGroup.visible : true;

    // Cache transparent non-depth-writing meshes on planet (halo/rings) and Monomo's
    // flat contact shadow disc once per group reference so they never pollute the
    // depth-tested silhouette mask without traversing the scene graph every frame.
    if (
      this.cachedPlanetGroup !== planetGroup ||
      this.cachedMonomoGroup !== monomoGroup
    ) {
      this.rebuildExcludedMeshes(planetGroup, monomoGroup);
    }

    const excluded = this.excludedMeshes;
    const prevVis = this.excludedPrevVis;
    for (let i = 0; i < excluded.length; i++) {
      prevVis[i] = excluded[i].visible;
      excluded[i].visible = false;
    }

    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(this.maskRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.autoClear = false;

    // Pass 1: Render planet + landmarks into depth buffer (black) so landmarks in front of Monomo occlude him
    monomoGroup.visible = false;
    if (planetGroup) planetGroup.visible = prevPlanetVis;
    if (cosmosGroup) cosmosGroup.visible = false;
    scene.overrideMaterial = this.blackOccluderMat;
    renderer.render(scene, camera);

    // Pass 2: Render Monomo solid white against the planet/landmark depth buffer
    monomoGroup.visible = prevMonomoVis;
    if (planetGroup) planetGroup.visible = false;
    scene.overrideMaterial = this.whiteMaskMat;
    renderer.render(scene, camera);

    // Restore everything cleanly
    scene.overrideMaterial = prevOverride;
    monomoGroup.visible = prevMonomoVis;
    if (planetGroup) planetGroup.visible = prevPlanetVis;
    if (cosmosGroup) cosmosGroup.visible = prevCosmosVis;
    for (let i = 0; i < excluded.length; i++) {
      excluded[i].visible = prevVis[i];
    }

    renderer.shadowMap.enabled = prevShadowEnabled;
    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(this.clearColorBackup, prevClearAlpha);
    renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    super.dispose();
    this.excludedMeshes.length = 0;
    this.excludedPrevVis.length = 0;
    this.cachedPlanetGroup = null;
    this.cachedMonomoGroup = null;
  }
}

/**
 * Applies a crisp colored GPU ASCII filter to the planet, scenery, landmarks,
 * and distant moons while leaving Monomo's depth-tested 3D silhouette untouched.
 */
function SelectiveAsciiEffect({
  monomoGroupRef,
  planetGroupRef,
  cosmosGroupRef,
  isMobile = false,
}) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const [effect] = useState(() => new SelectiveAsciiEffectImpl());
  const activeEffectRef = useRef(null);

  useEffect(() => {
    effect.setTargets({
      scene,
      camera,
      monomoGroupRef,
      planetGroupRef,
      cosmosGroupRef,
      isMobile,
    });
  }, [
    effect,
    scene,
    camera,
    monomoGroupRef,
    planetGroupRef,
    cosmosGroupRef,
    isMobile,
  ]);

  useEffect(() => {
    activeEffectRef.current = effect;
    return () => {
      activeEffectRef.current = null;
      queueMicrotask(() => {
        if (activeEffectRef.current !== effect) {
          effect.dispose();
        }
      });
    };
  }, [effect]);

  return <primitive object={effect} dispose={null} />;
}

export default memo(SelectiveAsciiEffect);
