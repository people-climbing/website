const ALLOWED_TRACKING_DOMAINS = [
  "usps.com",
  "ups.com",
  "ups-mi.net",
  "fedex.com",
  "dhl.com",
  "dhlglobalmail.com",
  "ontrac.com",
  "lasership.com",
  "printful.com",
  "aftership.com",
  "parcelsapp.com",
  "17track.net",
  "royalmail.com",
  "canadapost-postescanada.ca",
  "auspost.com.au",
  "asendiausa.com",
  "osmworldwide.com",
  "pb.com",
  "pitneybowes.com",
  "stamps.com",
  "shippo.com",
  "goshippo.com",
  "easypost.com",
];

function sanitizeHeaderValue(value, maxLength = 180) {
  return String(value || "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function sanitizeTrackingUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const allowed = ALLOWED_TRACKING_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    return allowed ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Lightweight Resend email sender (no-op if RESEND_API_KEY isn't configured yet).
 */
export async function sendEmail(env, { to, subject, text, html }) {
  if (!env.RESEND_API_KEY || !to) {
    console.info(`[worker] Skipping email ("${subject}") — RESEND_API_KEY or recipient not set.`);
    return false;
  }

  const from = env.EMAIL_FROM || "ppl climbing <orders@pplclimb.ing>";
  const cleanSubject = sanitizeHeaderValue(subject);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject: cleanSubject,
      text,
      ...(html ? { html } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.warn(`[worker] Resend email failed (${res.status}):`, body);
    return false;
  }

  return true;
}

export async function notifyOwnerSelfFulfilledOrder(
  env,
  { sessionId, recipient, items, amountTotalCents, oversoldItems = [] }
) {
  if (!env.OWNER_EMAIL) return false;

  const itemLines = items
    .map((item) => `- ${item.quantity}x ${item.label || item.sku}`)
    .join("\n");

  const oversellNotice =
    oversoldItems.length > 0
      ? [
          "WARNING: INVENTORY OVERSELL DETECTED (concurrent checkout race)!",
          ...oversoldItems.map(
            (item) => `- ${item.quantity}x ${item.label || item.sku} exceeded remaining D1 stock`
          ),
          "Review stock and refund/contact buyer if needed.",
          "",
        ]
      : [];

  const addrLines = [
    recipient.name,
    recipient.line1,
    recipient.line2,
    `${recipient.city}, ${recipient.state} ${recipient.postalCode}`,
    recipient.country || "US",
  ]
    .filter(Boolean)
    .join("\n");

  const totalStr =
    typeof amountTotalCents === "number"
      ? `$${(amountTotalCents / 100).toFixed(2)}`
      : "";

  const text = [
    ...oversellNotice,
    "new self-fulfilled order on pplclimb.ing!",
    "",
    `stripe session: ${sessionId}`,
    totalStr ? `order total: ${totalStr}` : null,
    recipient.email ? `buyer email: ${recipient.email}` : null,
    "",
    "items to pack & ship:",
    itemLines,
    "",
    "ship to:",
    addrLines,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const subjectPrefix = oversoldItems.length > 0 ? "[ppl][OVERSELL ALERT]" : "[ppl]";
  return sendEmail(env, {
    to: env.OWNER_EMAIL,
    subject: `${subjectPrefix} pack & ship order (${items.map((i) => `${i.quantity}x ${i.label || i.sku}`).join(", ")})`,
    text,
  });
}

export async function sendCustomerShippedEmail(
  env,
  { email, name, carrier, trackingNumber, trackingUrl }
) {
  if (!email) return false;

  const safeCarrier = sanitizeHeaderValue(carrier, 80);
  const safeTrackingNumber = sanitizeHeaderValue(trackingNumber, 80);
  const safeTrackingUrl = sanitizeTrackingUrl(trackingUrl);
  const safeName = sanitizeHeaderValue(name, 80);

  const greeting = safeName ? `hey ${safeName.toLowerCase()},` : "hey,";
  const text = [
    greeting,
    "",
    "your ppl climbing order just shipped!",
    "",
    safeCarrier ? `carrier: ${safeCarrier}` : null,
    safeTrackingNumber ? `tracking number: ${safeTrackingNumber}` : null,
    safeTrackingUrl ? `track package: ${safeTrackingUrl}` : null,
    "",
    "thanks for supporting ppl!",
    "https://pplclimb.ing",
  ]
    .filter((line) => line !== null)
    .join("\n");

  return sendEmail(env, {
    to: email,
    subject: "your ppl climbing order shipped",
    text,
  });
}
