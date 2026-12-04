"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./AsciiClimberOverlay.module.css";

const RAMP = " .:-=+*#%@";
const COLS = 92;
const ROWS = 56;

export const CLIMB_MOVE_NAMES = [
  "deadpoint",
  "dyno",
  "backflag",
  "heelHook",
  "kneebar",
  "dropKnee",
];

/**
 * 2-bone inverse kinematics solver for natural elbow and knee bends.
 */
function solveIK(x0, y0, tx, ty, l1, l2, bendDir = 1) {
  const dx = tx - x0;
  const dy = ty - y0;
  const maxReach = Math.max(0.001, l1 + l2 - 0.01);
  const minReach = Math.abs(l1 - l2) + 0.01;
  const dist = Math.min(maxReach, Math.max(minReach, Math.hypot(dx, dy)));

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle = Math.min(
    1,
    Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))
  );
  const offset = Math.acos(cosAngle) * bendDir;
  const jx = x0 + Math.cos(baseAngle + offset) * l1;
  const jy = y0 + Math.sin(baseAngle + offset) * l1;

  return { jx, jy, ex: tx, ey: ty };
}

/**
 * Draw a shaded tapered limb/torso capsule onto the offscreen climber canvas.
 */
function drawCapsule(ctx, x1, y1, x2, y2, r1, r2, shade = 225) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const grad = ctx.createLinearGradient(
    x1 + nx * r1,
    y1 + ny * r1,
    x1 - nx * r1,
    y1 - ny * r1
  );
  grad.addColorStop(
    0,
    `rgb(${Math.round(shade * 0.6)},${Math.round(shade * 0.6)},${Math.round(shade * 0.6)})`
  );
  grad.addColorStop(0.5, `rgb(${shade},${shade},${shade})`);
  grad.addColorStop(
    1,
    `rgb(${Math.round(shade * 0.5)},${Math.round(shade * 0.5)},${Math.round(shade * 0.5)})`
  );

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.lineTo(x2 - nx * r2, y2 - ny * r2);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x1, y1, r1, 0, Math.PI * 2);
  ctx.arc(x2, y2, r2, 0, Math.PI * 2);
  ctx.fill();
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const CLIMB_MOVES = {
  // 1. Deadpoint: drop hips to load -> dynamic upward surge -> weightless latch at apex
  deadpoint: {
    speed: 0.42,
    bends: { la: -1, ra: 1, ll: -1, rl: 1 },
    poses: [
      { hipX: 46, hipY: 36, lean: -0.05, lh: [37, 22], rh: [55, 22], lf: [38, 46], rf: [54, 46] },
      { hipX: 46, hipY: 26, lean: 0.08, lh: [37, 21], rh: [56, 7], lf: [39, 44], rf: [61, 47] },
      { hipX: 47, hipY: 25, lean: 0.1, lh: [37, 21], rh: [56, 7], lf: [38, 45], rf: [62, 48] },
      { hipX: 46, hipY: 31, lean: 0.0, lh: [37, 21], rh: [56, 15], lf: [38, 45], rf: [55, 45] },
    ],
  },

  // 2. Dyno: deep coil -> airborne cut-loose double reach -> swing-in recovery
  dyno: {
    speed: 0.44,
    bends: { la: -1, ra: 1, ll: -1, rl: 1 },
    poses: [
      { hipX: 46, hipY: 40, lean: 0.0, lh: [39, 27], rh: [53, 27], lf: [39, 49], rf: [53, 49] },
      { hipX: 46, hipY: 23, lean: 0.08, lh: [39, 8], rh: [53, 8], lf: [42, 43], rf: [54, 44] },
      { hipX: 49, hipY: 24, lean: 0.25, lh: [39, 8], rh: [53, 8], lf: [54, 39], rf: [63, 40] },
      { hipX: 46, hipY: 32, lean: -0.04, lh: [39, 17], rh: [53, 17], lf: [39, 46], rf: [53, 46] },
    ],
  },

  // 3. Backflag: shift onto left foot -> cross right leg behind left -> long lateral reach
  backflag: {
    speed: 0.36,
    bends: { la: -1, ra: 1, ll: -1, rl: -1 },
    poses: [
      { hipX: 45, hipY: 32, lean: 0.0, lh: [37, 17], rh: [53, 17], lf: [41, 45], rf: [54, 45] },
      { hipX: 41, hipY: 30, lean: 0.14, lh: [37, 17], rh: [57, 16], lf: [42, 45], rf: [29, 43] },
      { hipX: 43, hipY: 28, lean: 0.28, lh: [37, 17], rh: [67, 12], lf: [42, 45], rf: [24, 42] },
      { hipX: 44, hipY: 31, lean: 0.06, lh: [37, 17], rh: [55, 16], lf: [41, 45], rf: [49, 45] },
    ],
  },

  // 4. Heel Hook: throw right heel up onto high shelf -> rock weight over heel -> high left reach
  heelHook: {
    speed: 0.35,
    bends: { la: -1, ra: 1, ll: -1, rl: -1 },
    poses: [
      { hipX: 45, hipY: 33, lean: -0.05, lh: [37, 18], rh: [54, 18], lf: [39, 46], rf: [54, 46] },
      { hipX: 49, hipY: 30, lean: 0.1, lh: [37, 18], rh: [54, 18], lf: [40, 45], rf: [65, 29] },
      { hipX: 54, hipY: 27, lean: -0.1, lh: [43, 7], rh: [54, 18], lf: [44, 43], rf: [65, 29] },
      { hipX: 48, hipY: 31, lean: -0.05, lh: [39, 15], rh: [54, 18], lf: [40, 45], rf: [57, 42] },
    ],
  },

  // 5. Kneebar: wedge right knee high into roof cam -> release hands to shake out & chalk up
  kneebar: {
    speed: 0.34,
    bends: { la: -1, ra: 1, ll: -1, rl: -1 },
    poses: [
      { hipX: 46, hipY: 32, lean: 0.04, lh: [38, 17], rh: [54, 17], lf: [38, 45], rf: [55, 42] },
      { hipX: 48, hipY: 30, lean: -0.1, lh: [38, 17], rh: [54, 17], lf: [38, 45], rf: [57, 36] },
      { hipX: 48, hipY: 31, lean: -0.18, lh: [32, 34], rh: [54, 17], lf: [38, 45], rf: [57, 36] },
      { hipX: 47, hipY: 31, lean: 0.14, lh: [38, 17], rh: [61, 35], lf: [38, 45], rf: [57, 36] },
    ],
  },

  // 6. Drop Knee: twist hip into wall with right knee rotated steeply downward -> high reach
  dropKnee: {
    speed: 0.36,
    bends: { la: -1, ra: 1, ll: -1, rl: 1 },
    poses: [
      { hipX: 46, hipY: 33, lean: 0.0, lh: [38, 17], rh: [53, 17], lf: [38, 45], rf: [57, 42] },
      { hipX: 43, hipY: 31, lean: -0.22, lh: [38, 17], rh: [53, 16], lf: [38, 45], rf: [58, 37] },
      { hipX: 42, hipY: 27, lean: -0.26, lh: [38, 17], rh: [55, 7], lf: [38, 45], rf: [58, 37] },
      { hipX: 45, hipY: 31, lean: -0.06, lh: [38, 17], rh: [53, 14], lf: [38, 45], rf: [57, 41] },
    ],
  },
};

function sampleLoop(poses, phase) {
  const n = poses.length;
  const scaled = (((phase % 1) + 1) % 1) * n;
  const i0 = Math.floor(scaled);
  const i1 = (i0 + 1) % n;
  const raw = scaled - i0;
  const f = raw * raw * (3 - 2 * raw);
  const a = poses[i0];
  const b = poses[i1];

  return {
    hipX: lerp(a.hipX, b.hipX, f),
    hipY: lerp(a.hipY, b.hipY, f),
    lean: lerp(a.lean, b.lean, f),
    lh: [lerp(a.lh[0], b.lh[0], f), lerp(a.lh[1], b.lh[1], f)],
    rh: [lerp(a.rh[0], b.rh[0], f), lerp(a.rh[1], b.rh[1], f)],
    lf: [lerp(a.lf[0], b.lf[0], f), lerp(a.lf[1], b.lf[1], f)],
    rf: [lerp(a.rf[0], b.rf[0], f), lerp(a.rf[1], b.rf[1], f)],
  };
}

/**
 * Draw the articulated climber onto the offscreen canvas and convert ONLY the
 * climber pixels into an ASCII density frame (background stays blank spaces).
 */
function renderClimberAscii(canvas, t, moveName) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "";

  const move = CLIMB_MOVES[moveName] || CLIMB_MOVES.deadpoint;
  ctx.clearRect(0, 0, COLS, ROWS);
  const p = sampleLoop(move.poses, t * move.speed);

  const torsoLen = 11.5;
  const shoulderCenterX = p.hipX + Math.sin(p.lean) * torsoLen;
  const shoulderCenterY = p.hipY - Math.cos(p.lean) * torsoLen;

  const shoulderSpread = 4.2;
  const hipSpread = 2.6;
  const cosL = Math.cos(p.lean);
  const sinL = Math.sin(p.lean);

  const lsX = shoulderCenterX - cosL * shoulderSpread;
  const lsY = shoulderCenterY - sinL * shoulderSpread;
  const rsX = shoulderCenterX + cosL * shoulderSpread;
  const rsY = shoulderCenterY + sinL * shoulderSpread;

  const lhX = p.hipX - cosL * hipSpread;
  const lhY = p.hipY - sinL * hipSpread;
  const rhX = p.hipX + cosL * hipSpread;
  const rhY = p.hipY + sinL * hipSpread;

  const leftArm = solveIK(lsX, lsY, p.lh[0], p.lh[1], 8.4, 8.2, move.bends.la);
  const rightArm = solveIK(rsX, rsY, p.rh[0], p.rh[1], 8.4, 8.2, move.bends.ra);
  const leftLeg = solveIK(lhX, lhY, p.lf[0], p.lf[1], 9.4, 9.4, move.bends.ll);
  const rightLeg = solveIK(rhX, rhY, p.rf[0], p.rf[1], 9.4, 9.4, move.bends.rl);

  // Legs
  drawCapsule(ctx, lhX, lhY, leftLeg.jx, leftLeg.jy, 2.3, 1.8, 210);
  drawCapsule(ctx, leftLeg.jx, leftLeg.jy, leftLeg.ex, leftLeg.ey, 1.7, 1.2, 200);
  drawCapsule(ctx, rhX, rhY, rightLeg.jx, rightLeg.jy, 2.3, 1.8, 225);
  drawCapsule(ctx, rightLeg.jx, rightLeg.jy, rightLeg.ex, rightLeg.ey, 1.7, 1.2, 215);

  // Torso + chalk bag at waist
  drawCapsule(ctx, p.hipX, p.hipY, shoulderCenterX, shoulderCenterY, 3.2, 4.3, 245);
  drawCapsule(ctx, p.hipX + 1.5, p.hipY + 1.2, p.hipX + 2.5, p.hipY + 4.2, 1.6, 1.4, 175);

  // Head
  const headX = shoulderCenterX + Math.sin(p.lean) * 4.2;
  const headY = shoulderCenterY - Math.cos(p.lean) * 4.2;
  drawCapsule(ctx, headX, headY - 0.6, headX, headY + 0.6, 2.7, 2.5, 255);

  // Arms
  drawCapsule(ctx, lsX, lsY, leftArm.jx, leftArm.jy, 1.8, 1.4, 220);
  drawCapsule(ctx, leftArm.jx, leftArm.jy, leftArm.ex, leftArm.ey, 1.4, 1.0, 235);
  drawCapsule(ctx, rsX, rsY, rightArm.jx, rightArm.jy, 1.8, 1.4, 230);
  drawCapsule(ctx, rightArm.jx, rightArm.jy, rightArm.ex, rightArm.ey, 1.4, 1.0, 245);

  // ASCII filter over JUST the climber pixels (transparent background -> space)
  const { data } = ctx.getImageData(0, 0, COLS, ROWS);
  const lines = [];
  for (let row = 0; row < ROWS; row++) {
    let line = "";
    for (let col = 0; col < COLS; col++) {
      const idx = (row * COLS + col) * 4;
      const alpha = data[idx + 3];
      if (alpha < 24) {
        line += " ";
      } else {
        const lum = (data[idx] * (alpha / 255)) / 255;
        const charIdx = Math.min(
          RAMP.length - 1,
          Math.max(1, Math.floor(lum * (RAMP.length - 1)))
        );
        line += RAMP[charIdx];
      }
    }
    lines.push(line);
  }
  return lines.join("\n");
}

/**
 * Animated articulated climber rendered through a pixel-to-ASCII filter over just the climber.
 */
export default function AsciiClimberOverlay({
  active = false,
  move = "deadpoint",
  color,
  className = "",
}) {
  const canvasRef = useRef(null);
  const [frame, setFrame] = useState("");

  useEffect(() => {
    if (!canvasRef.current) {
      const c = document.createElement("canvas");
      c.width = COLS;
      c.height = ROWS;
      canvasRef.current = c;
    }

    let rafId = 0;
    let lastTick = 0;
    const start = performance.now();

    if (!active) {
      rafId = requestAnimationFrame(() => {
        if (canvasRef.current) {
          setFrame(renderClimberAscii(canvasRef.current, 0, move));
        }
      });
      return () => cancelAnimationFrame(rafId);
    }

    const tick = (now) => {
      if (now - lastTick >= 42) {
        lastTick = now;
        const t = (now - start) / 1000;
        if (canvasRef.current) {
          setFrame(renderClimberAscii(canvasRef.current, t, move));
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, move]);

  return (
    <pre
      className={`${styles.climberAscii} ${className}`}
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      {frame}
    </pre>
  );
}
