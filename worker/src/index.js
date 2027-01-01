import {
  decrementStockAtomic,
  getAllStock,
  getSelfFulfilledItem,
} from "./catalog.js";
import {
  notifyOwnerSelfFulfilledOrder,
  sendCustomerShippedEmail,
} from "./email.js";
import {
  createPrintfulOrder,
  fetchPrintfulSyncVariant,
} from "./printful.js";
import {
  createStripeCheckoutSession,
  decodeCartMetadata,
  hmacSha256Hex,
  timingSafeEqual,
  verifyStripeWebhookSignature,
} from "./stripe.js";

const MAX_CART_ENTRIES = 20;
const MAX_QTY_PER_ITEM = 10;
const MAX_CHECKOUT_BODY_BYTES = 16 * 1024;
const CHECKOUT_RATE_LIMIT_MAX = 12;
const CHECKOUT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_KEYS = 1000;

const checkoutRateBuckets = new Map();

function checkCheckoutRateLimit(request) {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown";
  const now = Date.now();

  if (checkoutRateBuckets.size >= RATE_LIMIT_MAX_KEYS) {
    for (const [key, bucket] of checkoutRateBuckets.entries()) {
      if (now >= bucket.resetAt) checkoutRateBuckets.delete(key);
    }
    if (checkoutRateBuckets.size >= RATE_LIMIT_MAX_KEYS) {
      const oldestKey = checkoutRateBuckets.keys().next().value;
      if (oldestKey !== undefined) checkoutRateBuckets.delete(oldestKey);
    }
  }

  const entry = checkoutRateBuckets.get(ip);
  if (!entry || now >= entry.resetAt) {
    checkoutRateBuckets.set(ip, {
      count: 1,
      resetAt: now + CHECKOUT_RATE_LIMIT_WINDOW_MS,
    });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= CHECKOUT_RATE_LIMIT_MAX) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function parseAllowedOrigins(env) {
  return String(
    env.ALLOWED_ORIGINS || "https://pplclimb.ing,https://www.pplclimb.ing"
  )
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

function getCorsHeaders(request, allowedOrigins) {
  const origin = request.headers.get("Origin");
  const allowOrigin =
    origin && allowedOrigins.includes(origin)
      ? origin
      : allowedOrigins[0] || "https://pplclimb.ing";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function jsonResponse(data, status, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function resolveSafeOrigin(candidateUrl, env, allowedOrigins) {
  const fallback = (
    env.SITE_ORIGIN ||
    allowedOrigins[0] ||
    "https://pplclimb.ing"
  ).replace(/\/+$/, "");
  if (!candidateUrl) return fallback;
  try {
    const parsed = new URL(candidateUrl);
    if (allowedOrigins.includes(parsed.origin)) {
      return parsed.origin;
    }
  } catch {
    // Ignore invalid URL
  }
  return fallback;
}

function resolveSafeCancelUrl(candidateUrl, fallbackOrigin, allowedOrigins) {
  if (candidateUrl) {
    try {
      const parsed = new URL(candidateUrl);
      if (allowedOrigins.includes(parsed.origin)) {
        return parsed.toString();
      }
    } catch {
      // Fall back below
    }
  }
  return `${fallbackOrigin}/shop`;
}

function resolveSafeImageUrl(candidateUrl, allowedOrigins) {
  if (!candidateUrl || typeof candidateUrl !== "string") return null;
  try {
    const parsed = new URL(candidateUrl.trim());
    if (parsed.protocol === "https:" && allowedOrigins.includes(parsed.origin)) {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return null;
}

function buildSelfFulfilledSku(item) {
  const slug = String(item.slug || "").toLowerCase().trim();
  const style = String(item.style || "").toLowerCase().trim();
  const size = String(item.size || "").toLowerCase().trim();
  return style ? `${slug}::${style}::${size}` : `${slug}::${size}`;
}

async function handleCreateCheckoutSession(
  request,
  env,
  corsHeaders,
  allowedOrigins
) {
  if (!env.STRIPE_SECRET_KEY) {
    return jsonResponse(
      { error: "Stripe checkout is not configured on the server." },
      500,
      corsHeaders
    );
  }

  const rate = checkCheckoutRateLimit(request);
  if (!rate.allowed) {
    return jsonResponse(
      { error: "Too many checkout requests. Please wait a moment and try again." },
      429,
      { ...corsHeaders, "Retry-After": String(rate.retryAfterSec) }
    );
  }

  const contentLength = Number.parseInt(
    request.headers.get("Content-Length") || "0",
    10
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_CHECKOUT_BODY_BYTES) {
    return jsonResponse({ error: "Request body too large." }, 413, corsHeaders);
  }

  let body;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_CHECKOUT_BODY_BYTES) {
      return jsonResponse({ error: "Request body too large." }, 413, corsHeaders);
    }
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const rawItems = Array.isArray(body?.items) ? body.items : [];
  if (rawItems.length === 0) {
    return jsonResponse({ error: "Your cart is empty." }, 400, corsHeaders);
  }
  if (rawItems.length > MAX_CART_ENTRIES) {
    return jsonResponse(
      { error: `Too many items in cart (max ${MAX_CART_ENTRIES}).` },
      400,
      corsHeaders
    );
  }

  // Merge duplicate entries and enforce per-item cap after merging
  const printfulQtyByVariant = new Map();
  const selfFulfilledQtyBySku = new Map();
  const clientImageByKey = new Map();

  for (const item of rawItems) {
    const quantity = Math.max(
      1,
      Math.min(MAX_QTY_PER_ITEM, Number.parseInt(item?.quantity, 10) || 1)
    );
    if (item?.printfulSyncVariantId) {
      const vid = Number.parseInt(String(item.printfulSyncVariantId), 10);
      if (!Number.isFinite(vid) || vid <= 0) {
        return jsonResponse({ error: "Invalid Printful item in cart." }, 400, corsHeaders);
      }
      printfulQtyByVariant.set(
        vid,
        Math.min(MAX_QTY_PER_ITEM, (printfulQtyByVariant.get(vid) || 0) + quantity)
      );
      const safeImage = resolveSafeImageUrl(item.image, allowedOrigins);
      if (safeImage) {
        clientImageByKey.set(`pf:${vid}`, safeImage);
      }
    } else {
      const sku = buildSelfFulfilledSku(item);
      selfFulfilledQtyBySku.set(
        sku,
        Math.min(MAX_QTY_PER_ITEM, (selfFulfilledQtyBySku.get(sku) || 0) + quantity)
      );
    }
  }

  const lineItems = [];
  const manifest = [];
  const siteOrigin = resolveSafeOrigin(
    body?.origin || request.headers.get("Origin"),
    env,
    allowedOrigins
  );

  if (printfulQtyByVariant.size > 0 && !env.PRINTFUL_API_KEY) {
    return jsonResponse(
      { error: "Printful fulfillment is not configured on the server." },
      500,
      corsHeaders
    );
  }

  // Verify Printful variants and live D1 stock in parallel
  const printfulEntries = Array.from(printfulQtyByVariant.entries());
  const [printfulResults, stockMap] = await Promise.all([
    printfulEntries.length > 0
      ? Promise.all(
          printfulEntries.map(([variantId, quantity]) =>
            fetchPrintfulSyncVariant(env, variantId).then(
              (variant) => ({ ok: true, variantId, quantity, variant }),
              (err) => ({ ok: false, err })
            )
          )
        )
      : Promise.resolve([]),
    selfFulfilledQtyBySku.size > 0 ? getAllStock(env.DB) : Promise.resolve(null),
  ]);

  // 1. Verify Printful items server-side
  for (const result of printfulResults) {
    if (!result.ok) {
      return jsonResponse(
        { error: result.err?.message || "Unable to verify item availability." },
        400,
        corsHeaders
      );
    }

    const { variantId, quantity, variant } = result;
    const displayName = variant.size
      ? `${variant.name} (${variant.size})`
      : variant.name;
    const imageUrl = variant.image || clientImageByKey.get(`pf:${variantId}`);

    lineItems.push({
      quantity,
      price_data: {
        currency: variant.currency || "usd",
        unit_amount: variant.unitAmountCents,
        product_data: {
          name: displayName,
          ...(imageUrl ? { images: [imageUrl] } : {}),
        },
      },
    });

    manifest.push({
      t: "pf",
      v: variant.syncVariantId,
      q: quantity,
    });
  }

  // 2. Verify self-fulfilled items & live D1 stock
  if (selfFulfilledQtyBySku.size > 0) {
    for (const [sku, quantity] of selfFulfilledQtyBySku.entries()) {
      const catalogItem = getSelfFulfilledItem(sku);
      if (!catalogItem) {
        return jsonResponse(
          { error: `Item "${sku}" is not available for checkout.` },
          400,
          corsHeaders
        );
      }

      const availableStock = stockMap[sku] ?? 0;
      if (availableStock <= 0) {
        return jsonResponse(
          { error: `"${catalogItem.title} (${catalogItem.sizeLabel})" is sold out.` },
          409,
          corsHeaders
        );
      }
      if (quantity > availableStock) {
        return jsonResponse(
          {
            error: `Only ${availableStock} left for "${catalogItem.title} (${catalogItem.sizeLabel})".`,
          },
          409,
          corsHeaders
        );
      }

      const label = `${catalogItem.title} (${catalogItem.sizeLabel})`;
      lineItems.push({
        quantity,
        price_data: {
          currency: catalogItem.currency || "usd",
          unit_amount: catalogItem.unitAmountCents,
          product_data: {
            name: label,
            ...(catalogItem.image ? { images: [catalogItem.image] } : {}),
          },
        },
      });

      manifest.push({
        t: "sf",
        k: sku,
        q: quantity,
        n: label,
      });
    }
  }

  const cancelUrl = resolveSafeCancelUrl(
    body?.cancelUrl,
    siteOrigin,
    allowedOrigins
  );
  const successUrl = `${siteOrigin}/thanks?session_id={CHECKOUT_SESSION_ID}`;
  const uiMode = body?.uiMode === "elements" ? "elements" : "hosted";

  try {
    const session = await createStripeCheckoutSession({
      secretKey: env.STRIPE_SECRET_KEY,
      lineItems,
      manifest,
      successUrl,
      cancelUrl,
      automaticTax: String(env.STRIPE_AUTOMATIC_TAX || "false").toLowerCase() === "true",
      uiMode,
    });

    return jsonResponse(
      {
        url: session.url || null,
        clientSecret: session.client_secret || null,
        sessionId: session.id,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    console.error("[worker] Stripe checkout creation failed:", err);
    return jsonResponse(
      { error: "Failed to start checkout. Please try again." },
      502,
      corsHeaders
    );
  }
}

function extractRecipientFromSession(session) {
  const shipping =
    session?.collected_information?.shipping_details ||
    session?.shipping_details ||
    null;
  const addr = shipping?.address || session?.customer_details?.address || {};
  return {
    name: shipping?.name || session?.customer_details?.name || "Customer",
    email: session?.customer_details?.email || session?.customer_email || null,
    phone: session?.customer_details?.phone || null,
    line1: addr.line1 || "",
    line2: addr.line2 || "",
    city: addr.city || "",
    state: addr.state || "",
    postalCode: addr.postal_code || "",
    country: addr.country || "US",
  };
}

async function handleStripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    return jsonResponse({ error: "STRIPE_WEBHOOK_SECRET not configured." }, 500);
  }

  const rawBody = await request.text();
  const sigHeader = request.headers.get("stripe-signature");
  const valid = await verifyStripeWebhookSignature(
    rawBody,
    sigHeader,
    env.STRIPE_WEBHOOK_SECRET
  );

  if (!valid) {
    return jsonResponse({ error: "Invalid Stripe signature." }, 400);
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Malformed event JSON." }, 400);
  }

  if (event.type !== "checkout.session.completed") {
    return jsonResponse({ received: true, ignored: event.type }, 200);
  }

  const session = event.data?.object;
  const sessionId = session?.id;
  if (!sessionId) {
    return jsonResponse({ error: "Missing session ID." }, 400);
  }

  if (session.payment_status && session.payment_status !== "paid") {
    return jsonResponse({ received: true, status: session.payment_status }, 200);
  }

  const recipient = extractRecipientFromSession(session);
  const manifest = decodeCartMetadata(session.metadata);
  if (manifest.length === 0) {
    console.warn(`[worker] Session ${sessionId} has no cart manifest metadata.`);
    return jsonResponse({ received: true, emptyManifest: true }, 200);
  }

  // Idempotency lock in D1 so Stripe webhook retries never duplicate Printful orders or stock decrements
  if (env.DB) {
    const insertResult = await env.DB.prepare(
      "INSERT OR IGNORE INTO processed_sessions (session_id, status, customer_email) VALUES (?, 'processing', ?)"
    )
      .bind(sessionId, recipient.email || null)
      .run();

    if ((insertResult?.meta?.changes || 0) === 0) {
      console.info(`[worker] Duplicate Stripe webhook ignored for ${sessionId}`);
      return jsonResponse({ received: true, duplicate: true }, 200);
    }
  }

  const printfulItems = manifest
    .filter((entry) => entry.t === "pf")
    .map((entry) => ({
      syncVariantId: entry.v,
      quantity: entry.q,
    }));

  const selfFulfilledItems = manifest
    .filter((entry) => entry.t === "sf")
    .map((entry) => ({
      sku: entry.k,
      quantity: entry.q,
      label: entry.n,
    }));

  let printfulOrderId = null;

  try {
    if (printfulItems.length > 0) {
      const order = await createPrintfulOrder(env, {
        sessionId,
        recipient,
        items: printfulItems,
      });
      printfulOrderId = order?.id ? String(order.id) : null;
      console.info(
        `[worker] Created Printful order ${printfulOrderId || "(unknown)"} for ${sessionId}`
      );
    }

    const oversoldItems = [];
    if (env.DB) {
      for (const item of selfFulfilledItems) {
        const result = await decrementStockAtomic(
          env.DB,
          item.sku,
          item.quantity
        );
        if (result.oversold) {
          oversoldItems.push(item);
        }
      }
      await env.DB.prepare(
        "UPDATE processed_sessions SET status = 'completed', printful_order_id = ? WHERE session_id = ?"
      )
        .bind(printfulOrderId, sessionId)
        .run();
    }

    if (selfFulfilledItems.length > 0) {
      try {
        await notifyOwnerSelfFulfilledOrder(env, {
          sessionId,
          recipient,
          items: selfFulfilledItems,
          amountTotalCents: session.amount_total,
          oversoldItems,
        });
      } catch (emailErr) {
        console.warn(
          `[worker] Self-fulfilled email alert failed for ${sessionId}:`,
          emailErr
        );
      }
    }

    return jsonResponse(
      {
        received: true,
        printfulOrderId,
        selfFulfilledCount: selfFulfilledItems.length,
      },
      200
    );
  } catch (err) {
    console.error(`[worker] Fulfillment failed for ${sessionId}:`, err);
    // Release idempotency lock only if Printful didn't already create an order
    if (env.DB && !printfulOrderId) {
      await env.DB.prepare("DELETE FROM processed_sessions WHERE session_id = ?")
        .bind(sessionId)
        .run();
    }
    return jsonResponse(
      { error: err?.message || "Fulfillment failed." },
      500
    );
  }
}

async function verifyPrintfulWebhookAuth(request, rawBody, secret) {
  const hmacHeader = request.headers.get("x-pf-signature");
  if (hmacHeader) {
    const expectedHex = await hmacSha256Hex(secret, rawBody);
    if (timingSafeEqual(hmacHeader.trim().toLowerCase(), expectedHex)) {
      return true;
    }
  }

  const headerSecret = request.headers.get("x-webhook-secret");
  if (headerSecret && timingSafeEqual(headerSecret, secret)) {
    return true;
  }

  const url = new URL(request.url);
  const querySecret = url.searchParams.get("secret") || "";
  return Boolean(querySecret) && timingSafeEqual(querySecret, secret);
}

async function handlePrintfulWebhook(request, env) {
  if (!env.PRINTFUL_WEBHOOK_SECRET) {
    return jsonResponse(
      { error: "Printful webhook secret is not configured." },
      503
    );
  }

  const rawBody = await request.text();
  const authorized = await verifyPrintfulWebhookAuth(
    request,
    rawBody,
    String(env.PRINTFUL_WEBHOOK_SECRET)
  );
  if (!authorized) {
    return jsonResponse({ error: "Unauthorized webhook." }, 401);
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Invalid JSON." }, 400);
  }

  if (event?.type !== "package_shipped") {
    return jsonResponse({ received: true, ignored: event?.type || "unknown" }, 200);
  }

  const order = event.data?.order || {};
  const shipment = event.data?.shipment || {};
  const recipient = order.recipient || {};
  const orderId = order.id ? String(order.id) : null;
  let targetEmail = recipient.email || null;

  if (env.DB) {
    if (!orderId) {
      return jsonResponse({ received: true, ignored: "missing_order_id" }, 200);
    }

    // Verify this Printful order originated from our checkout Worker and pin recipient email
    const sessionRow = await env.DB.prepare(
      "SELECT customer_email FROM processed_sessions WHERE printful_order_id = ? LIMIT 1"
    )
      .bind(orderId)
      .first();

    if (!sessionRow) {
      console.warn(
        `[worker] Ignoring package_shipped for unrecognized Printful order ${orderId}`
      );
      return jsonResponse({ received: true, ignored: "unknown_order" }, 200);
    }

    if (sessionRow.customer_email) {
      targetEmail = sessionRow.customer_email;
    }

    // Deduplicate shipped emails per (order, tracking number)
    const dedupKey = `${orderId}:${shipment.tracking_number || "shipped"}`;
    try {
      const inserted = await env.DB.prepare(
        "INSERT OR IGNORE INTO shipped_notifications (dedup_key, printful_order_id) VALUES (?, ?)"
      )
        .bind(dedupKey, orderId)
        .run();
      if ((inserted?.meta?.changes || 0) === 0) {
        return jsonResponse({ received: true, duplicate: true }, 200);
      }
    } catch (dedupErr) {
      // Non-fatal if `shipped_notifications` table hasn't been initialized yet
      console.warn(
        "[worker] Shipped notification dedup table unavailable:",
        dedupErr?.message || dedupErr
      );
    }
  }

  await sendCustomerShippedEmail(env, {
    email: targetEmail,
    name: recipient.name,
    carrier: shipment.carrier || shipment.service,
    trackingNumber: shipment.tracking_number,
    trackingUrl: shipment.tracking_url,
  });

  return jsonResponse({ received: true, shipped: true }, 200);
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedOrigins = parseAllowedOrigins(env);
    const corsHeaders = getCorsHeaders(request, allowedOrigins);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    if (request.method === "GET" && url.pathname === "/stock") {
      const stock = await getAllStock(env.DB);
      return jsonResponse({ stock }, 200, corsHeaders);
    }

    if (request.method === "POST" && url.pathname === "/create-checkout-session") {
      return handleCreateCheckoutSession(
        request,
        env,
        corsHeaders,
        allowedOrigins
      );
    }

    if (request.method === "POST" && url.pathname === "/webhooks/stripe") {
      return handleStripeWebhook(request, env);
    }

    if (request.method === "POST" && url.pathname === "/webhooks/printful") {
      return handlePrintfulWebhook(request, env);
    }

    return jsonResponse({ error: "Not found" }, 404, corsHeaders);
  },
};

export default worker;
