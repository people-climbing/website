export const PLANET_RADIUS = 4.2;

// Angular distance (radians on the unit sphere) to activate/deactivate a spot
export const SPOT_ENTER_ANGLE = 0.41;
export const SPOT_EXIT_ANGLE = 0.48;

function normalizeDir([x, y, z]) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/**
 * Interactive landmarks on Monomo's Katamari-style home planet (root page `/`).
 * Each `direction` is a unit vector in the planet's local space (Monomo starts
 * at local north pole [0, 1, 0]).
 */
export const PLANET_SPOTS = [
  {
    id: "videos",
    kind: "tv",
    title: "/videos",
    route: "/videos",
    accent: "#ff7a59",
    direction: normalizeDir([1, 0, 0]),
  },
  {
    id: "shop",
    kind: "store",
    title: "/shop",
    route: "/shop",
    accent: "#6eb4e2",
    direction: normalizeDir([-1, 0, 0]),
  },
  {
    id: "mailbox",
    kind: "mailbox",
    title: "hello@pplclimb.ing",
    email: "hello@pplclimb.ing",
    subject: "hey ppl!",
    accent: "#f6df59",
    direction: normalizeDir([0, 0.12, -0.993]),
  },
];

export function buildMailtoHref(spot) {
  if (!spot?.email) return "";
  const query = spot.subject
    ? `?subject=${encodeURIComponent(spot.subject)}`
    : "";
  return `mailto:${spot.email}${query}`;
}
