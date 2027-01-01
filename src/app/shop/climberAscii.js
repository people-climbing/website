const RAMP = " .lLpP";
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
const HOLD_COLS = 44;
const HOLD_ROWS = 24;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function rotate(x, y, rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [x * c - y * s, x * s + y * c];
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp(
    (pax * bax + pay * bay) / (bax * bax + bay * bay || 1),
    0,
    1
  );
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdRoundBox(px, py, bx, by, r = 0.08) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function sdPolygon(px, py, pts) {
  let d = Infinity;
  let inside = false;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[j];
    const dist = sdSegment(px, py, ax, ay, bx, by);
    if (dist < d) d = dist;
    const intersect =
      ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax;
    if (intersect) inside = !inside;
  }
  return inside ? -d : d;
}

function smin(a, b, k = 0.12) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

const boundsCache = new WeakMap();

function computeHoldBounds(rawFn) {
  const cached = boundsCache.get(rawFn);
  if (cached) return cached;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let y = -1.3; y <= 1.3; y += 0.06) {
    for (let x = -1.3; x <= 1.3; x += 0.06) {
      if (rawFn(x, y) > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const bw = Math.max(0.1, maxX - minX);
  const bh = Math.max(0.1, maxY - minY);
  const scale = Math.min(1.62 / bw, 1.54 / bh);
  const bounds = [cx, cy, scale, (maxX - cx) * scale, (maxY - cy) * scale];
  boundsCache.set(rawFn, bounds);
  return bounds;
}

/**
 * Render a 3D-shaded resin climbing hold into an ASCII string, automatically
 * centering and uniformly scaling every hold to the exact same visual footprint.
 */
function renderHoldAscii(rawFn, rawHoles = [[0, 0, 0.09]], precomputedBounds = null) {
  const [cx, cy, scale, halfW, halfH] =
    precomputedBounds || computeHoldBounds(rawFn);

  const invScale = 1 / scale;
  const padX = halfW + 0.08 * scale;
  const padY = halfH + 0.08 * scale;
  const fn = (x, y) => rawFn(x * invScale + cx, y * invScale + cy);
  const holes = rawHoles.map(([hx, hy, hr]) => [
    (hx - cx) * scale,
    (hy - cy) * scale,
    hr * scale,
  ]);

  const lines = [];
  for (let r = 0; r < HOLD_ROWS; r++) {
    const y = ((r / (HOLD_ROWS - 1)) * 2 - 1) * 0.9;
    if (Math.abs(y) > padY) {
      lines.push(" ".repeat(HOLD_COLS));
      continue;
    }
    let line = "";
    for (let c = 0; c < HOLD_COLS; c++) {
      const x = ((c / (HOLD_COLS - 1)) * 2 - 1) * 0.96;
      if (Math.abs(x) > padX) {
        line += " ";
        continue;
      }
      const h0 = fn(x, y);
      if (h0 <= 0) {
        line += " ";
        continue;
      }

      let inSocket = false;
      for (const [hx, hy, hr] of holes) {
        const hd = Math.hypot(x - hx, y - hy);
        if (hd < hr * 0.48) {
          line += " ";
          inSocket = true;
          break;
        }
        if (hd < hr) {
          line += ".";
          inSocket = true;
          break;
        }
      }
      if (inSocket) continue;

      const eps = 0.03;
      const hx = fn(x + eps, y) - fn(x - eps, y);
      const hy = fn(x, y + eps) - fn(x, y - eps);
      const nz = 0.22;
      const len = Math.hypot(-hx, -hy, nz) || 1;
      const light = clamp(
        (-hx / len) * -0.58 + (-hy / len) * -0.68 + (nz / len) * 0.44,
        0,
        1
      );
      const shade = clamp(0.26 + light * 0.74, 0.22, 1);
      const dither = (BAYER_4X4[r & 3][c & 3] / 15 - 0.5) * 0.28;
      const mixed = clamp(0.12 + shade * 0.88 + dither, 0.08, 1);
      const idx = Math.min(
        RAMP.length - 1,
        Math.max(1, Math.round(mixed * (RAMP.length - 1)))
      );
      line += RAMP[idx];
    }
    lines.push(line);
  }
  return lines.join("\n");
}

/**
 * 16 MoonBoard 2016 hold definitions modeled directly from the 2016 setup chart
 * (D10, H14, F15, G13, I5, I15, C7, G4, B18, G11, H9, D8, C18, J8, I16, J16),
 * rendered lazily on demand so initial page load never blocks the main thread.
 */
const HOLD_DEFS = [
  // D10 (Original School Holds, NW) — hooked triangular beak with concave underside arch & tail
  [
    (x, y) => {
      const dTri =
        sdPolygon(x, y, [
          [-0.58, 0.06],
          [0.06, -0.56],
          [0.46, 0.14],
        ]) - 0.08;
      const dTail = sdSegment(x, y, 0.22, 0.02, 0.58, 0.56) - 0.13;
      let d = smin(dTri, dTail, 0.12);
      const scoop = 0.46 - Math.hypot((x + 0.04) * 1.05, (y - 0.54) * 1.05);
      d = Math.max(d, scoop);
      return d >= 0 ? 0 : Math.sqrt(-d) * 1.15;
    },
    [[-0.02, -0.14, 0.09]],
  ],

  // H14 (Original School Holds, W) — rounded asymmetric peak block with flat horizontal bottom
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.44, 0.46],
          [-0.48, -0.05],
          [-0.22, -0.56],
          [0.12, -0.44],
          [0.52, 0.16],
          [0.48, 0.46],
        ]) - 0.09;
      if (d >= 0) return 0;
      const lip = y > 0.26 ? 0.72 : 1.15;
      return Math.sqrt(-d) * lip;
    },
    [[-0.04, 0.02, 0.1]],
  ],

  // F15 (Original School Holds) — flat-top axe-wedge pointing left and down-right
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.64, -0.34],
          [0.44, -0.36],
          [0.48, 0.04],
          [0.14, 0.54],
          [-0.14, 0.16],
        ]) - 0.07;
      if (d >= 0) return 0;
      const bevel = y < -0.1 ? 1.25 : 0.92;
      return Math.sqrt(-d) * bevel;
    },
    [[0.14, -0.08, 0.1]],
  ],

  // G13 (Hold Set A, N) — broad top-arched fan / quarter-moon sloper with left screw dimple
  [
    (x, y) => {
      const [rx, ry] = rotate(x, y, -0.14);
      const dx = rx + 0.04;
      const dy = ry - 0.52;
      const dArc = Math.hypot(dx * 0.92, dy * 1.0) - 0.96;
      const dLeft = dx * -0.72 + dy * 0.69 - 0.04;
      const dRight = dx * 0.7 + dy * 0.71 - 0.04;
      const d = Math.max(dArc, dLeft, dRight) - 0.06;
      if (d >= 0) return 0;
      const facet = rx > 0.04 ? 1.2 : 0.84;
      return Math.sqrt(-d) * facet;
    },
    [
      [0.04, 0.04, 0.095],
      [-0.46, -0.14, 0.055],
    ],
  ],

  // I5 (Original School Holds) — chunky flat-top keystone trapezoid block
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.58, -0.44],
          [0.58, -0.44],
          [0.44, 0.48],
          [-0.44, 0.48],
        ]) - 0.09;
      if (d >= 0) return 0;
      const dish =
        Math.exp(-((x * 1.2) ** 2 / 0.25 + (y + 0.12) ** 2 / 0.06)) * 0.22;
      return Math.max(0.05, Math.sqrt(-d) * 1.12 - dish);
    },
    [[0.0, 0.0, 0.1]],
  ],

  // I15 (Hold Set B) — sharp tilted right-triangle dorsal-fin pinch
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.58, 0.36],
          [0.36, -0.58],
          [0.54, 0.44],
        ]) - 0.09;
      if (d >= 0) return 0;
      const ridge = x > 0.1 ? 1.22 : 0.88;
      return Math.sqrt(-d) * ridge;
    },
    [[0.16, 0.08, 0.1]],
  ],

  // C7 (Original School Holds) — upright vertical rounded-rectangle bar pinch
  [
    (x, y) => {
      const d = sdRoundBox(x, y, 0.34, 0.68, 0.14);
      if (d >= 0) return 0;
      const bevel = x < 0.05 ? 1.18 : 0.86;
      return Math.sqrt(-d) * bevel;
    },
    [[0.0, 0.02, 0.095]],
  ],

  // G4 (Hold Set B) — 90-degree top-left quarter-circle sector wedge with stepped outer bevel
  [
    (x, y) => {
      const dx = x + 0.46;
      const dy = y + 0.46;
      const dArc = Math.hypot(dx * 0.96, dy * 1.0) - 1.02;
      const dLeft = -dx;
      const dTop = -dy;
      const d = Math.max(dArc, dLeft, dTop) - 0.08;
      if (d >= 0) return 0;
      const lip = -dArc < 0.22 ? 0.78 : 1.18;
      return Math.sqrt(-d) * lip;
    },
    [[-0.08, -0.08, 0.1]],
  ],

  // B18 (Hold Set A, SE) — tilted oval finish jug with deep upper-left bucket opening
  [
    (x, y) => {
      const [rx, ry] = rotate(x, y, 0.72);
      const d = sdRoundBox(rx, ry, 0.46, 0.76, 0.44);
      if (d >= 0) return 0;
      const pocketDist = Math.hypot(rx * 1.16, (ry + 0.3) * 1.02);
      if (pocketDist < 0.26) return 0;
      const rimBevel =
        pocketDist < 0.36 ? (pocketDist - 0.26) / 0.1 : 1;
      return Math.sqrt(-d) * (0.45 + 0.65 * rimBevel);
    },
    [[0.18, 0.22, 0.095]],
  ],

  // G11 (Original School Holds) — sharp right-pointing wedge triangle with vertical left side
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.42, -0.56],
          [0.48, -0.1],
          [-0.24, 0.58],
        ]) - 0.08;
      if (d >= 0) return 0;
      const bevel = x < -0.1 ? 1.2 : 0.92;
      return Math.sqrt(-d) * bevel;
    },
    [[-0.1, 0.02, 0.095]],
  ],

  // H9 (Original School Holds) — rounded block with concave C-notch scooped out of left side
  [
    (x, y) => {
      const dBox = sdRoundBox(x, y, 0.54, 0.48, 0.26);
      const notch = 0.32 - Math.hypot((x + 0.62) * 1.05, (y - 0.02) * 0.92);
      const d = Math.max(dBox, notch);
      if (d >= 0) return 0;
      return Math.sqrt(-d) * 1.15;
    },
    [[0.04, 0.0, 0.1]],
  ],

  // D8 (Original School Holds) — slender vertical asymmetric crystal/leaf crimp
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [0.02, -0.62],
          [0.32, -0.22],
          [0.36, 0.18],
          [-0.02, 0.6],
          [-0.36, 0.14],
          [-0.12, -0.18],
        ]) - 0.07;
      if (d >= 0) return 0;
      const facet = x > 0.0 ? 1.18 : 0.88;
      return Math.sqrt(-d) * facet;
    },
    [[0.04, 0.02, 0.085]],
  ],

  // C18 (Original School Holds) — swooping upturned right wing tip & chunky left heel
  [
    (x, y) => {
      const dBody =
        sdPolygon(x, y, [
          [-0.64, -0.22],
          [0.24, -0.2],
          [-0.34, 0.44],
        ]) - 0.09;
      const dWing = sdSegment(x, y, 0.12, -0.14, 0.72, -0.34) - 0.11;
      const d = smin(dBody, dWing, 0.14);
      if (d >= 0) return 0;
      const lip = y < -0.05 ? 1.24 : 0.88;
      return Math.sqrt(-d) * lip;
    },
    [[-0.22, 0.04, 0.095]],
  ],

  // J8 (Hold Set A) — flat-top asymmetric chisel trapezoid with pointed bottom-left
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.62, -0.4],
          [0.64, -0.4],
          [0.6, 0.06],
          [-0.46, 0.56],
        ]) - 0.07;
      if (d >= 0) return 0;
      const facet = x < -0.36 ? 0.76 : 1.16;
      return Math.sqrt(-d) * facet;
    },
    [
      [0.04, -0.04, 0.1],
      [-0.34, 0.28, 0.055],
    ],
  ],

  // I16 (Hold Set A) — tilted diamond/kite block with bright lower-right bevel
  [
    (x, y) => {
      const d =
        sdPolygon(x, y, [
          [-0.02, -0.66],
          [0.54, -0.12],
          [0.06, 0.68],
          [-0.56, 0.04],
        ]) - 0.07;
      if (d >= 0) return 0;
      const bevel = x + y > 0.36 ? 1.32 : 0.94;
      return Math.sqrt(-d) * bevel;
    },
    [
      [0.0, 0.0, 0.1],
      [0.06, 0.42, 0.055],
    ],
  ],

  // J16 (Hold Set B) — chunky flat-bottomed tombstone with sweeping curved right side
  [
    (x, y) => {
      const dRect =
        sdPolygon(x, y, [
          [-0.36, -0.58],
          [0.14, -0.58],
          [0.48, 0.54],
          [-0.52, 0.54],
        ]) - 0.07;
      const dCurve = Math.hypot((x + 0.08) * 0.92, (y - 0.18) * 0.82) - 0.62;
      const d = smin(dRect, dCurve, 0.12);
      const clipped = Math.max(d, y - 0.58, -y - 0.62, -x - 0.54);
      if (clipped >= 0) return 0;
      const bevel = x > 0.24 ? 0.8 : 1.15;
      return Math.sqrt(-clipped) * bevel;
    },
    [
      [0.02, 0.04, 0.1],
      [-0.28, 0.38, 0.05],
    ],
  ],
];

// Precomputed [cx, cy, scale, halfW, halfH] bounding transforms for HOLD_DEFS
// so initial lazy hold rendering skips the 44x44 brute-force SDF scan per hold.
const HOLD_BOUNDS = [
  [0.020000000000000684, 0.05000000000000071, 1.222222222222222, 0.8066666666666668, 0.77],
  [0.020000000000000684, -0.0699999999999994, 1.3508771929824561, 0.7294736842105264, 0.77],
  [-0.09999999999999942, 0.08000000000000068, 1.3499999999999999, 0.81, 0.648],
  [-0.009999999999999343, 0.08000000000000071, 1.0799999999999998, 0.8100000000000002, 0.5831999999999999],
  [-0.009999999999999343, 0.020000000000000684, 1.2857142857142856, 0.81, 0.6942857142857143],
  [-0.009999999999999343, -0.0699999999999994, 1.2857142857142856, 0.81, 0.7328571428571429],
  [-0.00999999999999937, -0.009999999999999343, 1.222222222222222, 0.40333333333333327, 0.77],
  [0.08000000000000074, 0.05000000000000071, 1.3499999999999999, 0.81, 0.7695],
  [-0.009999999999999343, 0.020000000000000684, 1.1666666666666665, 0.735, 0.77],
  [0.020000000000000656, 0.020000000000000684, 1.2833333333333332, 0.6159999999999999, 0.77],
  [0.020000000000000656, -0.00999999999999937, 1.6875000000000002, 0.81, 0.759375],
  [-0.00999999999999937, -0.009999999999999343, 1.222222222222222, 0.4766666666666666, 0.77],
  [0.05000000000000071, 0.050000000000000655, 1.0799999999999998, 0.8100000000000002, 0.48599999999999993],
  [0.020000000000000684, 0.08000000000000071, 1.227272727272727, 0.81, 0.6627272727272726],
  [-0.009999999999999343, 0.020000000000000684, 1.0694444444444442, 0.6095833333333333, 0.77],
  [0.020000000000000684, -0.009999999999999343, 1.3508771929824561, 0.7294736842105264, 0.77],
];

export const CLIMBING_HOLD_COUNT = HOLD_DEFS.length;

const holdCache = new Array(HOLD_DEFS.length);

export function getClimbingHold(idx) {
  const safeIdx =
    ((idx % HOLD_DEFS.length) + HOLD_DEFS.length) % HOLD_DEFS.length;
  if (!holdCache[safeIdx]) {
    const [rawFn, rawHoles] = HOLD_DEFS[safeIdx];
    holdCache[safeIdx] = renderHoldAscii(
      rawFn,
      rawHoles,
      HOLD_BOUNDS[safeIdx] || null
    );
  }
  return holdCache[safeIdx];
}

export const CLIMBING_HOLDS = new Proxy(holdCache, {
  get(target, prop) {
    if (prop === "length") return HOLD_DEFS.length;
    if (typeof prop === "string" && /^\d+$/.test(prop)) {
      return getClimbingHold(Number(prop));
    }
    return target[prop];
  },
});
