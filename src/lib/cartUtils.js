const MAX_CART_QTY = 10;

export function formatMoney(amount) {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

export function buildCartItemKey(slug, size, style = null) {
  return style ? `${slug}::${style}::${size}` : `${slug}::${size}`;
}

export function parseUnitPrice(priceStr) {
  const numeric = Number.parseFloat(
    String(priceStr || "").replace(/[^0-9.]/g, "")
  );
  return Number.isNaN(numeric) ? 0 : numeric;
}

export function resolveMaxCartQty(maxQuantity, liveStockCount = null) {
  const stockCap =
    typeof liveStockCount === "number" && liveStockCount >= 0
      ? liveStockCount
      : null;
  const itemCap =
    typeof maxQuantity === "number" && maxQuantity >= 0 ? maxQuantity : null;
  const effective = stockCap ?? itemCap ?? MAX_CART_QTY;
  return Math.max(0, Math.min(MAX_CART_QTY, effective));
}

export function formatCartItemVariant(item, separator = " · ") {
  if (!item) return "";
  const styleLabel = item.styleLabel;
  const sizeLabel = item.sizeLabel || item.size;
  if (!styleLabel) return sizeLabel || "";
  const normalizedTitle = String(item.title || "").trim().toLowerCase();
  const normalizedStyle = String(styleLabel).trim().toLowerCase();
  if (normalizedStyle && normalizedTitle === normalizedStyle) {
    return sizeLabel || "";
  }
  return sizeLabel ? `${styleLabel}${separator}${sizeLabel}` : styleLabel;
}
