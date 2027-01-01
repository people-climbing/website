const PRINTFUL_API_BASE = "https://api.printful.com";
const VARIANT_CACHE_TTL_MS = 2 * 60 * 1000;
const VARIANT_CACHE_MAX_ENTRIES = 200;

const variantCache = new Map();

function printfulHeaders(env) {
  const headers = {
    Authorization: `Bearer ${env.PRINTFUL_API_KEY}`,
    "Content-Type": "application/json",
  };
  if (env.PRINTFUL_STORE_ID) {
    headers["X-PF-Store-Id"] = String(env.PRINTFUL_STORE_ID).trim();
  }
  return headers;
}

/**
 * Look up a single Printful Sync Variant server-side to get its authoritative
 * retail price, currency, availability, and display title.
 */
export async function fetchPrintfulSyncVariant(env, syncVariantId) {
  const id = Number.parseInt(String(syncVariantId), 10);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("Invalid Printful variant ID.");
  }

  const storeKey = String(env.PRINTFUL_STORE_ID || "").trim();
  const cacheKey = `${storeKey}:${id}`;
  const now = Date.now();
  const cached = variantCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  const res = await fetch(`${PRINTFUL_API_BASE}/store/variants/${id}`, {
    headers: printfulHeaders(env),
  });

  const json = await res.json().catch(() => ({}));
  const variant = json?.result?.sync_variant || json?.result;
  const product = json?.result?.sync_product || null;

  if (!res.ok || !variant?.id) {
    const apiMsg =
      json?.error?.message ||
      (typeof json?.result === "string" ? json.result : null);
    throw new Error(apiMsg || `Unable to verify Printful variant ${id}.`);
  }

  if (variant.is_ignored || variant.availability_status !== "active") {
    throw new Error(`"${variant.name || product?.name || "Item"}" is currently sold out.`);
  }

  const priceNum = Number.parseFloat(variant.retail_price);
  if (!Number.isFinite(priceNum) || priceNum <= 0) {
    throw new Error(`Invalid price configured for Printful variant ${id}.`);
  }

  const previewFile = (variant.files || []).find(
    (f) => f?.type === "preview" || f?.type?.includes("preview")
  );

  const normalized = {
    syncVariantId: variant.id,
    name: product?.name || variant.name || "ppl item",
    size: variant.size || "",
    unitAmountCents: Math.round(priceNum * 100),
    currency: String(variant.currency || "USD").toLowerCase(),
    image: previewFile?.preview_url || product?.thumbnail_url || null,
  };

  if (variantCache.size >= VARIANT_CACHE_MAX_ENTRIES) {
    for (const [key, entry] of variantCache.entries()) {
      if (now >= entry.expiresAt) variantCache.delete(key);
    }
    if (variantCache.size >= VARIANT_CACHE_MAX_ENTRIES) {
      const oldestKey = variantCache.keys().next().value;
      if (oldestKey !== undefined) variantCache.delete(oldestKey);
    }
  }
  variantCache.set(cacheKey, {
    value: normalized,
    expiresAt: now + VARIANT_CACHE_TTL_MS,
  });

  return normalized;
}

/**
 * Submit a paid Stripe order's Printful items to `POST /orders`.
 * Respects `PRINTFUL_CONFIRM_ORDERS` ("false" creates a safe draft order).
 * Printful caps `external_id` at 32 characters (`[A-Za-z0-9_-]`) and takes
 * `confirm` as a query parameter (`?confirm=true|false`).
 */
export async function createPrintfulOrder(env, { sessionId, recipient, items }) {
  const confirm =
    String(env.PRINTFUL_CONFIRM_ORDERS || "false").toLowerCase() === "true";
  const externalId = String(sessionId || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(-32);

  const payload = {
    ...(externalId ? { external_id: externalId } : {}),
    recipient: {
      name: recipient.name,
      address1: recipient.line1,
      ...(recipient.line2 ? { address2: recipient.line2 } : {}),
      city: recipient.city,
      state_code: recipient.state,
      country_code: recipient.country || "US",
      zip: recipient.postalCode,
      ...(recipient.email ? { email: recipient.email } : {}),
      ...(recipient.phone ? { phone: recipient.phone } : {}),
    },
    items: items.map((item) => ({
      sync_variant_id: item.syncVariantId,
      quantity: item.quantity,
    })),
  };

  const res = await fetch(`${PRINTFUL_API_BASE}/orders?confirm=${confirm}`, {
    method: "POST",
    headers: printfulHeaders(env),
    body: JSON.stringify(payload),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      json?.error?.message || `Printful order creation failed (HTTP ${res.status})`
    );
  }

  return json?.result || null;
}
