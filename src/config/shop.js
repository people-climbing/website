/**
 * Explicit display order for shop listings (`/shop` and `/shop/[slug]` prev/next).
 * Any newly synced Printful items not listed here automatically appear after.
 */
export const shopItemOrder = [
  "ppl-viz",
  "find-your-own-line",
  "take-it-all-in",
  "try-harder",
];

/**
 * Standalone non-Printful / self-fulfilled shop items (e.g. patches or
 * one-off runs that don't belong to a Printful product page).
 */
export const staticShopItems = [];

/**
 * Local overrides for Printful-synced items (keyed by base slug, per-cut slug,
 * or Printful product ID), since Printful's Manual/API store does not store
 * custom product descriptions or artist credits.
 *
 * Supported fields per item:
 * - `description`: custom description copy
 * - `descriptionLink`: `{ label, href }` link displayed above the description
 * - `artCredit`: string (`"@handle"` or `"designed by @handle"`, auto-links `@handle` to Instagram) or `{ label, href }`
 * - `printMethod`: override auto-detected print method (`"dtg"`, `"dtf"`, `"screenprinted"`, `"embroidered"`, etc.)
 * - `sizingInfo`: full override for the blank + print info line
 * - `extraStyles`: array of self-fulfilled style tabs appended to the item's cut switcher
 * - `palette`: custom theme colors `{ wash, ascii, accent? }` for hover/ambient aura, page transitions, and UI accents
 * - `mockupOptionGroup`: Printful mockup style category (`"Flat"`, `"Ghost"`, etc.)
 * - `productTemplateId`: explicit Printful Product Template ID
 */
const takeItAllInOverride = {
  artCredit: "designed by @daosyn",
  palette: {
    wash: "rgba(32, 32, 36, 0.22)",
    ascii: "#686870",
    accent: "#c8c8ce",
  },
  description: `{3}{B} - Sorcery
Surveil 2, then draw three cards. You lose 2 life.
Foretell {1}{B}

*[My mom] has an amazing sense for when the camera is pointed at her (which she loves). I clearly do not love the camera as much, unless a friend is holding it, and even then, I shy away from it, which is funny for a guy who wanted to be an actor. There was a safety in being anything but yourself in front of a camera, or an audience, back then. I think I project my insecurities onto cameras, and what they see, but cameras don’t judge. I’ve got to learn to be more like the camera: to take it all in, baby. —Jonah*`,
};

export const printfulOverrides = {
  "find-your-own-line": {
    artCredit: "designed by @wizzy.starman",
    palette: {
      wash: "rgba(115, 198, 222, 0.22)",
      ascii: "#a8d8e8",
    },
    descriptionLink: {
      label: "seven goblins",
      href: "https://www.youtube.com/watch?v=3soCEJipSlM",
    },
    description: `(goblin)x???

the seven goblins lived by eating the colors from rainbows
for that reason, they were known as the rainbow goblins
they were always looking for rainbows to suck the colors from them and so to fill their bellies
one day, the rainbow goblins heard about the valley of the rainbow
it gave them an infinite appetite, just thinking about the great banquet they could enjoy there
immediately, they gathered their tools and set off in search of the legendary valley
it didn't matter to them, to roam about the steep hills or to climb up the high mountains
whenever difficulties arose concerning their journey, they just thought of the delicious colors ahead...`,
    extraStyles: [
      {
        id: "og-run",
        label: "og run",
        title: "find your own line // og run",
        price: "$35",
        available: true,
        sizingInfo: "screen printed on an la apparel 1801 (vintage black)",
        sizes: ["s", "m", "l", "xl"],
        sizeStock: { s: 0, m: 0, l: 9, xl: 0 },
        images: [
          {
            href: "/shirts/full/find-your-own-line-front.webp",
            src: "/shirts/full/find-your-own-line-front.webp",
            shopSrc: "/shirts/shop/find-your-own-line-front.webp",
            width: 1536,
            height: 1536,
            alt: "find your own line og run front",
          },
          {
            href: "/shirts/full/find-your-own-line-back.webp",
            src: "/shirts/full/find-your-own-line-back.webp",
            shopSrc: "/shirts/shop/find-your-own-line-back.webp",
            width: 1536,
            height: 1536,
            alt: "find your own line og run back",
          },
        ],
        priceMap: {
          s:
            process.env.NEXT_PUBLIC_FYOL_S_SHIRT_PRICE_ID ||
            process.env.NEXT_PUBLIC_S_SHIRT_PRICE_ID,
          m:
            process.env.NEXT_PUBLIC_FYOL_M_SHIRT_PRICE_ID ||
            process.env.NEXT_PUBLIC_M_SHIRT_PRICE_ID,
          l:
            process.env.NEXT_PUBLIC_FYOL_L_SHIRT_PRICE_ID ||
            process.env.NEXT_PUBLIC_L_SHIRT_PRICE_ID,
          xl:
            process.env.NEXT_PUBLIC_FYOL_XL_SHIRT_PRICE_ID ||
            process.env.NEXT_PUBLIC_XL_SHIRT_PRICE_ID,
        },
      },
    ],
  },
  "ppl-viz": {
    artCredit: "designed by @ocutor",
    palette: {
      wash: "rgba(97, 168, 42, 0.22)",
      ascii: "#89d448",
    },
    description: `I N T E R N E T  C O N N E C T I O N

anyone remember the good ol' days of winamp?
do yourself a favor and go visit https://skins.webamp.org
reminiscing is always a little bittersweet
but oh it can be so sweet`,
  },
  "take-it-all-in": takeItAllInOverride,
  "take-it-all-in-update-back": takeItAllInOverride,
  "try-harder": {
    artCredit: "designed by @daosyn",
    palette: {
      wash: "rgba(212, 112, 62, 0.22)",
      ascii: "#e0905e",
    },
    description: `Q: SHOULD WE CALL IT?
A: JUST ONE MORE GO!

an homage to a. savage's artwork for his band parquet court's critically-acclaimed album, wide awake!

keep trying!
learn from your mistakes!
and just try a little bit harder!`,
  },
};

/**
 * Fallback hover/accent palettes for items that don't specify a custom `palette`
 * in `printfulOverrides`.
 */
export const SHOP_PALETTES = [
  { wash: "rgba(215, 90, 80, 0.22)", ascii: "#d9928b" },
  { wash: "rgba(85, 175, 200, 0.22)", ascii: "#8ec5d6" },
  { wash: "rgba(105, 185, 115, 0.20)", ascii: "#97cf9d" },
  { wash: "rgba(195, 100, 165, 0.22)", ascii: "#cfa0c1" },
  { wash: "rgba(205, 180, 90, 0.20)", ascii: "#d4c385" },
  { wash: "rgba(110, 125, 210, 0.22)", ascii: "#9da8de" },
  { wash: "rgba(210, 125, 80, 0.22)", ascii: "#d6a082" },
  { wash: "rgba(90, 185, 165, 0.20)", ascii: "#8ecdc0" },
];

/**
 * Resolve the theme palette for a shop item (or slug), preferring any custom
 * `palette` configured in `printfulOverrides` and falling back to `SHOP_PALETTES`.
 */
export function getShopItemPalette(itemOrSlug, fallbackIndex = 0) {
  const custom =
    typeof itemOrSlug === "string"
      ? printfulOverrides[itemOrSlug]?.palette
      : itemOrSlug?.palette || printfulOverrides[itemOrSlug?.slug]?.palette;
  const base =
    custom ||
    SHOP_PALETTES[
      ((fallbackIndex % SHOP_PALETTES.length) + SHOP_PALETTES.length) %
        SHOP_PALETTES.length
    ];
  return {
    wash: base.wash,
    ascii: base.ascii,
    accent: base.accent || base.ascii,
  };
}
