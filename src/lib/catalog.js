import { staticShopItems, SHOP_PALETTES } from "@/config/shop";
import { getPrintfulShopItems } from "@/lib/printful";

/**
 * Return the full shop catalog: self-fulfilled static items followed by
 * Printful-synced items (deduplicated by slug).
 */
export async function getAllShopItems() {
  const printfulItems = await getPrintfulShopItems();
  const printfulSlugs = new Set(printfulItems.map((item) => item.slug));
  const staticOnly = staticShopItems.filter(
    (item) => !printfulSlugs.has(item.slug)
  );
  return [...staticOnly, ...printfulItems];
}

/**
 * Look up an item in the catalog along with its index, total count,
 * theme palette, and wrapping prev/next navigation links.
 * @param {string} slug
 */
export async function getCatalogItemContext(slug) {
  const allItems = await getAllShopItems();
  const index = allItems.findIndex((item) => item.slug === slug);
  if (index === -1) return null;

  const count = allItems.length;
  const prev = allItems[(index - 1 + count) % count];
  const next = allItems[(index + 1) % count];

  return {
    item: allItems[index],
    index,
    totalItems: count,
    palette: SHOP_PALETTES[index % SHOP_PALETTES.length],
    prevItem: { slug: prev.slug, title: prev.title },
    nextItem: { slug: next.slug, title: next.title },
  };
}
