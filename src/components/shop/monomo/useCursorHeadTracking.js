"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

import {
  useDocumentHidden,
  useMediaQuery,
  usePrefersReducedMotion,
} from "@/hooks/useBrowserState";
import { stepAntennaChainZ } from "@/lib/monomoRig";

const COARSE_POINTER_QUERY = "(pointer: coarse)";

/**
 * Tracks window pointer movement relative to a stage host element and writes
 * normalized `{ yaw, pitch }` targets into a ref without React re-renders.
 *
 * Caches the host's `DOMRect` via `ResizeObserver` + passive `scroll`/`resize`
 * invalidation so `pointermove` avoids forced synchronous layout reads, and
 * skips attaching listeners when paused, hidden, coarse-pointer, or reduced-motion.
 */
export function useCursorHeadTracking(
  hostRef,
  {
    headOffsetX = 0.5,
    headOffsetY = 0.4,
    rangeX = 400,
    rangeY = 300,
    maxYaw = 0.72,
    maxPitch = 0.44,
    paused = false,
  } = {}
) {
  const pointerTargetRef = useRef({ yaw: 0, pitch: 0 });
  const isCoarsePointer = useMediaQuery(COARSE_POINTER_QUERY);
  const isTabHidden = useDocumentHidden();
  const prefersReducedMotion = usePrefersReducedMotion();
  const disabled =
    paused || isCoarsePointer || isTabHidden || prefersReducedMotion;

  useEffect(() => {
    if (disabled) {
      pointerTargetRef.current.yaw = 0;
      pointerTargetRef.current.pitch = 0;
      return;
    }

    const el = hostRef.current;
    if (!el) return;

    let cachedRect = null;
    let rectDirty = true;

    const readRect = () => {
      const node = hostRef.current;
      if (!node) {
        cachedRect = null;
        return null;
      }
      cachedRect = node.getBoundingClientRect();
      rectDirty = false;
      return cachedRect;
    };

    const markDirty = () => {
      rectDirty = true;
    };

    readRect();

    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(markDirty);
      resizeObserver.observe(el);
    }

    const handlePointerMove = (event) => {
      const rect = rectDirty || !cachedRect ? readRect() : cachedRect;
      if (!rect || !rect.width || !rect.height) return;

      const headX = rect.left + rect.width * headOffsetX;
      const headY = rect.top + rect.height * headOffsetY;
      const dx = event.clientX - headX;
      const dy = event.clientY - headY;

      const normX = THREE.MathUtils.clamp(dx / rangeX, -1, 1);
      const normY = THREE.MathUtils.clamp(dy / rangeY, -1, 1);

      pointerTargetRef.current.yaw = normX * maxYaw;
      pointerTargetRef.current.pitch = -normY * maxPitch;
    };

    const handlePointerLeave = () => {
      pointerTargetRef.current.yaw = 0;
      pointerTargetRef.current.pitch = 0;
    };

    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    window.addEventListener("scroll", markDirty, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", markDirty, { passive: true });
    document.documentElement.addEventListener(
      "pointerleave",
      handlePointerLeave
    );

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("scroll", markDirty, true);
      window.removeEventListener("resize", markDirty);
      document.documentElement.removeEventListener(
        "pointerleave",
        handlePointerLeave
      );
    };
  }, [
    hostRef,
    headOffsetX,
    headOffsetY,
    rangeX,
    rangeY,
    maxYaw,
    maxPitch,
    disabled,
  ]);

  return pointerTargetRef;
}

/**
 * Applies damped cursor-tracking head & upper-torso quaternion rotations plus
 * spring-damped secondary Z antenna sway in-place inside `useFrame`.
 */
export function applyCursorHeadRig(
  rig,
  anim,
  scratch,
  dt,
  {
    targetYaw = 0,
    targetPitch = 0,
    lookInfluence = 1,
    lookSpeed = 8.5,
    torsoPitch = 0.25,
    torsoYaw = 0.28,
    headPitch = 0.84,
    headYaw = 0.78,
    headRoll = -0.09,
    antennaGain = 0.045,
    antennaStiffness = 38,
    antennaDamping = 6.2,
    antennaMaxBend = 0.2,
    antennaTipBoost = 0.75,
  } = {}
) {
  const lookDamp = 1 - Math.exp(-lookSpeed * dt);
  anim.yaw = THREE.MathUtils.lerp(anim.yaw, targetYaw, lookDamp);
  anim.pitch = THREE.MathUtils.lerp(anim.pitch, targetPitch, lookDamp);

  const yawVel = (anim.yaw - anim.prevYaw) / Math.max(dt, 0.016);
  anim.prevYaw = anim.yaw;

  if (lookInfluence > 0.01) {
    if (rig.torsoUpperBone) {
      scratch.euler.set(
        anim.pitch * torsoPitch * lookInfluence,
        anim.yaw * torsoYaw * lookInfluence,
        0,
        "YXZ"
      );
      scratch.quat.setFromEuler(scratch.euler);
      rig.torsoUpperBone.quaternion.multiply(scratch.quat);
    }

    if (rig.headBone) {
      scratch.euler.set(
        anim.pitch * headPitch * lookInfluence,
        anim.yaw * headYaw * lookInfluence,
        anim.yaw * headRoll * lookInfluence,
        "YXZ"
      );
      scratch.quat.setFromEuler(scratch.euler);
      rig.headBone.quaternion.multiply(scratch.quat);
    }

    if (rig.antennaBones?.length && anim.antennaSway) {
      const targetBend =
        THREE.MathUtils.clamp(
          -yawVel * antennaGain,
          -antennaMaxBend,
          antennaMaxBend
        ) * lookInfluence;
      stepAntennaChainZ(
        rig.antennaBones,
        targetBend,
        anim.antennaSway,
        dt,
        scratch,
        {
          stiffness: antennaStiffness,
          damping: antennaDamping,
          maxBend: antennaMaxBend,
          tipBoost: antennaTipBoost,
        }
      );
    }
  } else if (anim.antennaSway) {
    const settle = Math.exp(-8 * dt);
    anim.antennaSway.bend *= settle;
    anim.antennaSway.vel *= settle;
  }
}
