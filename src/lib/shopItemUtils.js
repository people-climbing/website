import { createElement } from "react";

const DEFAULT_SIZES = [
  { value: "s", label: "S" },
  { value: "m", label: "M" },
  { value: "l", label: "L" },
  { value: "xl", label: "XL" },
];

const SIZE_ALIASES = {
  small: "s",
  medium: "m",
  large: "l",
  xlarge: "xl",
  "x-large": "xl",
};

const SIZE_LABELS = {
  xs: "XS",
  s: "S",
  m: "M",
  l: "L",
  xl: "XL",
  "2xl": "2XL",
  "3xl": "3XL",
};

const CREDIT_PREFIX_RE = /^art\s+by\b|^designed?\s+by\b|^photo\s+by\b|^by\b/i;

export function normalizeSizeValue(rawSize) {
  if (typeof rawSize !== "string" && typeof rawSize !== "number") return null;
  const key = String(rawSize).trim().toLowerCase();
  if (!key) return null;
  return SIZE_ALIASES[key] || key;
}

export function resolveSizeOptions(itemSizes) {
  if (!Array.isArray(itemSizes) || itemSizes.length === 0) {
    return DEFAULT_SIZES;
  }
  return itemSizes.map((raw) => {
    const key = normalizeSizeValue(raw) || String(raw).toLowerCase();
    return {
      value: key,
      label: SIZE_LABELS[key] || String(raw),
    };
  });
}

function formatCreditLabel(raw) {
  return CREDIT_PREFIX_RE.test(raw) ? raw : `designed by ${raw}`;
}

function findHandleMatch(text) {
  const match = String(text || "").match(/@([a-z0-9._]+)/i);
  if (!match || match.index === undefined) return null;
  const handle = match[1].replace(/\.+$/, "");
  if (!handle) return null;
  const tag = `@${handle}`;
  return {
    handle,
    tag,
    index: match.index,
    href: `https://www.instagram.com/${handle}/`,
  };
}

function splitCreditLink(label, href) {
  if (!href) return { prefix: label, linkText: "", suffix: "", href: null };
  const handleMatch = findHandleMatch(label);
  if (handleMatch) {
    return {
      prefix: label.slice(0, handleMatch.index),
      linkText: handleMatch.tag,
      suffix: label.slice(handleMatch.index + handleMatch.tag.length),
      href,
    };
  }
  return { prefix: "", linkText: label, suffix: "", href };
}

export function resolveArtCredit(artCredit) {
  if (!artCredit) return null;
  if (typeof artCredit === "string") {
    const trimmed = artCredit.trim();
    if (!trimmed) return null;
    const label = formatCreditLabel(trimmed);
    const href = findHandleMatch(label)?.href || null;
    return splitCreditLink(label, href);
  }
  if (typeof artCredit === "object") {
    const raw = (artCredit.label || artCredit.text || artCredit.handle || "").trim();
    if (!raw) return null;
    const label = formatCreditLabel(raw);
    const hasExplicitHref = "href" in artCredit;
    const href = hasExplicitHref
      ? artCredit.href || null
      : findHandleMatch(
          artCredit.handle ? `@${artCredit.handle.replace(/^@/, "")}` : label
        )?.href || null;
    return splitCreditLink(label, href);
  }
  return null;
}

function renderLinkedSegment(text, keyPrefix, linkClassName) {
  const parts = String(text || "").split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\//.test(part)) {
      const cleaned = part.replace(/[.,!?;:)]+$/, "");
      const displayLabel = cleaned
        .replace(/^https?:\/\//i, "")
        .replace(/\/$/, "");
      const trailing = part.slice(cleaned.length);
      return createElement(
        "span",
        { key: `${keyPrefix}-url-${idx}` },
        createElement(
          "a",
          {
            href: cleaned,
            target: "_blank",
            rel: "noopener noreferrer",
            className: linkClassName,
          },
          displayLabel
        ),
        trailing
      );
    }
    return part;
  });
}

export function renderLinkedText(text, linkClassName) {
  const parts = String(text || "").split(/(\*[^*\n][^*]*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return createElement(
        "em",
        { key: `em-${idx}` },
        renderLinkedSegment(part.slice(1, -1), `em-${idx}`, linkClassName)
      );
    }
    return renderLinkedSegment(part, `seg-${idx}`, linkClassName);
  });
}
