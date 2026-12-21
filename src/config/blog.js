import { SHOP_PALETTES } from "@/config/shop";

function hashString(str) {
  let hash = 0;
  const input = String(str || "");
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Deterministic shop-harmonized palette for a blog post slug,
 * preferring any explicit frontmatter palette override.
 */
export function getBlogPostPalette(postOrSlug, fallbackIndex = 0) {
  const custom =
    typeof postOrSlug === "object" && postOrSlug?.palette
      ? postOrSlug.palette
      : null;

  if (custom && (custom.wash || custom.ascii || custom.accent)) {
    const fallback = SHOP_PALETTES[0];
    const ascii = custom.ascii || custom.accent || fallback.ascii;
    return {
      wash: custom.wash || fallback.wash,
      ascii,
      accent: custom.accent || ascii,
    };
  }

  const slug =
    typeof postOrSlug === "string" ? postOrSlug : postOrSlug?.slug || "";
  const idx = slug
    ? hashString(slug) % SHOP_PALETTES.length
    : ((fallbackIndex % SHOP_PALETTES.length) + SHOP_PALETTES.length) %
      SHOP_PALETTES.length;
  const base = SHOP_PALETTES[idx];

  return {
    wash: base.wash,
    ascii: base.ascii,
    accent: base.accent || base.ascii,
  };
}

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/**
 * Format an ISO date string ("2025-07-20") as "20 july 2025" without
 * timezone-induced off-by-one shifts.
 */
export function formatBlogDate(rawDate) {
  if (!rawDate) return "";
  const str = String(rawDate).trim();
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/.exec(str);
  if (match) {
    const year = Number(match[1]);
    const monthIdx = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${MONTH_NAMES[monthIdx]} ${year}`;
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getUTCDate()} ${MONTH_NAMES[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
  }
  return str;
}

/**
 * Deterministic MoonBoard hold index for a given blog post slug so each post
 * keeps a consistent climbing hold glyph across renders and SSR/client hydration.
 */
export function getBlogHoldIndex(slug, holdCount) {
  if (!holdCount) return 0;
  return hashString(`hold:${slug || ""}`) % holdCount;
}
