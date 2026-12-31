import { notFound } from "next/navigation";
import ShopItem from "@/components/shop/ShopItem";
import { getAllShopItems, getCatalogItemContext } from "@/lib/catalog";

const SITE_URL = "https://pplclimb.ing";

function cleanMetaText(raw) {
  return String(raw || "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumericPrice(priceStr) {
  const num = Number.parseFloat(String(priceStr || "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(num) ? num.toFixed(2) : null;
}

function toAbsoluteUrl(src) {
  if (!src) return null;
  if (/^https?:\/\//i.test(src)) return src;
  return `${SITE_URL}${src.startsWith("/") ? src : `/${src}`}`;
}

/**
 * Prefer the back graphic image first for social previews since most ppl tees
 * carry the primary artwork on the back, using PNG `ogSrc` when available.
 */
function resolvePreviewImages(item) {
  const imgs = Array.isArray(item?.images) ? item.images : [];
  if (imgs.length === 0) return [];
  const ordered = imgs.length > 1 ? [imgs[1], imgs[0], ...imgs.slice(2)] : imgs;
  return ordered
    .map((img) => ({
      url: img.ogSrc || img.src || img.href,
      width: img.width || 1000,
      height: img.height || 1000,
      alt: img.alt || `${item.title} climbing graphic tee`,
    }))
    .filter((img) => Boolean(img.url));
}

function buildItemMetaDescription(item) {
  const parts = [];
  const baseLine = item.sizingInfo
    ? `${item.title} climbing graphic tee — ${item.sizingInfo}.`
    : `${item.title} rock climbing & bouldering graphic tee by ppl climbing.`;
  parts.push(baseLine);

  if (typeof item.artCredit === "string" && item.artCredit.trim()) {
    parts.push(`${item.artCredit.trim()}.`);
  }

  const copy = cleanMetaText(item.description);
  if (copy) {
    parts.push(copy);
  }

  parts.push("free us shipping.");
  const combined = parts.join(" ");
  if (combined.length <= 160) return combined;
  return `${combined.slice(0, 157).trimEnd()}...`;
}

export async function generateStaticParams() {
  const items = await getAllShopItems();
  return items.map((item) => ({
    slug: item.slug,
  }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const context = await getCatalogItemContext(slug);
  if (!context) {
    return {
      title: "item not found",
      robots: { index: false, follow: false },
    };
  }

  const { item } = context;
  const upperTitle = item.title.toUpperCase();
  const fullTitle = `ppl - ${upperTitle}`;
  const description = buildItemMetaDescription(item);
  const previewImages = resolvePreviewImages(item);
  const canonical = `/shop/${item.slug}`;

  return {
    title: upperTitle,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      type: "website",
      url: canonical,
      title: fullTitle,
      description,
      ...(previewImages.length > 0 ? { images: previewImages } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      ...(previewImages.length > 0
        ? { images: [previewImages[0].url] }
        : {}),
    },
  };
}

function buildProductJsonLd(item) {
  const previewImages = resolvePreviewImages(item)
    .map((img) => toAbsoluteUrl(img.url))
    .filter(Boolean);
  const numericPrice = parseNumericPrice(item.price);
  const productUrl = `${SITE_URL}/shop/${item.slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${item.title} tee`,
    description: buildItemMetaDescription(item),
    sku: item.slug,
    url: productUrl,
    brand: {
      "@type": "Brand",
      name: "ppl climbing",
    },
    ...(previewImages.length > 0 ? { image: previewImages } : {}),
  };

  if (numericPrice) {
    jsonLd.offers = {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "USD",
      price: numericPrice,
      itemCondition: "https://schema.org/NewCondition",
      availability:
        item.available !== false
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: {
          "@type": "MonetaryAmount",
          value: "0.00",
          currency: "USD",
        },
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "US",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: {
            "@type": "QuantitativeValue",
            minValue: 2,
            maxValue: 5,
            unitCode: "DAY",
          },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: 3,
            maxValue: 4,
            unitCode: "DAY",
          },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "US",
        returnPolicyCategory:
          "https://schema.org/MerchantReturnNotPermitted",
      },
    };
  }

  return jsonLd;
}

export default async function ShopItemPage({ params }) {
  const { slug } = await params;
  const context = await getCatalogItemContext(slug);

  if (!context) {
    notFound();
  }

  const productJsonLd = buildProductJsonLd(context.item);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ShopItem
        key={context.item.slug}
        item={context.item}
        itemIndex={context.index}
        totalItems={context.totalItems}
        palette={context.palette}
        prevItem={context.prevItem}
        nextItem={context.nextItem}
      />
    </>
  );
}
