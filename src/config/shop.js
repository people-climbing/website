/**
 * Catalog of items available in the shop.
 * Convention: `images[0]` is the default front/primary image shown in listings,
 * and `images[1]` (when present) is the alternate/back image shown on hover.
 *
 * Stripe Price IDs now live server-side in `workers/checkout/src/catalog.js`
 * (placeholders until Stripe Products/Prices are configured).
 * Flip `available: true` in both files when launching a shirt.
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
        href: "/shirts/full/find-your-own-line-front.webp",
        src: "/shirts/full/find-your-own-line-front.webp",
        shopSrc: "/shirts/shop/find-your-own-line-front.webp",
        width: 1536,
        height: 1536,
        alt: "find your own line shirt front",
      },
      {
        href: "/shirts/full/find-your-own-line-back.webp",
        src: "/shirts/full/find-your-own-line-back.webp",
        shopSrc: "/shirts/shop/find-your-own-line-back.webp",
        width: 1536,
        height: 1536,
        alt: "find your own line shirt back",
      },
    ],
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
        href: "/shirts/full/ppl-viz-front.webp",
        src: "/shirts/full/ppl-viz-front.webp",
        shopSrc: "/shirts/shop/ppl-viz-front.webp",
        width: 1536,
        height: 1536,
        alt: "ppl viz shirt front",
      },
      {
        href: "/shirts/full/ppl-viz-back.webp",
        src: "/shirts/full/ppl-viz-back.webp",
        shopSrc: "/shirts/shop/ppl-viz-back.webp",
        width: 1536,
        height: 1536,
        alt: "ppl viz shirt back",
      },
    ],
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
        href: "/shirts/full/grade-inflation-front.webp",
        src: "/shirts/full/grade-inflation-front.webp",
        shopSrc: "/shirts/shop/grade-inflation-front.webp",
        width: 1536,
        height: 1536,
        alt: "grade inflation shirt front",
      },
      {
        href: "/shirts/full/grade-inflation-back.webp",
        src: "/shirts/full/grade-inflation-back.webp",
        shopSrc: "/shirts/shop/grade-inflation-back.webp",
        width: 1536,
        height: 1536,
        alt: "grade inflation shirt back",
      },
    ],
  },
];

/**
 * Look up a shop item by its URL slug.
 * @param {string} slug
 */
export function getShopItemBySlug(slug) {
  return shopItems.find((item) => item.slug === slug) || null;
}
