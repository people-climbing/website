/**
 * Authoritative server-side catalog for self-fulfilled items (items you pack
 * and ship yourself rather than Printful).
 *
 * Key format matches the frontend CartProvider key:
 * - with style: `<slug>::<styleId>::<size>`
 * - without style: `<slug>::<size>`
 */
export const SELF_FULFILLED_ITEMS = {
  "find-your-own-line::og-run::l": {
    sku: "find-your-own-line::og-run::l",
    title: "FIND YOUR OWN LINE // OG RUN",
    sizeLabel: "L",
    unitAmountCents: 3500,
    currency: "usd",
    image: "https://pplclimb.ing/shirts/shop/find-your-own-line-front.webp",
    defaultStock: 9,
  },
};

export function getSelfFulfilledItem(sku) {
  return SELF_FULFILLED_ITEMS[String(sku || "").toLowerCase()] || null;
}

/**
 * Read current remaining stock for all self-fulfilled SKUs from Cloudflare D1,
 * falling back to `defaultStock` if D1 isn't bound yet.
 */
export async function getAllStock(db) {
  const stockMap = {};
  for (const [sku, item] of Object.entries(SELF_FULFILLED_ITEMS)) {
    stockMap[sku] = item.defaultStock;
  }

  if (!db) return stockMap;

  try {
    const { results } = await db
      .prepare("SELECT sku, stock FROM inventory")
      .all();
    for (const row of results || []) {
      if (row?.sku && typeof row.stock === "number") {
        stockMap[row.sku] = Math.max(0, row.stock);
      }
    }
  } catch (err) {
    console.warn("[worker] Failed to read D1 inventory:", err?.message || err);
  }

  return stockMap;
}

/**
 * Build a prepared D1 statement to decrement stock for a self-fulfilled SKU
 * (safe to include in `db.batch([...])`).
 */
export function buildDecrementStockStatement(db, sku, quantity) {
  if (!db) return null;
  const qty = Math.max(1, Number(quantity) || 1);
  return db
    .prepare(
      "UPDATE inventory SET stock = MAX(0, stock - ?), updated_at = unixepoch() WHERE sku = ?"
    )
    .bind(qty, sku);
}

/**
 * Atomically decrement stock for a self-fulfilled SKU after payment succeeds.
 */
export async function decrementStock(db, sku, quantity) {
  const stmt = buildDecrementStockStatement(db, sku, quantity);
  if (!stmt) return;
  await stmt.run();
}
