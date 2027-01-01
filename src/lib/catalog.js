import {
  shopItemOrder,
  staticShopItems,
  getShopItemPalette,
} from "@/config/shop";
import { getPrintfulShopItems } from "@/lib/printful";

const orderIndexBySlug = new Map(
  shopItemOrder.map((slug, index) => [slug, index])
);

/**
 * Return the full shop catalog: self-fulfilled static items followed by
 * Printful-synced items (deduplicated by slug), sorted by `shopItemOrder`
 * with unlisted items appended at the end.
 */
export async function getAllShopItems() {
  const printfulItems = await getPrintfulShopItems();
  const printfulSlugs = new Set(printfulItems.map((item) => item.slug));
  const staticOnly = staticShopItems.filter(
    (item) => !printfulSlugs.has(item.slug)
  );
  const combined = [...staticOnly, ...printfulItems];

  return combined.sort((a, b) => {
    const rankA = orderIndexBySlug.get(a.slug);
    const rankB = orderIndexBySlug.get(b.slug);
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return 0;
  });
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
  const prev = count > 1 ? allItems[(index - 1 + count) % count] : null;
  const next = count > 1 ? allItems[(index + 1) % count] : null;

  return {
    item: allItems[index],
    index,
    totalItems: count,
    palette: getShopItemPalette(allItems[index], index),
    prevItem: prev ? { slug: prev.slug, title: prev.title } : null,
    nextItem: next ? { slug: next.slug, title: next.title } : null,
  };
}
