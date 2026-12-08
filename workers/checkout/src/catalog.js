/**
 * Server-side Stripe Price ID map for each shirt slug and size.
 *
 * TODO: Replace the `price_PLACEHOLDER_...` strings below with real Stripe Price IDs
 * from your Stripe Dashboard (one Product/Price per shirt+size so order receipts
 * and packing slips clearly show both the shirt design and the size).
 *
 * Tip: Use Stripe Test Mode prices first (`wrangler dev` + `.dev.vars`), then swap
 * to Live Mode prices and deploy with your live `STRIPE_SECRET_KEY` secret when
 * flipping `available: true` here and in `src/config/shop.js`.
 */
export const WORKER_CATALOG = {
  "find-your-own-line": {
    available: false,
    prices: {
      small: "price_PLACEHOLDER_FYOL_S",
      medium: "price_PLACEHOLDER_FYOL_M",
      large: "price_PLACEHOLDER_FYOL_L",
      xlarge: "price_PLACEHOLDER_FYOL_XL",
    },
  },
  "ppl-viz": {
    available: false,
    prices: {
      small: "price_PLACEHOLDER_PPL_VIZ_S",
      medium: "price_PLACEHOLDER_PPL_VIZ_M",
      large: "price_PLACEHOLDER_PPL_VIZ_L",
      xlarge: "price_PLACEHOLDER_PPL_VIZ_XL",
    },
  },
  "grade-inflation": {
    available: false,
    prices: {
      small: "price_PLACEHOLDER_GRADE_INFLATION_S",
      medium: "price_PLACEHOLDER_GRADE_INFLATION_M",
      large: "price_PLACEHOLDER_GRADE_INFLATION_L",
      xlarge: "price_PLACEHOLDER_GRADE_INFLATION_XL",
    },
  },
};

export function isPlaceholderPrice(priceId) {
  return !priceId || priceId.startsWith("price_PLACEHOLDER_");
}
