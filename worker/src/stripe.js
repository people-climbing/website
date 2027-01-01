const STRIPE_API_BASE = "https://api.stripe.com/v1";
const METADATA_CHUNK_SIZE = 450;
const TEXT_ENCODER = new TextEncoder();

/**
 * Encode a nested JS object into Stripe's `application/x-www-form-urlencoded`
 * bracket notation (e.g. `line_items[0][quantity]=2`).
 */
function appendFormParams(params, value, prefix) {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => {
      appendFormParams(params, item, `${prefix}[${idx}]`);
    });
    return;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      appendFormParams(params, v, prefix ? `${prefix}[${k}]` : k);
    }
    return;
  }
  params.append(prefix, String(value));
}

function encodeCartMetadata(manifest) {
  const serialized = JSON.stringify(manifest);
  const metadata = {};
  let index = 0;
  for (let offset = 0; offset < serialized.length; offset += METADATA_CHUNK_SIZE) {
    metadata[`cart_${index}`] = serialized.slice(
      offset,
      offset + METADATA_CHUNK_SIZE
    );
    index += 1;
  }
  metadata.cart_chunks = String(index);
  return metadata;
}

export function decodeCartMetadata(metadata = {}) {
  const count = Number.parseInt(metadata.cart_chunks || "0", 10);
  if (!count) return [];
  let joined = "";
  for (let i = 0; i < count; i++) {
    joined += metadata[`cart_${i}`] || "";
  }
  try {
    const parsed = JSON.parse(joined);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Create a Stripe Checkout Session with Free US Shipping and server-verified
 * line items.
 */
export async function createStripeCheckoutSession({
  secretKey,
  lineItems,
  manifest,
  successUrl,
  cancelUrl,
  automaticTax = false,
  uiMode = "hosted",
}) {
  const isElements = uiMode === "elements";
  const payload = {
    mode: "payment",
    billing_address_collection: "auto",
    shipping_address_collection: {
      allowed_countries: ["US"],
    },
    shipping_options: [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          fixed_amount: {
            amount: 0,
            currency: "usd",
          },
          display_name: "Free US Shipping",
        },
      },
    ],
    line_items: lineItems,
    metadata: encodeCartMetadata(manifest),
  };

  if (isElements) {
    payload.ui_mode = "elements";
    payload.return_url = successUrl;
  } else {
    payload.success_url = successUrl;
    payload.cancel_url = cancelUrl;
  }

  if (automaticTax) {
    payload.automatic_tax = { enabled: true };
  }

  const body = new URLSearchParams();
  appendFormParams(body, payload, "");

  const headers = {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (isElements) {
    headers["Stripe-Version"] = "2026-03-25.dahlia";
  }

  const res = await fetch(`${STRIPE_API_BASE}/checkout/sessions`, {
    method: "POST",
    headers,
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Stripe HTTP ${res.status}`;
    throw new Error(message);
  }

  return data;
}

export function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSha256Hex(secret, message) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    TEXT_ENCODER.encode(message)
  );
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Verify Stripe's `Stripe-Signature` header (`t=...,v1=...`) using Web Crypto
 * HMAC-SHA256 with a 5-minute replay tolerance window.
 */
export async function verifyStripeWebhookSignature(
  rawBody,
  signatureHeader,
  webhookSecret,
  toleranceSeconds = 300
) {
  if (!signatureHeader || !webhookSecret) return false;

  const parts = signatureHeader.split(",").map((s) => s.trim());
  let timestamp = null;
  const signatures = [];

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx);
    const val = part.slice(eqIdx + 1);
    if (key === "t") timestamp = val;
    if (key === "v1") signatures.push(val);
  }

  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > toleranceSeconds) {
    return false;
  }

  const expectedHex = await hmacSha256Hex(
    webhookSecret,
    `${timestamp}.${rawBody}`
  );

  return signatures.some((sig) => timingSafeEqual(sig, expectedHex));
}
