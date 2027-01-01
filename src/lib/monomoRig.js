"use client";

import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

export const MONOMO_GLB_PATH = "/models/monomo/monomo.glb";
// In mono-eyes.psd, open eye sits at u=0.125 and blink arc sits at u=0.375 (+0.25 U)
export const EYE_BLINK_UV_OFFSET_X = 0.25;

/**
 * Disposes GPU boneTexture DataTextures created by SkeletonUtils.clone().
 * R3F does not auto-dispose cloned `<primitive>` hierarchies on unmount.
 */
export function disposeClonedSkeletons(scene) {
  if (!scene) return;
  const seen = new Set();
  scene.traverse((node) => {
    if (node.isSkinnedMesh && node.skeleton && !seen.has(node.skeleton)) {
      seen.add(node.skeleton);
      node.skeleton.dispose();
    }
  });
}

/**
 * Clones a GLTF scene with SkeletonUtils, configures shadows, and disables
 * frustum culling on SkinnedMeshes so animations never pop out at view edges.
 */
export function clonePreparedGltf(
  sourceScene,
  { castShadow = false, receiveShadow = false } = {}
) {
  const cloned = cloneSkinned(sourceScene);
  cloned.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = castShadow;
    node.receiveShadow = receiveShadow;
    if (node.isSkinnedMesh) {
      node.boundingBox = null;
      node.boundingSphere = null;
      node.frustumCulled = false;
    }
  });
  return cloned;
}

/**
 * Case-insensitive lookup for the first matching AnimationClip by name.
 */
export function findClip(animations, ...names) {
  if (!animations?.length) return null;
  for (const name of names) {
    const lower = name.toLowerCase();
    const match = animations.find((clip) => clip.name.toLowerCase() === lower);
    if (match) return match;
  }
  return null;
}

/**
 * Clones Monomo's skinned GLB hierarchy, extracts its rig bones (head, upper
 * torso, sorted antenna chain), clones `mat_eyes` + its texture for isolated
 * blinking, and optionally clones `mat_shirt` / `mat_shorts` (with optional
 * shirt geometry transformation). Returns a `dispose()` helper that cleans up
 * all cloned GPU resources including cloned skeletons.
 */
export function cloneMonomoRig(
  sourceScene,
  {
    castShadow = false,
    receiveShadow = false,
    cloneShirt = false,
    cloneShorts = false,
    transformShirtGeometry = null,
  } = {}
) {
  const cloned = clonePreparedGltf(sourceScene, { castShadow, receiveShadow });
  const foundAntenna = [];
  let headBone = null;
  let torsoUpperBone = null;
  let eyeMat = null;
  let eyeMap = null;
  let shirtMat = null;
  let shirtGeo = null;
  let shortsMat = null;
  let defaultShortsColor = null;

  const replaceMaterial = (mat) => {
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
    if (cloneShirt && mat.name === "mat_shirt") {
      if (!shirtMat) {
        shirtMat = mat.clone();
        shirtMat.color.set("#ffffff");
        shirtMat.roughness = 0.85;
        shirtMat.metalness = 0;
        shirtMat.needsUpdate = true;
      }
      return shirtMat;
    }
    if (cloneShorts && mat.name === "mat_shorts") {
      if (!shortsMat) {
        shortsMat = mat.clone();
        defaultShortsColor = shortsMat.color.clone();
      }
      return shortsMat;
    }
    return mat;
  };

  cloned.traverse((node) => {
    if (node.isBone) {
      const lower = node.name.toLowerCase();
      if (lower === "head") {
        headBone = node;
      } else if (lower === "torso.upper.001") {
        torsoUpperBone = node;
      } else {
        const match = /^antenna[._]?(\d+)$/i.exec(node.name);
        if (match) {
          foundAntenna.push({ index: Number(match[1]), bone: node });
        }
      }
    }

    if (!node.isMesh) return;

    let hasShirtMat = false;
    if (Array.isArray(node.material)) {
      hasShirtMat = node.material.some((m) => m?.name === "mat_shirt");
      node.material = node.material.map(replaceMaterial);
    } else if (node.material) {
      hasShirtMat = node.material.name === "mat_shirt";
      node.material = replaceMaterial(node.material);
    }

    if (
      cloneShirt &&
      hasShirtMat &&
      transformShirtGeometry &&
      !shirtGeo &&
      node.geometry
    ) {
      const nextGeo = transformShirtGeometry(node.geometry);
      if (nextGeo) {
        shirtGeo = nextGeo;
        node.geometry = nextGeo;
      }
    }
  });

  foundAntenna.sort((a, b) => a.index - b.index);

  const dispose = () => {
    eyeMap?.dispose();
    eyeMat?.dispose();
    shirtMat?.dispose();
    shirtGeo?.dispose();
    shortsMat?.dispose();
    disposeClonedSkeletons(cloned);
  };

  return {
    modelScene: cloned,
    headBone,
    torsoUpperBone,
    antennaBones: foundAntenna.map((entry) => entry.bone),
    eyeMat,
    eyeMap,
    shirtMat,
    shirtGeo,
    shortsMat,
    defaultShortsColor,
    dispose,
  };
}

/**
 * Advances Monomo's periodic eye-blink UV offset in-place inside `useFrame`.
 */
export function stepEyeBlink(eyeMap, blinkState, dt, elapsedTime) {
  if (!eyeMap) return;
  if (blinkState.remaining > 0) {
    blinkState.remaining -= dt;
    if (blinkState.remaining <= 0) {
      eyeMap.offset.x = 0;
    }
    return;
  }
  blinkState.timer -= dt;
  if (blinkState.timer <= 0) {
    blinkState.remaining = 0.13;
    blinkState.timer = 2.8 + (Math.sin(elapsedTime * 11.3) * 0.5 + 0.5) * 2.6;
    eyeMap.offset.x = EYE_BLINK_UV_OFFSET_X;
  }
}

/**
 * Advances a 1-axis (Z) spring-damped sway along Monomo's antenna bone chain.
 */
export function stepAntennaChainZ(
  antennaBones,
  targetBend,
  swayState,
  dt,
  scratch,
  { stiffness = 60, damping = 10, maxBend = 0.18, tipBoost = 0.55 } = {}
) {
  if (!antennaBones.length) return;
  const springAccel =
    (targetBend - swayState.bend) * stiffness - swayState.vel * damping;
  swayState.vel += springAccel * dt;
  swayState.bend = THREE.MathUtils.clamp(
    swayState.bend + swayState.vel * dt,
    -maxBend,
    maxBend
  );

  const count = antennaBones.length;
  for (let i = 0; i < count; i++) {
    const frac = (i + 1) / count;
    const weight = (1 + frac * tipBoost) / count;
    scratch.euler.set(0, 0, swayState.bend * weight, "YXZ");
    scratch.quat.setFromEuler(scratch.euler);
    antennaBones[i].quaternion.multiply(scratch.quat);
  }
}

useGLTF.preload(MONOMO_GLB_PATH);
