/**
 * Lightweight Resend email sender (no-op if RESEND_API_KEY isn't configured yet).
 */
export async function sendEmail(env, { to, subject, text, html }) {
  if (!env.RESEND_API_KEY || !to) {
    console.info(`[worker] Skipping email ("${subject}") — RESEND_API_KEY or recipient not set.`);
    return false;
  }

  const from = env.EMAIL_FROM || "ppl climbing <orders@pplclimb.ing>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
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
  { sessionId, recipient, items, amountTotalCents }
) {
  if (!env.OWNER_EMAIL) return false;

  const itemLines = items
    .map((item) => `- ${item.quantity}x ${item.label || item.sku}`)
    .join("\n");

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

  return sendEmail(env, {
    to: env.OWNER_EMAIL,
    subject: `[ppl] pack & ship order (${items.map((i) => `${i.quantity}x ${i.label || i.sku}`).join(", ")})`,
    text,
  });
}

export async function sendCustomerShippedEmail(
  env,
  { email, name, carrier, trackingNumber, trackingUrl }
) {
  if (!email) return false;

  const greeting = name ? `hey ${name.toLowerCase()},` : "hey,";
  const text = [
    greeting,
    "",
    "your ppl climbing order just shipped!",
    "",
    carrier ? `carrier: ${carrier}` : null,
    trackingNumber ? `tracking number: ${trackingNumber}` : null,
    trackingUrl ? `track package: ${trackingUrl}` : null,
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
