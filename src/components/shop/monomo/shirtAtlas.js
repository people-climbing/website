"use client";

import * as THREE from "three";

export const DEFAULT_SHIRT_COLOR = "#191817";
export const LIGHT_SHIRT_LUMA_THRESHOLD = 0.62;

const DEFAULT_ATLAS_SIZE = 512;
const MAX_ATLAS_CACHE_SIZE = 12;

// Pure outer-surface torso print-panel bounds on o-shirt (matching flat front/back
// outer shell strictly inside the sleeves, collar, shoulder top, and inner lining)
const TORSO_HALF_W = 0.122;
const TORSO_MIN_Y = 0.602;
const TORSO_MAX_Y = 0.855;

const atlasCache = new Map();
const inFlightBuilds = new Map();

function buildCacheKey(frontSrc, backSrc, fallbackHex) {
  return `${frontSrc || ""}|${backSrc || ""}|${fallbackHex || DEFAULT_SHIRT_COLOR}`;
}

function touchCacheEntry(key, entry) {
  atlasCache.delete(key);
  atlasCache.set(key, entry);
  return entry;
}

function storeCacheEntry(key, entry) {
  if (atlasCache.has(key)) {
    const existing = atlasCache.get(key);
    if (existing !== entry) {
      entry.texture?.dispose();
    }
    return touchCacheEntry(key, existing);
  }

  while (atlasCache.size >= MAX_ATLAS_CACHE_SIZE) {
    const oldestKey = atlasCache.keys().next().value;
    const evicted = atlasCache.get(oldestKey);
    atlasCache.delete(oldestKey);
    evicted?.texture?.dispose();
  }

  atlasCache.set(key, entry);
  return entry;
}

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
export function buildIsolatedShirtGeometry(sourceGeometry, skeleton = null) {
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

export function sampleShirtFabric(img, fallbackHex = DEFAULT_SHIRT_COLOR) {
  if (!img || typeof document === "undefined") {
    return { cssColor: fallbackHex, fabricLuma: 0, isLight: false };
  }
  const probe = document.createElement("canvas");
  probe.width = 64;
  probe.height = 64;
  const pctx = probe.getContext("2d", { willReadFrequently: true });
  if (!pctx) {
    return { cssColor: fallbackHex, fabricLuma: 0, isLight: false };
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
    return { cssColor: fallbackHex, fabricLuma: 0, isLight: false };
  }
  const r = Math.round(rSum / hits);
  const g = Math.round(gSum / hits);
  const b = Math.round(bSum / hits);
  const fabricLuma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    cssColor: `rgb(${r}, ${g}, ${b})`,
    fabricLuma,
    isLight: fabricLuma > LIGHT_SHIRT_LUMA_THRESHOLD,
  };
}

async function buildShirtAtlas(
  frontSrc,
  backSrc,
  fallbackHex = DEFAULT_SHIRT_COLOR,
  size = DEFAULT_ATLAS_SIZE
) {
  const [frontImg, backImg] = await Promise.all([
    loadHtmlImage(frontSrc),
    backSrc && backSrc !== frontSrc
      ? loadHtmlImage(backSrc)
      : Promise.resolve(null),
  ]);
  const resolvedFront = frontImg || backImg;
  const resolvedBack = backImg || frontImg;
  if (!resolvedFront || typeof document === "undefined") return null;

  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const { cssColor: fabricColor, fabricLuma, isLight } = sampleShirtFabric(
    resolvedFront,
    fallbackHex
  );
  ctx.fillStyle = fabricColor;
  ctx.fillRect(0, 0, size, size);

  const drawTorsoCrop = (
    img,
    dstX,
    dstW,
    { srcTop, srcHeight, dstTop, dstHeight }
  ) => {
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
  const swatchSize = Math.max(16, Math.round(size * 0.05));
  ctx.fillStyle = fabricColor;
  ctx.fillRect(0, size - swatchSize, swatchSize, swatchSize);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return { texture, fabricLuma, isLight };
}

/**
 * Synchronous lookup into the module-level bounded shirt atlas cache.
 */
export function getCachedShirtAtlas(frontSrc, backSrc, fallbackHex) {
  const key = buildCacheKey(frontSrc, backSrc, fallbackHex);
  if (!atlasCache.has(key)) return null;
  return touchCacheEntry(key, atlasCache.get(key));
}

/**
 * Returns a cached `{ texture, fabricLuma, isLight }` shirt atlas or builds one
 * with in-flight promise deduplication and bounded LRU eviction (max 12 entries).
 * Callers must NOT dispose returned textures on unmount; cache owns their lifetime.
 */
export function getOrBuildShirtAtlas(
  frontSrc,
  backSrc,
  fallbackHex = DEFAULT_SHIRT_COLOR
) {
  const key = buildCacheKey(frontSrc, backSrc, fallbackHex);
  if (atlasCache.has(key)) {
    return Promise.resolve(touchCacheEntry(key, atlasCache.get(key)));
  }
  if (inFlightBuilds.has(key)) {
    return inFlightBuilds.get(key);
  }

  const promise = buildShirtAtlas(frontSrc, backSrc, fallbackHex, DEFAULT_ATLAS_SIZE)
    .then((result) => {
      if (!result) return null;
      return storeCacheEntry(key, result);
    })
    .finally(() => {
      inFlightBuilds.delete(key);
    });

  inFlightBuilds.set(key, promise);
  return promise;
}

/**
 * Applies a baked shirt atlas (or resets to default dark shirt) onto a cloned
 * Monomo rig's shirt & shorts materials.
 */
export function applyShirtAtlasToRig(
  rig,
  atlas,
  contrastShortsColor = "#25272d"
) {
  const { shirtMat, shortsMat, defaultShortsColor } = rig || {};
  if (!shirtMat) return false;

  if (atlas) {
    shirtMat.map = atlas.texture;
    shirtMat.color.set("#ffffff");
  } else {
    shirtMat.map = null;
    shirtMat.color.set(DEFAULT_SHIRT_COLOR);
  }
  shirtMat.needsUpdate = true;

  if (shortsMat) {
    if (atlas?.isLight) {
      shortsMat.color.set(contrastShortsColor);
    } else if (defaultShortsColor) {
      shortsMat.color.copy(defaultShortsColor);
    }
    shortsMat.needsUpdate = true;
  }

  return true;
}
