import { isPlaceholderPrice, WORKER_CATALOG } from "./catalog.js";

const STRIPE_SESSIONS_URL = "https://api.stripe.com/v1/checkout/sessions";
const MAX_LINE_ITEMS = 20;
const MAX_QTY_PER_LINE = 10;

function parseAllowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "https://pplclimb.ing,http://localhost:1337")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function getCorsHeaders(requestOrigin, allowedOrigins) {
  const allowOrigin =
    requestOrigin && allowedOrigins.includes(requestOrigin)
      ? requestOrigin
      : allowedOrigins[0] || "*";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders,
    },
  });
}

function resolveReturnOrigin(requestOrigin, allowedOrigins) {
  if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
    return requestOrigin;
  }
  return allowedOrigins[0] || "https://pplclimb.ing";
}

function resolveCancelUrl(rawCancelUrl, fallbackOrigin, allowedOrigins) {
  if (typeof rawCancelUrl === "string" && rawCancelUrl) {
    try {
      const parsed = new URL(rawCancelUrl);
      if (allowedOrigins.includes(parsed.origin)) {
        return parsed.toString();
      }
    } catch {
      // Fall back to default shop URL
    }
  }
  return `${fallbackOrigin}/shop`;
}

async function handleCheckout(request, env, corsHeaders, allowedOrigins) {
  if (!env.STRIPE_SECRET_KEY || env.STRIPE_SECRET_KEY.includes("replace_with")) {
    return jsonResponse(
      { error: "STRIPE_SECRET_KEY is not configured on the checkout worker." },
      500,
      corsHeaders
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400, corsHeaders);
  }

  const rawItems = Array.isArray(body?.items) ? body.items : [];
  if (rawItems.length === 0 || rawItems.length > MAX_LINE_ITEMS) {
    return jsonResponse(
      { error: "Cart must contain between 1 and 20 line items." },
      400,
      corsHeaders
    );
  }

  // Merge duplicate (slug, size) entries and validate against server catalog.
  const mergedLines = new Map();
  for (const entry of rawItems) {
    const slug = typeof entry?.slug === "string" ? entry.slug : "";
    const size = typeof entry?.size === "string" ? entry.size : "";
    const quantity = Number.parseInt(entry?.quantity, 10);

    const product = WORKER_CATALOG[slug];
    if (!product) {
      return jsonResponse({ error: `Unknown item: ${slug}` }, 400, corsHeaders);
    }
    if (!product.available) {
      return jsonResponse(
        { error: `Item "${slug}" is currently unavailable.` },
        400,
        corsHeaders
      );
    }

    const priceId = product.prices?.[size];
    if (!priceId) {
      return jsonResponse(
        { error: `Invalid size "${size}" for "${slug}".` },
        400,
        corsHeaders
      );
    }
    if (isPlaceholderPrice(priceId)) {
      return jsonResponse(
        {
          error: `Stripe price ID is still a placeholder for ${slug} (${size}). Update workers/checkout/src/catalog.js.`,
        },
        503,
        corsHeaders
      );
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_LINE) {
      return jsonResponse(
        { error: `Invalid quantity for "${slug}".` },
        400,
        corsHeaders
      );
    }

    const key = `${slug}:${size}`;
    const existing = mergedLines.get(key);
    mergedLines.set(key, {
      slug,
      size,
      priceId,
      quantity: Math.min(MAX_QTY_PER_LINE, (existing?.quantity || 0) + quantity),
    });
  }

  const requestOrigin = request.headers.get("Origin");
  const returnOrigin = resolveReturnOrigin(requestOrigin, allowedOrigins);
  const successUrl = `${returnOrigin}/thanks?session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = resolveCancelUrl(
    body?.cancelUrl,
    returnOrigin,
    allowedOrigins
  );

  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", successUrl);
  form.set("cancel_url", cancelUrl);
  form.set("shipping_address_collection[allowed_countries][0]", "US");

  const lines = Array.from(mergedLines.values());
  lines.forEach((line, index) => {
    form.set(`line_items[${index}][price]`, line.priceId);
    form.set(`line_items[${index}][quantity]`, String(line.quantity));
  });

  form.set(
    "metadata[order_items]",
    lines.map((l) => `${l.slug}:${l.size}x${l.quantity}`).join(", ")
  );

  const stripeRes = await fetch(STRIPE_SESSIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });

  const stripePayload = await stripeRes.json().catch(() => ({}));
  if (!stripeRes.ok || !stripePayload?.url) {
    return jsonResponse(
      {
        error:
          stripePayload?.error?.message ||
          "Stripe rejected the Checkout Session request.",
      },
      502,
      corsHeaders
    );
  }

  return jsonResponse({ url: stripePayload.url }, 200, corsHeaders);
}

const worker = {
  async fetch(request, env) {
    const allowedOrigins = parseAllowedOrigins(env);
    const requestOrigin = request.headers.get("Origin");
    const corsHeaders = getCorsHeaders(requestOrigin, allowedOrigins);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (requestOrigin && !allowedOrigins.includes(requestOrigin)) {
      return jsonResponse({ error: "Origin not allowed." }, 403, corsHeaders);
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    if (request.method === "POST" && url.pathname === "/checkout") {
      return handleCheckout(request, env, corsHeaders, allowedOrigins);
    }

    return jsonResponse({ error: "Not found." }, 404, corsHeaders);
  },
};

export default worker;
