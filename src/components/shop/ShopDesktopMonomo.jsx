"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

import { useDocumentHidden } from "@/hooks/useBrowserState";
import styles from "./ShopDesktopMonomo.module.css";

const MONOMO_GLB_PATH = "/models/monomo/monomo.glb";
const EYE_BLINK_UV_OFFSET_X = 0.25;
const DEFAULT_SHIRT_COLOR = "#191817";
const CONTRAST_SHORTS_COLOR = "#25272d";
const LIGHT_SHIRT_LUMA_THRESHOLD = 0.62;
const CANVAS_DPR = [1, 1.5];
const CANVAS_GL = {
  alpha: true,
  antialias: true,
  powerPreference: "high-performance",
};
const CAMERA_CONFIG = {
  position: [0, 0.02, 4.65],
  fov: 36,
  near: 0.1,
  far: 20,
};
const HEMI_ARGS = ["#eef6ff", "#1c2432", 0.76];
const KEY_LIGHT_POS = [5.5, 9, 7.5];
const RIM_LIGHT_POS = [-5.5, 3.5, -5.5];
const FRONT_FILL_POS = [0, 1.2, 6];

// Back-showcase choreography timings (seconds)
const SPIN_TO_BACK_SEC = 0.42;
const HOLD_BACK_SEC = 1.45;
const SPIN_TO_FRONT_SEC = 0.45;

// Pure outer-surface torso print-panel bounds on o-shirt (matching flat front/back
// outer shell strictly inside the sleeves, collar, shoulder top, and inner lining)
const TORSO_HALF_W = 0.122;
const TORSO_MIN_Y = 0.602;
const TORSO_MAX_Y = 0.855;
const DRAG_RADIANS_PER_PX = 0.012;

/**
 * Convert a cloned `o-shirt` geometry to non-indexed triangles and assign
 * per-triangle UVs so front/back artwork NEVER interpolates across a seam into
 * the sleeves, shoulders, collar, or sides.
 *
 * Atlas layout (512x512, flipY = true):
 * - Left half  (u in [0.06, 0.44]): front torso print
 * - Right half (u in [0.56, 0.94]): back torso print
 * - Bottom-left corner (0.015, 0.015): pure solid shirt fabric for sleeves & seams
 */
function buildIsolatedShirtGeometry(sourceGeometry, skeleton = null) {
  const geometry = sourceGeometry.index
    ? sourceGeometry.toNonIndexed()
    : sourceGeometry.clone();

  const posAttr = geometry.attributes.position;
  const normAttr = geometry.attributes.normal;
  if (!posAttr || !normAttr) return geometry;

  const skinIndexAttr = geometry.attributes.skinIndex;
  const skinWeightAttr = geometry.attributes.skinWeight;
  const armBoneIndices = new Set();
  if (skeleton?.bones) {
    skeleton.bones.forEach((bone, idx) => {
      if (/^arm\./i.test(bone.name)) {
        armBoneIndices.add(idx);
      }
    });
  }

  const isArmWeightedVertex = (vIdx) => {
    if (!skinIndexAttr || !skinWeightAttr || armBoneIndices.size === 0) {
      return false;
    }
    let armWeight = 0;
    const j0 = skinIndexAttr.getX(vIdx);
    const j1 = skinIndexAttr.getY(vIdx);
    const j2 = skinIndexAttr.getZ(vIdx);
    const j3 = skinIndexAttr.getW(vIdx);
    if (armBoneIndices.has(j0)) armWeight += skinWeightAttr.getX(vIdx);
    if (armBoneIndices.has(j1)) armWeight += skinWeightAttr.getY(vIdx);
    if (armBoneIndices.has(j2)) armWeight += skinWeightAttr.getZ(vIdx);
    if (armBoneIndices.has(j3)) armWeight += skinWeightAttr.getW(vIdx);
    return armWeight > 0.01;
  };

  const count = posAttr.count;
  const uvs = new Float32Array(count * 2);

  for (let i = 0; i < count; i += 3) {
    const touchesSleeve =
      isArmWeightedVertex(i) ||
      isArmWeightedVertex(i + 1) ||
      isArmWeightedVertex(i + 2);

    const x0 = posAttr.getX(i);
    const y0 = posAttr.getY(i);
    const z0 = posAttr.getZ(i);
    const x1 = posAttr.getX(i + 1);
    const y1 = posAttr.getY(i + 1);
    const z1 = posAttr.getZ(i + 1);
    const x2 = posAttr.getX(i + 2);
    const y2 = posAttr.getY(i + 2);
    const z2 = posAttr.getZ(i + 2);

    const avgNy =
      (normAttr.getY(i) + normAttr.getY(i + 1) + normAttr.getY(i + 2)) / 3;
    const avgNz =
      (normAttr.getZ(i) + normAttr.getZ(i + 1) + normAttr.getZ(i + 2)) / 3;
    const maxAbsX = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(x2));
    const cy = (y0 + y1 + y2) / 3;
    const cz = (z0 + z1 + z2) / 3;

    // Require position Z and normal Z to agree so the solidified inner lining
    // walls (and upward-facing shoulder tops) NEVER receive front/back prints!
    const isOuterFront = cz > 0.04 && avgNz > 0.45;
    const isOuterBack = cz < -0.04 && avgNz < -0.45;

    const inTorsoPanel =
      !touchesSleeve &&
      maxAbsX <= TORSO_HALF_W &&
      Math.abs(avgNy) <= 0.55 &&
      cy >= TORSO_MIN_Y &&
      cy <= TORSO_MAX_Y &&
      (isOuterFront || isOuterBack);

    if (inTorsoPanel) {
      const isFront = isOuterFront;
      const xs = [x0, x1, x2];
      const ys = [y0, y1, y2];

      for (let k = 0; k < 3; k++) {
        const vRaw = THREE.MathUtils.clamp(
          (ys[k] - TORSO_MIN_Y) / (TORSO_MAX_Y - TORSO_MIN_Y),
          0,
          1
        );
        const v = 0.08 + vRaw * 0.84;

        if (isFront) {
          const uRaw = THREE.MathUtils.clamp(
            (xs[k] + TORSO_HALF_W) / (TORSO_HALF_W * 2),
            0,
            1
          );
          uvs[(i + k) * 2] = 0.06 + uRaw * 0.38;
          uvs[(i + k) * 2 + 1] = v;
        } else {
          // Mirrored horizontally so back print reads left-to-right when viewed from behind
          const uRaw = THREE.MathUtils.clamp(
            (TORSO_HALF_W - xs[k]) / (TORSO_HALF_W * 2),
            0,
            1
          );
          uvs[(i + k) * 2] = 0.56 + uRaw * 0.38;
          uvs[(i + k) * 2 + 1] = v;
        }
      }
    } else {
      // Every sleeve, shoulder cap, underarm, side seam, collar & hem triangle -> pure solid fabric
      for (let k = 0; k < 3; k++) {
        uvs[(i + k) * 2] = 0.015;
        uvs[(i + k) * 2 + 1] = 0.015;
      }
    }
  }

  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.attributes.uv.needsUpdate = true;
  return geometry;
}

function loadHtmlImage(src) {
  return new Promise((resolve) => {
    if (!src || typeof window === "undefined") {
      resolve(null);
      return;
    }
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function sampleShirtFabric(img, fallbackHex = DEFAULT_SHIRT_COLOR) {
  if (!img || typeof document === "undefined") {
    return { cssColor: fallbackHex, isLight: false };
  }
  const probe = document.createElement("canvas");
  probe.width = 64;
  probe.height = 64;
  const pctx = probe.getContext("2d", { willReadFrequently: true });
  if (!pctx) {
    return { cssColor: fallbackHex, isLight: false };
  }

  pctx.drawImage(img, 0, 0, 64, 64);
  const data = pctx.getImageData(0, 0, 64, 64).data;

  // Sample lower-torso / sleeve pixels where plain blank fabric sits cleanly
  const sampleCoords = [
    [24, 48],
    [32, 48],
    [40, 48],
    [22, 38],
    [42, 38],
    [24, 52],
    [40, 52],
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let hits = 0;

  for (const [sx, sy] of sampleCoords) {
    const idx = (sy * 64 + sx) * 4;
    if (data[idx + 3] > 210) {
      rSum += data[idx];
      gSum += data[idx + 1];
      bSum += data[idx + 2];
      hits += 1;
    }
  }

  if (hits === 0) {
    return { cssColor: fallbackHex, isLight: false };
  }
  const r = Math.round(rSum / hits);
  const g = Math.round(gSum / hits);
  const b = Math.round(bSum / hits);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    cssColor: `rgb(${r}, ${g}, ${b})`,
    isLight: luma > LIGHT_SHIRT_LUMA_THRESHOLD,
  };
}

async function buildShirtAtlas(frontSrc, backSrc, fallbackHex) {
  const [frontImg, backImg] = await Promise.all([
    loadHtmlImage(frontSrc),
    backSrc && backSrc !== frontSrc ? loadHtmlImage(backSrc) : Promise.resolve(null),
  ]);
  const resolvedFront = frontImg || backImg;
  const resolvedBack = backImg || frontImg;
  if (!resolvedFront || typeof document === "undefined") return null;

  const size = 1024;
  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const { cssColor: fabricColor, isLight } = sampleShirtFabric(
    resolvedFront,
    fallbackHex
  );
  ctx.fillStyle = fabricColor;
  ctx.fillRect(0, 0, size, size);

  const drawTorsoCrop = (img, dstX, dstW, { srcTop, srcHeight, dstTop, dstHeight }) => {
    if (!img) return;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    // Crop strictly inside the shirt torso with generous solid-fabric margin around all 4 edges
    // so the mesh collar/shoulder/sleeve seams only ever sample solid fabric color (zero jaggies!)
    const sx = iw * 0.25;
    const sy = ih * srcTop;
    const sw = iw * 0.5;
    const sh = ih * srcHeight;
    const sidePad = Math.round(dstW * 0.15);
    const drawW = dstW - sidePad * 2;
    ctx.drawImage(
      img,
      sx,
      sy,
      sw,
      sh,
      dstX + sidePad,
      Math.round(size * dstTop),
      drawW,
      Math.round(size * dstHeight)
    );
  };

  // Start the front crop below the scoop collar & inside neck tag (y >= 0.24) so tags never print on Monomo's chest
  drawTorsoCrop(resolvedFront, 0, half, {
    srcTop: 0.24,
    srcHeight: 0.62,
    dstTop: 0.2,
    dstHeight: 0.66,
  });
  drawTorsoCrop(resolvedBack, half, half, {
    srcTop: 0.15,
    srcHeight: 0.66,
    dstTop: 0.16,
    dstHeight: 0.72,
  });

  // Solid fabric swatch at bottom-left corner (UV 0.015, 0.015 with flipY=true)
  ctx.fillStyle = fabricColor;
  ctx.fillRect(0, size - 48, 48, 48);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return { texture, isLight };
}

function DesktopTryOnMonomoModel({
  lookTarget,
  tryOnItem,
  isSelfHovered,
  isCartOpen,
  showcaseToken,
  dragStateRef,
  onReady,
}) {
  const { scene: sourceScene, animations } = useGLTF(MONOMO_GLB_PATH);

  const {
    modelScene,
    headBone,
    torsoUpperBone,
    antennaBones,
    clonedEyeMat,
    clonedEyeMap,
    clonedShirtMat,
    clonedShirtGeo,
    clonedShortsMat,
    defaultShortsColor,
  } = useMemo(() => {
    const cloned = cloneSkinned(sourceScene);
    let head = null;
    let torsoUpper = null;
    const foundAntenna = [];
    let eyeMat = null;
    let eyeMap = null;
    let shirtMat = null;
    let shirtGeo = null;
    let shortsMat = null;
    let shortsDefaultColor = null;

    cloned.traverse((node) => {
      if (node.isBone) {
        if (node.name === "head") head = node;
        if (node.name === "torso.upper.001") torsoUpper = node;
        const match = /^antenna[._]?(\d+)$/i.exec(node.name);
        if (match) {
          foundAntenna.push({ index: Number(match[1]), bone: node });
        }
      }

      if (node.isMesh) {
        node.castShadow = false;
        node.receiveShadow = false;

        if (node.isSkinnedMesh) {
          node.boundingBox = null;
          node.boundingSphere = null;
          node.frustumCulled = false;
        }

        if (node.name === "o-shirt" && node.geometry) {
          shirtGeo = buildIsolatedShirtGeometry(node.geometry, node.skeleton);
          node.geometry = shirtGeo;
        }

        const cloneSpecialMat = (mat) => {
          if (!mat) return mat;
          if (mat.name === "mat_eyes") {
            if (!eyeMat) {
              eyeMat = mat.clone();
              if (eyeMat.map) {
                eyeMap = eyeMat.map.clone();
                eyeMap.needsUpdate = true;
                eyeMat.map = eyeMap;
              }
            }
            return eyeMat;
          }
          if (mat.name === "mat_shirt") {
            if (!shirtMat) {
              shirtMat = mat.clone();
              shirtMat.roughness = 0.78;
            }
            return shirtMat;
          }
          if (mat.name === "mat_shorts") {
            if (!shortsMat) {
              shortsMat = mat.clone();
              shortsDefaultColor = shortsMat.color.clone();
            }
            return shortsMat;
          }
          return mat;
        };

        if (Array.isArray(node.material)) {
          node.material = node.material.map(cloneSpecialMat);
        } else if (node.material) {
          node.material = cloneSpecialMat(node.material);
        }
      }
    });

    foundAntenna.sort((a, b) => a.index - b.index);

    return {
      modelScene: cloned,
      headBone: head,
      torsoUpperBone: torsoUpper,
      antennaBones: foundAntenna.map((entry) => entry.bone),
      clonedEyeMat: eyeMat,
      clonedEyeMap: eyeMap,
      clonedShirtMat: shirtMat,
      clonedShirtGeo: shirtGeo,
      clonedShortsMat: shortsMat,
      defaultShortsColor: shortsDefaultColor,
    };
  }, [sourceScene]);

  const clips = useMemo(() => {
    const find = (name) =>
      animations?.find((c) => c.name.toLowerCase() === name) ?? null;
    return {
      idle: find("idle"),
      backShowcase: find("backshowcase"),
    };
  }, [animations]);

  const rootGroupRef = useRef(null);
  const textureCacheRef = useRef(new Map());
  const readyFramesRef = useRef(0);
  const readyNotifiedRef = useRef(false);

  const animRef = useRef({
    mixer: null,
    idleAction: null,
    backAction: null,
    headBone: null,
    torsoUpperBone: null,
    antennaBones: [],
    eyeMap: null,
    shirtMat: null,
    shortsMat: null,
    defaultShortsColor: null,
    yaw: 0,
    pitch: 0,
    prevYaw: 0,
    bendZ: 0,
    velZ: 0,
    popEnergy: 0,
    // Back-showcase & manual-drag rotation state (owned locally by model)
    showcasePhase: "idle",
    showcaseTimer: 0,
    spinAngle: 0,
    showcaseStartAngle: 0,
    manualTarget: 0,
    manualVel: 0,
    wasDragging: false,
    lastDragSeq: 0,
    lastResetToken: 0,
    backWeight: 0,
    lastShowcaseToken: 0,
    lastTriedSlug: null,
    blinkTimer: 2.1,
    blinkRemaining: 0,
  });

  const scratch = useMemo(
    () => ({
      euler: new THREE.Euler(0, 0, 0, "YXZ"),
      quat: new THREE.Quaternion(),
      antEuler: new THREE.Euler(0, 0, 0, "XYZ"),
      antQuat: new THREE.Quaternion(),
    }),
    []
  );

  const triggerBackShowcase = useCallback(() => {
    const state = animRef.current;
    if (dragStateRef?.current?.isDragging) return;
    state.popEnergy = 1;

    if (state.showcasePhase === "holdBack") {
      state.showcaseTimer = 0;
      return;
    }

    if (state.showcasePhase === "spinToFront") {
      const progress = THREE.MathUtils.clamp(state.spinAngle / Math.PI, 0, 1);
      state.showcasePhase = "spinToBack";
      state.showcaseStartAngle = 0;
      state.showcaseTimer = progress * SPIN_TO_BACK_SEC;
      return;
    }

    if (state.showcasePhase === "idle") {
      const wrapped =
        ((state.spinAngle + Math.PI) % (Math.PI * 2) + Math.PI * 2) %
          (Math.PI * 2) -
        Math.PI;
      state.spinAngle = wrapped;
      state.manualTarget = wrapped;
      state.manualVel = 0;
      state.showcaseStartAngle = wrapped;
      state.showcasePhase = "spinToBack";
      state.showcaseTimer = 0;
      if (state.backAction) {
        state.backAction.reset();
        state.backAction.play();
      }
    }
  }, [dragStateRef]);

  // Set up AnimationMixer with Idle + BackShowcase clips
  useEffect(() => {
    const state = animRef.current;
    state.headBone = headBone;
    state.torsoUpperBone = torsoUpperBone;
    state.antennaBones = antennaBones;
    state.eyeMap = clonedEyeMap;
    state.shirtMat = clonedShirtMat;
    state.shortsMat = clonedShortsMat;
    state.defaultShortsColor = defaultShortsColor;

    const mixer = new THREE.AnimationMixer(modelScene);

    const setupAction = (clip, initialWeight) => {
      if (!clip) return null;
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      action.enabled = true;
      action.setEffectiveWeight(initialWeight);
      action.play();
      return action;
    };

    const idleAction = setupAction(clips.idle, 1);
    const backAction = setupAction(clips.backShowcase, 0);
    mixer.update(0);

    state.mixer = mixer;
    state.idleAction = idleAction;
    state.backAction = backAction;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(modelScene);
      state.mixer = null;
      state.idleAction = null;
      state.backAction = null;
      state.headBone = null;
      state.torsoUpperBone = null;
      state.antennaBones = [];
      state.eyeMap = null;
      state.shirtMat = null;
      state.shortsMat = null;
      state.defaultShortsColor = null;
    };
  }, [
    modelScene,
    clips,
    headBone,
    torsoUpperBone,
    antennaBones,
    clonedEyeMap,
    clonedShirtMat,
    clonedShortsMat,
    defaultShortsColor,
  ]);

  // Swap Monomo's 3D shirt texture (and contrast shorts for light tees) & launch BackShowcase
  useEffect(() => {
    let cancelled = false;
    const state = animRef.current;
    const shirtMat = state.shirtMat;
    if (!shirtMat) return;

    const applyShortsContrast = (isLightShirt) => {
      const shortsMat = state.shortsMat;
      if (!shortsMat) return;
      if (isLightShirt) {
        shortsMat.color.set(CONTRAST_SHORTS_COLOR);
      } else if (state.defaultShortsColor) {
        shortsMat.color.copy(state.defaultShortsColor);
      }
      shortsMat.needsUpdate = true;
    };

    if (!tryOnItem) {
      state.lastTriedSlug = null;
      shirtMat.map = null;
      shirtMat.color.set(DEFAULT_SHIRT_COLOR);
      shirtMat.needsUpdate = true;
      applyShortsContrast(false);
      return;
    }

    const key = tryOnItem.slug;
    const isNewShirt = state.lastTriedSlug !== key;
    state.lastTriedSlug = key;

    const cached = textureCacheRef.current.get(key);
    if (cached) {
      shirtMat.map = cached.texture;
      shirtMat.color.set("#ffffff");
      shirtMat.needsUpdate = true;
      applyShortsContrast(cached.isLight);
      if (isNewShirt) {
        triggerBackShowcase();
      }
      return;
    }

    const frontSrc = tryOnItem.primaryImg?.shopSrc || tryOnItem.primaryImg?.src;
    const backSrc = tryOnItem.hoverImg?.shopSrc || tryOnItem.hoverImg?.src;

    buildShirtAtlas(frontSrc, backSrc, tryOnItem.blobColor).then((atlas) => {
      if (!atlas) return;
      if (cancelled) {
        atlas.texture.dispose();
        return;
      }
      textureCacheRef.current.set(key, atlas);
      if (state.shirtMat) {
        state.shirtMat.map = atlas.texture;
        state.shirtMat.color.set("#ffffff");
        state.shirtMat.needsUpdate = true;
        applyShortsContrast(atlas.isLight);
        if (isNewShirt) {
          triggerBackShowcase();
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [tryOnItem, triggerBackShowcase]);

  // Trigger back-showcase on click
  useEffect(() => {
    const state = animRef.current;
    if (showcaseToken > state.lastShowcaseToken) {
      state.lastShowcaseToken = showcaseToken;
      triggerBackShowcase();
    }
  }, [showcaseToken, triggerBackShowcase]);

  // If the cart opens while mid-showcase, smoothly spin back to front so Monomo looks up at the cart
  useEffect(() => {
    if (!isCartOpen) return;
    const state = animRef.current;
    if (state.showcasePhase === "spinToBack" || state.showcasePhase === "holdBack") {
      const progress = THREE.MathUtils.clamp(state.spinAngle / Math.PI, 0, 1);
      state.showcasePhase = "spinToFront";
      state.showcaseTimer = (1 - progress) * SPIN_TO_FRONT_SEC;
    }
  }, [isCartOpen]);

  // Dispose cloned resources & cached shirt atlas textures on unmount
  useEffect(() => {
    const cache = textureCacheRef.current;
    return () => {
      for (const entry of cache.values()) {
        entry.texture.dispose();
      }
      cache.clear();
      clonedEyeMap?.dispose();
      clonedEyeMat?.dispose();
      clonedShirtMat?.dispose();
      clonedShirtGeo?.dispose();
      clonedShortsMat?.dispose();
    };
  }, [clonedEyeMap, clonedEyeMat, clonedShirtMat, clonedShirtGeo, clonedShortsMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const anim = animRef.current;

    if (!readyNotifiedRef.current) {
      readyFramesRef.current += 1;
      if (readyFramesRef.current >= 2) {
        readyNotifiedRef.current = true;
        onReady?.();
      }
    }

    // 1. Read immutable pointer-drag input (parent) and advance local rotation/showcase physics
    const drag = dragStateRef?.current;
    const isDraggingNow = Boolean(drag?.isDragging);

    if (drag) {
      if (drag.resetToken !== anim.lastResetToken) {
        anim.lastResetToken = drag.resetToken;
        anim.showcasePhase = "idle";
        anim.showcaseTimer = 0;
        anim.manualTarget = 0;
        anim.manualVel = 0;
      }

      if (isDraggingNow && !anim.wasDragging) {
        // Grabbed Monomo: seamlessly inherit current angle (even mid-showcase)
        anim.showcasePhase = "idle";
        anim.showcaseTimer = 0;
        anim.manualTarget = anim.spinAngle;
        anim.manualVel = 0;
        anim.lastDragSeq = drag.cumAngle;
      } else if (isDraggingNow) {
        const delta = drag.cumAngle - anim.lastDragSeq;
        anim.lastDragSeq = drag.cumAngle;
        anim.manualTarget += delta;
      } else if (!isDraggingNow && anim.wasDragging) {
        // Released Monomo: inherit release angular velocity for smooth glide
        anim.manualVel = drag.releaseVelocity;
      }
      anim.wasDragging = isDraggingNow;
    }

    let targetBackWeight = 0;
    if (isDraggingNow) {
      const follow = 1 - Math.exp(-22 * dt);
      anim.spinAngle = THREE.MathUtils.lerp(anim.spinAngle, anim.manualTarget, follow);
      targetBackWeight = 0;
    } else if (anim.showcasePhase === "spinToBack") {
      anim.showcaseTimer += dt;
      const p = THREE.MathUtils.clamp(anim.showcaseTimer / SPIN_TO_BACK_SEC, 0, 1);
      const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
      const targetBack = anim.showcaseStartAngle < 0 ? -Math.PI : Math.PI;
      anim.spinAngle = THREE.MathUtils.lerp(anim.showcaseStartAngle, targetBack, ease);
      targetBackWeight = ease;
      if (p >= 1) {
        anim.showcasePhase = "holdBack";
        anim.showcaseTimer = 0;
        anim.spinAngle = Math.PI;
      }
    } else if (anim.showcasePhase === "holdBack") {
      anim.showcaseTimer += dt;
      anim.spinAngle = Math.PI;
      targetBackWeight = 1;
      if (anim.showcaseTimer >= HOLD_BACK_SEC) {
        anim.showcasePhase = "spinToFront";
        anim.showcaseTimer = 0;
      }
    } else if (anim.showcasePhase === "spinToFront") {
      anim.showcaseTimer += dt;
      const p = THREE.MathUtils.clamp(anim.showcaseTimer / SPIN_TO_FRONT_SEC, 0, 1);
      const ease = 0.5 - 0.5 * Math.cos(p * Math.PI);
      anim.spinAngle = (1 - ease) * Math.PI;
      targetBackWeight = 1 - ease;
      if (p >= 1) {
        anim.showcasePhase = "idle";
        anim.showcaseTimer = 0;
        anim.spinAngle = 0;
        anim.manualTarget = 0;
        anim.manualVel = 0;
        targetBackWeight = 0;
      }
    } else if (drag) {
      // Smooth inertia glide after releasing a manual drag (or smooth reset to 0)
      if (Math.abs(anim.manualVel) > 0.002) {
        anim.manualTarget += anim.manualVel * dt;
        anim.manualVel *= Math.exp(-5.5 * dt);
      } else {
        anim.manualVel = 0;
      }
      const follow = 1 - Math.exp(-14 * dt);
      anim.spinAngle = THREE.MathUtils.lerp(anim.spinAngle, anim.manualTarget, follow);
      if (Math.abs(anim.manualTarget - anim.spinAngle) < 0.0005 && anim.manualVel === 0) {
        anim.spinAngle = anim.manualTarget;
      }
      targetBackWeight = 0;
    } else {
      anim.spinAngle = 0;
      targetBackWeight = 0;
    }

    const weightDamp = 1 - Math.exp(-12 * dt);
    anim.backWeight = THREE.MathUtils.lerp(anim.backWeight, targetBackWeight, weightDamp);
    if (anim.backWeight < 0.002 && targetBackWeight === 0) anim.backWeight = 0;
    if (anim.backWeight > 0.998 && targetBackWeight === 1) anim.backWeight = 1;

    if (anim.mixer) {
      if (anim.idleAction) {
        anim.idleAction.setEffectiveWeight(1 - anim.backWeight);
      }
      if (anim.backAction) {
        anim.backAction.setEffectiveWeight(anim.backWeight);
      }
      anim.mixer.update(dt);
    }

    // 2. Smoothly turn head & torso toward hovered shirt or open cart drawer
    // (faded out during BackShowcase or when manually rotated to face backward)
    const isShowcasing = anim.showcasePhase !== "idle";
    const frontFacing = Math.max(0, Math.cos(anim.spinAngle));
    let targetYaw = 0;
    let targetPitch = 0;
    if (
      lookTarget &&
      (isCartOpen || !isSelfHovered) &&
      !isShowcasing &&
      !drag?.isDragging
    ) {
      targetYaw = THREE.MathUtils.clamp(lookTarget.dx * 0.44, -0.74, 0.74);
      const maxUpPitch = isCartOpen ? 0.56 : 0.46;
      targetPitch = THREE.MathUtils.clamp(
        -lookTarget.dy * (isCartOpen ? 0.42 : 0.36),
        -0.4,
        maxUpPitch
      );
    }

    const lookDamp = 1 - Math.exp(-8.5 * dt);
    anim.yaw = THREE.MathUtils.lerp(anim.yaw, targetYaw, lookDamp);
    anim.pitch = THREE.MathUtils.lerp(anim.pitch, targetPitch, lookDamp);

    const lookInfluence = (1 - anim.backWeight) * frontFacing;
    if (lookInfluence > 0.01) {
      if (anim.torsoUpperBone) {
        scratch.euler.set(
          anim.pitch * 0.28 * lookInfluence,
          anim.yaw * 0.32 * lookInfluence,
          0,
          "YXZ"
        );
        scratch.quat.setFromEuler(scratch.euler);
        anim.torsoUpperBone.quaternion.multiply(scratch.quat);
      }

      if (anim.headBone) {
        scratch.euler.set(
          anim.pitch * 0.82 * lookInfluence,
          anim.yaw * 0.74 * lookInfluence,
          -anim.yaw * 0.1 * lookInfluence,
          "YXZ"
        );
        scratch.quat.setFromEuler(scratch.euler);
        anim.headBone.quaternion.multiply(scratch.quat);
      }
    }

    // 3. Spring-damped secondary antenna sway driven by head-turn inertia
    const yawVel = (anim.yaw - anim.prevYaw) / Math.max(dt, 0.016);
    anim.prevYaw = anim.yaw;
    const impulseZ = THREE.MathUtils.clamp(-yawVel * 0.08, -0.6, 0.6);
    anim.velZ += ((impulseZ - anim.bendZ) * 32 - anim.velZ * 5.2) * dt;
    anim.bendZ = THREE.MathUtils.clamp(anim.bendZ + anim.velZ * dt, -0.45, 0.45);

    if (anim.antennaBones.length > 0 && lookInfluence > 0.01) {
      for (let i = 0; i < anim.antennaBones.length; i++) {
        const weight = (0.03 + (i / anim.antennaBones.length) * 0.07) * lookInfluence;
        scratch.antEuler.set(0, 0, anim.bendZ * weight * 1.4);
        scratch.antQuat.setFromEuler(scratch.antEuler);
        anim.antennaBones[i].quaternion.multiply(scratch.antQuat);
      }
    }

    // 4. Tactile pop bounce + smooth 180° turntable rotation
    if (anim.popEnergy > 0.001) {
      anim.popEnergy *= Math.exp(-8 * dt);
    } else {
      anim.popEnergy = 0;
    }

    if (rootGroupRef.current) {
      const pop = Math.sin(anim.popEnergy * Math.PI) * 0.045;
      rootGroupRef.current.position.y = -1.04 + pop * 1.1;
      rootGroupRef.current.scale.set(1 - pop * 0.3, 1 + pop * 0.55, 1 - pop * 0.3);
      rootGroupRef.current.rotation.y = anim.spinAngle;
    }

    // 5. Periodic natural eye blink
    const eyeMap = anim.eyeMap;
    if (eyeMap) {
      if (anim.blinkRemaining > 0) {
        anim.blinkRemaining -= dt;
        if (anim.blinkRemaining <= 0) {
          eyeMap.offset.x = 0;
        }
      } else {
        anim.blinkTimer -= dt;
        if (anim.blinkTimer <= 0) {
          anim.blinkRemaining = 0.13;
          anim.blinkTimer = 2.6 + (Math.sin(t * 11.7) * 0.5 + 0.5) * 2.8;
          eyeMap.offset.x = EYE_BLINK_UV_OFFSET_X;
        }
      }
    }
  });

  return (
    <group ref={rootGroupRef} position={[0, -1.04, 0]}>
      <primitive object={modelScene} />
    </group>
  );
}

/**
 * Desktop /shop interactive Monomo standing in an empty grid cell:
 * - Smoothly turns his head & torso to look directly at whichever shirt is hovered.
 * - Live-swaps his 3D shirt mesh with isolated chest/back prints and solid sleeves.
 * - Spins 180° on shirt change and on click to show off the back design (arms up,
 *   right foot kicked out, head glancing back over his shoulder) before spinning back.
 */
export default function ShopDesktopMonomo({
  lookTarget = null,
  tryOnItem = null,
  accentColor = "#9cc8ff",
  isCartOpen = false,
  interactiveRotate = false,
  paused = false,
  onReady,
}) {
  const isTabHidden = useDocumentHidden();
  const [isSelfHovered, setIsSelfHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showcaseToken, setShowcaseToken] = useState(0);

  const dragStateRef = useRef({
    isDragging: false,
    pointerId: null,
    lastX: 0,
    lastTime: 0,
    cumAngle: 0,
    liveVelocity: 0,
    releaseVelocity: 0,
    resetToken: 0,
  });

  const handleClick = useCallback(() => {
    if (interactiveRotate) return;
    setShowcaseToken((n) => n + 1);
  }, [interactiveRotate]);

  const handlePointerDown = useCallback(
    (event) => {
      if (!interactiveRotate || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const drag = dragStateRef.current;
      drag.isDragging = true;
      drag.pointerId = event.pointerId;
      drag.lastX = event.clientX;
      drag.lastTime = performance.now();
      drag.liveVelocity = 0;
      drag.releaseVelocity = 0;
      setIsDragging(true);
    },
    [interactiveRotate]
  );

  const handlePointerMove = useCallback(
    (event) => {
      const drag = dragStateRef.current;
      if (!interactiveRotate || !drag.isDragging || drag.pointerId !== event.pointerId) {
        return;
      }
      const now = performance.now();
      const dx = event.clientX - drag.lastX;
      const dt = Math.max(0.008, (now - drag.lastTime) / 1000);
      drag.lastX = event.clientX;
      drag.lastTime = now;

      const deltaAngle = dx * DRAG_RADIANS_PER_PX;
      drag.cumAngle += deltaAngle;
      const instVel = THREE.MathUtils.clamp(deltaAngle / dt, -14, 14);
      drag.liveVelocity = drag.liveVelocity * 0.45 + instVel * 0.55;
    },
    [interactiveRotate]
  );

  const endDrag = useCallback((event) => {
    const drag = dragStateRef.current;
    if (!drag.isDragging || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drag.releaseVelocity =
      performance.now() - drag.lastTime > 80 ? 0 : drag.liveVelocity;
    drag.isDragging = false;
    drag.pointerId = null;
    setIsDragging(false);
  }, []);

  const handleDoubleClick = useCallback(() => {
    if (!interactiveRotate) return;
    dragStateRef.current.resetToken += 1;
  }, [interactiveRotate]);

  const shouldAnimate = !isTabHidden && !paused;
  const stageClassName = [
    styles.stage,
    interactiveRotate ? styles.stageDraggable : "",
    isDragging ? styles.stageDragging : "",
  ]
    .filter(Boolean)
    .join(" ");

  const label = interactiveRotate
    ? tryOnItem
      ? `Monomo wearing ${tryOnItem.title} — drag to rotate`
      : "Monomo — drag to rotate"
    : tryOnItem
      ? `Monomo wearing ${tryOnItem.title} — click to see back`
      : "Monomo — click to show off";

  const content = (
    <Canvas
      className={styles.canvas}
      dpr={CANVAS_DPR}
      frameloop={shouldAnimate ? "always" : "demand"}
      gl={CANVAS_GL}
      camera={CAMERA_CONFIG}
    >
      <Suspense fallback={null}>
        <ambientLight intensity={0.54} />
        <hemisphereLight args={HEMI_ARGS} />
        <directionalLight
          position={KEY_LIGHT_POS}
          intensity={1.9}
          color="#fff7e6"
        />
        <directionalLight
          position={FRONT_FILL_POS}
          intensity={0.42}
          color="#ffffff"
        />
        <directionalLight
          position={RIM_LIGHT_POS}
          intensity={0.95}
          color={accentColor}
        />
        <DesktopTryOnMonomoModel
          lookTarget={lookTarget}
          tryOnItem={tryOnItem}
          isSelfHovered={isSelfHovered}
          isCartOpen={isCartOpen}
          showcaseToken={showcaseToken}
          dragStateRef={interactiveRotate ? dragStateRef : null}
          onReady={onReady}
        />
      </Suspense>
    </Canvas>
  );

  if (interactiveRotate) {
    return (
      <div
        role="img"
        className={stageClassName}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={handleDoubleClick}
        onMouseEnter={() => setIsSelfHovered(true)}
        onMouseLeave={() => setIsSelfHovered(false)}
        aria-label={label}
        title={tryOnItem ? `wearing ${tryOnItem.title} — drag to rotate` : "drag to rotate"}
      >
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={stageClassName}
      onClick={handleClick}
      onMouseEnter={() => setIsSelfHovered(true)}
      onMouseLeave={() => setIsSelfHovered(false)}
      aria-label={label}
      title={
        tryOnItem
          ? `wearing ${tryOnItem.title} — click to see back`
          : "click to spin"
      }
    >
      {content}
    </button>
  );
}

useGLTF.preload(MONOMO_GLB_PATH);
