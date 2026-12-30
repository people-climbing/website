export const PLANET_RADIUS = 4.2;
export const DIRECTION_SECTORS = 24;

// Angular distance (radians on the unit sphere) to activate/deactivate a spot
export const SPOT_ENTER_ANGLE = 0.41;
export const SPOT_EXIT_ANGLE = 0.48;

// Monomo's footprint radius (world units along the planet surface)
const MONOMO_COLLIDER_RADIUS = 0.26;

function normalizeDir([x, y, z]) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function angleBetween(a, b) {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot);
}

export function createSeededRandom(seedInit = 2026) {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Interactive landmarks on Monomo's Katamari-style home planet (root page `/`).
 * Each `direction` is a unit vector in the planet's local space (Monomo starts
 * at local north pole [0, 1, 0]).
 * `colliderRadius` (world units) is fitted snugly to each landmark's scaled base
 * while leaving comfortable room inside SPOT_ENTER_ANGLE so Monomo can walk right
 * up to the glowing ring and trigger the spot without passing through the model.
 */
export const PLANET_SPOTS = [
  {
    id: "videos",
    kind: "tv",
    title: "VIDEOS",
    route: "/videos",
    accent: "#ff7a59",
    direction: normalizeDir([1, 0, 0]),
    colliderRadius: 0.62,
  },
  {
    id: "shop",
    kind: "store",
    title: "SHOP",
    route: "/shop",
    accent: "#6eb4e2",
    direction: normalizeDir([-1, 0, 0]),
    colliderRadius: 0.76,
  },
  {
    id: "mailbox",
    kind: "mailbox",
    title: "CONTACT",
    email: "hello@pplclimb.ing",
    subject: "hey ppl!",
    accent: "#f6df59",
    direction: normalizeDir([0, 0.12, -0.993]),
    colliderRadius: 0.48,
  },
  // Test climbing landmarks (uncomment to preview on /):
  // {
  //   id: "moonboard",
  //   kind: "moonboard",
  //   title: "MOONBOARD",
  //   accent: "#f7d52a",
  //   direction: normalizeDir([0.62, 0.16, 0.77]),
  //   colliderRadius: 0.78,
  // },
  // {
  //   id: "redsea",
  //   kind: "redsea",
  //   title: "RED SEA",
  //   accent: "#d95a3a",
  //   direction: normalizeDir([-0.62, 0.16, 0.77]),
  //   colliderRadius: 0.84,
  // },
];

const PROP_BASE_COLLIDER_RADIUS = {
  lollipopTree: 0.17,
  pineTree: 0.21,
  miniBoulder: 0.21,
  mushroomCluster: 0.15,
};

/**
 * Deterministic decorative Katamari trees, boulders & mushrooms shared between
 * HomePlanet (rendering) and HomePlanetScene (spherical collision).
 */
export const PLANET_SCENERY_PROPS = (() => {
  const rand = createSeededRandom(2026);
  const spotDirs = PLANET_SPOTS.map((s) => s.direction);
  const spawnDir = [0, 1, 0];

  const canopyPalette = [
    "#3bb54a",
    "#55d15c",
    "#2e9e44",
    "#7be05c",
    "#47c276",
  ];
  const accentPalette = ["#ff6f59", "#f6df59", "#6eb4e2", "#f08cd1"];

  const props = [];
  const chosenDirs = [];

  for (let attempt = 0; attempt < 260 && props.length < 44; attempt++) {
    // Uniform distribution on sphere
    const z = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const dir = [r * Math.cos(theta), z, r * Math.sin(theta)];

    // Keep north-pole spawn clearing clean
    if (angleBetween(dir, spawnDir) < 0.34) continue;
    // Keep contact spot clearings open for the oversized landmarks
    if (spotDirs.some((sd) => angleBetween(dir, sd) < 0.54)) continue;
    // Keep props well-spaced from one another so Monomo can always slip between them
    if (chosenDirs.some((cd) => angleBetween(dir, cd) < 0.28)) continue;

    chosenDirs.push(dir);
    const roll = rand();
    let type = "lollipopTree";
    if (roll < 0.32) type = "lollipopTree";
    else if (roll < 0.58) type = "pineTree";
    else if (roll < 0.78) type = "miniBoulder";
    else type = "mushroomCluster";

    const scale = 0.78 + rand() * 0.46;
    const spin = rand() * Math.PI * 2;

    props.push({
      id: `prop-${props.length}`,
      type,
      direction: dir,
      scale,
      spin,
      color: canopyPalette[Math.floor(rand() * canopyPalette.length)],
      accent: accentPalette[Math.floor(rand() * accentPalette.length)],
      colliderRadius: (PROP_BASE_COLLIDER_RADIUS[type] ?? 0.18) * scale,
    });
  }

  return props;
})();

/**
 * Combined spherical colliders (landmarks + scenery props) with precomputed
 * angular exclusion radius (`minAngle`) and cosine threshold for fast checks.
 */
export const PLANET_COLLIDERS = [...PLANET_SPOTS, ...PLANET_SCENERY_PROPS].map(
  (entry) => {
    const minAngle =
      (entry.colliderRadius + MONOMO_COLLIDER_RADIUS) / PLANET_RADIUS;
    return {
      direction: entry.direction,
      minAngle,
      cosMinAngle: Math.cos(minAngle),
    };
  }
);

export function buildMailtoHref(spot) {
  if (!spot?.email) return "";
  const query = spot.subject
    ? `?subject=${encodeURIComponent(spot.subject)}`
    : "";
  return `mailto:${spot.email}${query}`;
}
