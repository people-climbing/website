const RAMP = " .:-=+*#%@";
const HOLD_COLS = 44;
const HOLD_ROWS = 24;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function metaballs(x, y, balls) {
  let s = 0;
  for (const [bx, by, br, sx = 1, sy = 1] of balls) {
    s += (br * br) / (((x - bx) * sx) ** 2 + ((y - by) * sy) ** 2 + 0.015);
  }
  return s - 1.0;
}

/**
 * Render an organic 3D-shaded resin climbing hold into an ASCII string using
 * surface normals from its heightfield and recessed bolt/pocket sockets.
 */
function renderHoldAscii(fn, holes = [[0, 0, 0.09]]) {
  const lines = [];
  for (let r = 0; r < HOLD_ROWS; r++) {
    const y = (r / (HOLD_ROWS - 1)) * 2 - 1;
    let line = "";
    for (let c = 0; c < HOLD_COLS; c++) {
      const x = ((c / (HOLD_COLS - 1)) * 2 - 1) * 1.15;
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
          line += ":";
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
      const idx = Math.min(
        RAMP.length - 1,
        Math.max(2, Math.floor(shade * (RAMP.length - 1)))
      );
      line += RAMP[idx];
    }
    lines.push(line);
  }
  return lines.join("\n");
}

export const CLIMBING_HOLDS = [
  // 1. Deep Jug Bucket
  renderHoldAscii(
    (x, y) => {
      const b = metaballs(x, y, [
        [-0.38, -0.05, 0.44, 0.9, 1.1],
        [0.05, -0.14, 0.48, 0.9, 1.1],
        [0.42, 0.02, 0.42, 0.9, 1.1],
        [0.0, 0.24, 0.44, 0.75, 1.2],
      ]);
      if (b <= 0) return 0;
      const scoop =
        Math.exp(-((x * 1.1) ** 2 / 0.26 + (y + 0.04) ** 2 / 0.045)) * 0.6;
      return Math.max(0.03, Math.sqrt(b) - scoop);
    },
    [[0.02, 0.16, 0.09]]
  ),

  // 2. Broad Sloper Dome
  renderHoldAscii(
    (x, y) => {
      const b = metaballs(x, y, [
        [-0.24, 0.06, 0.56],
        [0.26, -0.02, 0.54],
        [0.02, -0.2, 0.48],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b) * 1.1;
    },
    [[0.08, 0.14, 0.09]]
  ),

  // 3. Incut Crimp Rail
  renderHoldAscii(
    (x, y) => {
      const rx = x * 0.98 + y * 0.17;
      const ry = -x * 0.17 + y * 0.98;
      const b = metaballs(rx, ry, [
        [-0.55, 0.0, 0.34, 0.9, 1.4],
        [-0.18, -0.03, 0.36, 0.9, 1.4],
        [0.22, -0.02, 0.36, 0.9, 1.4],
        [0.56, 0.04, 0.32, 0.9, 1.4],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b) * (ry < 0 ? 1.2 : 0.75);
    },
    [[-0.08, 0.07, 0.085]]
  ),

  // 4. Vertical Sculpted Pinch
  renderHoldAscii(
    (x, y) => {
      const rx = x * 0.96 - y * 0.28;
      const ry = x * 0.28 + y * 0.96;
      const b = metaballs(rx, ry, [
        [0.0, -0.45, 0.38, 1.25, 0.9],
        [0.03, -0.05, 0.36, 1.3, 0.9],
        [-0.02, 0.42, 0.39, 1.2, 0.9],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b) * 1.1;
    },
    [[0.0, 0.02, 0.09]]
  ),

  // 5. Twin-Pocket Hold
  renderHoldAscii(
    (x, y) => {
      const b = metaballs(x, y, [
        [-0.32, -0.05, 0.48],
        [0.32, 0.04, 0.5],
        [0.0, -0.22, 0.44],
        [0.04, 0.24, 0.42],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b) * 1.1;
    },
    [
      [-0.26, -0.04, 0.16],
      [0.25, -0.01, 0.16],
      [0.0, 0.26, 0.08],
    ]
  ),

  // 6. Faceted Triangular Volume
  renderHoldAscii(
    (x, y) => {
      const rx = x * 0.98 - y * 0.18;
      const ry = x * 0.18 + y * 0.98;
      const top = -0.74;
      const bot = 0.68;
      if (ry < top || ry > bot) return 0;
      const halfW = ((ry - top) / (bot - top)) * 0.98;
      if (Math.abs(rx) > halfW) return 0;
      const ridge = rx * 0.15 - (ry + 0.1) * 0.06;
      const dEdge = Math.min(bot - ry, (halfW - Math.abs(rx)) * 0.85);
      return Math.min(0.65, dEdge) * (rx < ridge ? 1.45 : 0.68);
    },
    [[0.04, 0.22, 0.085]]
  ),

  // 7. Crescent Banana / Undercling
  renderHoldAscii(
    (x, y) => {
      const arcY = y - (x * x * 0.55 - 0.18);
      const b = metaballs(x, arcY, [
        [-0.55, 0.02, 0.34],
        [-0.2, 0.0, 0.36],
        [0.2, 0.0, 0.36],
        [0.55, 0.04, 0.33],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b);
    },
    [[0.0, -0.14, 0.085]]
  ),

  // 8. Asymmetric Sidepull Horn
  renderHoldAscii(
    (x, y) => {
      const b = metaballs(x, y, [
        [-0.45, 0.25, 0.4],
        [-0.15, 0.05, 0.44],
        [0.18, -0.18, 0.46],
        [0.46, -0.34, 0.35],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b);
    },
    [[0.05, 0.0, 0.09]]
  ),

  // 9. Tufa / Stepped Dual-Lobe Blob
  renderHoldAscii(
    (x, y) => {
      const b = metaballs(x, y, [
        [-0.26, -0.24, 0.42],
        [0.22, -0.18, 0.46],
        [0.04, 0.16, 0.45],
        [-0.36, 0.12, 0.32],
      ]);
      return b <= 0 ? 0 : Math.sqrt(b) * 1.05;
    },
    [[-0.02, -0.02, 0.09]]
  ),
];
