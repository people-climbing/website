/**
 * Catalog of items available in the shop.
 * Convention: `images[0]` is the default front/primary image shown in listings,
 * and `images[1]` (when present) is the alternate/back image shown on hover.
 * Dedicated Stripe price IDs for "find your own line" fall back to the
 * existing shirt price env vars until separate Stripe prices are configured.
 */
export const shopItems = [
  {
    slug: "find-your-own-line",
    title: "find your own line",
    price: "$35",
    available: false,
    description:
      "goblin, goblin, goblin, goblin, goblin, goblin, goblin",
    sizingInfo: "printed on an la apparel 1801 tee",
    images: [
      {
        href: "/shirts/find-your-own-line-front.png",
        src: "/shirts/find-your-own-line-front.png",
        width: 1536,
        height: 1536,
        alt: "find your own line shirt front",
      },
      {
        href: "/shirts/find-your-own-line-back.png",
        src: "/shirts/find-your-own-line-back.png",
        width: 1536,
        height: 1536,
        alt: "find your own line shirt back",
      },
    ],
    priceMap: {
      small:
        process.env.NEXT_PUBLIC_FYOL_S_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_S_SHIRT_PRICE_ID,
      medium:
        process.env.NEXT_PUBLIC_FYOL_M_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_M_SHIRT_PRICE_ID,
      large:
        process.env.NEXT_PUBLIC_FYOL_L_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_L_SHIRT_PRICE_ID,
      xlarge:
        process.env.NEXT_PUBLIC_FYOL_XL_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_XL_SHIRT_PRICE_ID,
    },
  },
  {
    slug: "ppl-viz",
    title: "ppl viz",
    price: "$35",
    available: false,
    description: "internet connection",
    sizingInfo: "printed on a comfort colors 1717 heavyweight tee",
    images: [
      {
        href: "/shirts/ppl-viz-front.png",
        src: "/shirts/ppl-viz-front.png",
        width: 1536,
        height: 1536,
        alt: "ppl viz shirt front",
      },
      {
        href: "/shirts/ppl-viz-back.png",
        src: "/shirts/ppl-viz-back.png",
        width: 1536,
        height: 1536,
        alt: "ppl viz shirt back",
      },
    ],
    priceMap: {
      small:
        process.env.NEXT_PUBLIC_PPL_VIZ_S_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_S_SHIRT_PRICE_ID,
      medium:
        process.env.NEXT_PUBLIC_PPL_VIZ_M_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_M_SHIRT_PRICE_ID,
      large:
        process.env.NEXT_PUBLIC_PPL_VIZ_L_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_L_SHIRT_PRICE_ID,
      xlarge:
        process.env.NEXT_PUBLIC_PPL_VIZ_XL_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_XL_SHIRT_PRICE_ID,
    },
  },
  {
    slug: "grade-inflation",
    title: "grade inflation",
    price: "$35",
    available: false,
    description: "the bigger the number, the bigger the ego",
    sizingInfo: "printed on a gildan hammer tee",
    images: [
      {
        href: "/shirts/grade-inflation-front.png",
        src: "/shirts/grade-inflation-front.png",
        width: 1536,
        height: 1536,
        alt: "grade inflation shirt front",
      },
      {
        href: "/shirts/grade-inflation-back.png",
        src: "/shirts/grade-inflation-back.png",
        width: 1536,
        height: 1536,
        alt: "grade inflation shirt back",
      },
    ],
    priceMap: {
      small:
        process.env.NEXT_PUBLIC_GRADE_INFLATION_S_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_S_SHIRT_PRICE_ID,
      medium:
        process.env.NEXT_PUBLIC_GRADE_INFLATION_M_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_M_SHIRT_PRICE_ID,
      large:
        process.env.NEXT_PUBLIC_GRADE_INFLATION_L_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_L_SHIRT_PRICE_ID,
      xlarge:
        process.env.NEXT_PUBLIC_GRADE_INFLATION_XL_SHIRT_PRICE_ID ||
        process.env.NEXT_PUBLIC_XL_SHIRT_PRICE_ID,
    },
  },
];

/**
 * Look up a shop item by its URL slug.
 * @param {string} slug
 */
export function getShopItemBySlug(slug) {
  return shopItems.find((item) => item.slug === slug) || null;
}
