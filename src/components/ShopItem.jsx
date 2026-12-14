"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import PhotoSwipeLightbox from "photoswipe/lightbox";
import "photoswipe/style.css";

import AsciiAura from "@/components/AsciiAura";
import CartDrawer from "@/components/CartDrawer";
import { useCart } from "@/components/CartProvider";
import SiteHeader from "@/components/SiteHeader";
import StarryBackground from "@/components/StarryBackground";
import { SHOP_PALETTES } from "@/config/shop";
import styles from "./ShopItem.module.css";

const DEFAULT_SIZES = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
  { value: "xlarge", label: "XL" },
];

const SIZE_LABELS = {
  xs: "XS",
  s: "S",
  m: "M",
  l: "L",
  xl: "XL",
  "2xl": "2XL",
  "3xl": "3XL",
  small: "S",
  medium: "M",
  large: "L",
  xlarge: "XL",
};

const NAV_HOLD_PREV = [
  " <-          ",
  "             ",
  "             ",
].join("\n");

const NAV_HOLD_NEXT = [
  "          -> ",
  "             ",
  "             ",
].join("\n");

const NAV_CLIMBER_PREV_REST = [
  "         o   ",
  "        <|>  ",
  "        / \\  ",
].join("\n");

const NAV_CLIMBER_PREV_DYNO = [
  "   \\o        ",
  "    |\\       ",
  "    <\\       ",
].join("\n");

const NAV_CLIMBER_NEXT_REST = [
  "   o         ",
  "  <|>        ",
  "  / \\        ",
].join("\n");

const NAV_CLIMBER_NEXT_DYNO = [
  "        o/   ",
  "       /|    ",
  "       />    ",
].join("\n");

function resolveSizeOptions(itemSizes) {
  if (!Array.isArray(itemSizes) || itemSizes.length === 0) {
    return DEFAULT_SIZES;
  }
  return itemSizes.map((raw) => {
    const key = String(raw).toLowerCase();
    return {
      value: key,
      label: SIZE_LABELS[key] || String(raw),
    };
  });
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

function resolveArtCredit(artCredit) {
  if (!artCredit) return null;
  if (typeof artCredit === "string") {
    const trimmed = artCredit.trim();
    if (!trimmed) return null;
    const label = /^art\s+by\b|^designed?\s+by\b|^photo\s+by\b|^by\b/i.test(trimmed)
      ? trimmed
      : `designed by ${trimmed}`;
    const href = findHandleMatch(label)?.href || null;
    return splitCreditLink(label, href);
  }
  if (typeof artCredit === "object") {
    const raw = (artCredit.label || artCredit.text || artCredit.handle || "").trim();
    if (!raw) return null;
    const label = /^art\s+by\b|^designed?\s+by\b|^photo\s+by\b|^by\b/i.test(raw)
      ? raw
      : `designed by ${raw}`;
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
      const displayLabel = cleaned.replace(/^https?:\/\//i, "").replace(/\/$/, "");
      const trailing = part.slice(cleaned.length);
      return (
        <span key={`${keyPrefix}-url-${idx}`}>
          <a
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClassName}
          >
            {displayLabel}
          </a>
          {trailing}
        </span>
      );
    }
    return part;
  });
}

function renderLinkedText(text, linkClassName) {
  const parts = String(text || "").split(/(\*[^*\n][^*]*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={`em-${idx}`}>
          {renderLinkedSegment(part.slice(1, -1), `em-${idx}`, linkClassName)}
        </em>
      );
    }
    return renderLinkedSegment(part, `seg-${idx}`, linkClassName);
  });
}

// Smooth inertia damping (Lenis-style exponential decay, frame-rate independent)
const SCROLL_DAMPING = 6.2;
const WHEEL_MULTIPLIER = 1.15;

/**
 * Cav Empt-inspired product detail view styled in the main shop's starry ASCII theme.
 * Desktop: static 100dvh viewport with a vertically centered info panel on the right
 * and a smooth inertia-scrolled vertical image stack on the left.
 * Mobile: swipeable horizontal gallery above a frosted bottom info panel.
 */
export default function ShopItem({
  item,
  itemIndex = 0,
  totalItems = 1,
  palette,
  prevItem,
  nextItem,
}) {
  const styleOptions = useMemo(
    () => (Array.isArray(item.styles) && item.styles.length > 1 ? item.styles : null),
    [item.styles]
  );
  const [selectedStyleId, setSelectedStyleId] = useState(
    styleOptions?.[0]?.id || null
  );
  const activeStyle = useMemo(
    () =>
      styleOptions?.find((s) => s.id === selectedStyleId) ||
      styleOptions?.[0] ||
      null,
    [styleOptions, selectedStyleId]
  );

  const activeStyleId = activeStyle?.id || null;
  const activeTitle = activeStyle?.title || item.detailTitle || item.title;
  const activeImages = activeStyle?.images || item.images;
  const activePrice = activeStyle?.price || item.price;
  const activeSizingInfo = activeStyle?.sizingInfo ?? item.sizingInfo;
  const activeSizes = activeStyle?.sizes || item.sizes;
  const activeSizeStock = activeStyle
    ? activeStyle.sizeStock || null
    : item.sizeStock || null;
  const activePrintfulVariants = activeStyle
    ? activeStyle.printfulVariants || null
    : item.printfulVariants;
  const activePriceMap = activeStyle ? activeStyle.priceMap || null : item.priceMap;
  const styleAvailable = activeStyle
    ? activeStyle.available !== false
    : item.available !== false;

  const {
    items: cartItems,
    addItem,
    toggleCart,
    totalCount,
    isOpen: isCartOpen,
    liveStock,
    registerInlineHost,
  } = useCart();

  const sizeOptions = useMemo(() => {
    const baseOptions = resolveSizeOptions(activeSizes);
    return baseOptions.map((opt) => {
      const skuKey = activeStyleId
        ? `${item.slug}::${activeStyleId}::${opt.value}`
        : `${item.slug}::${opt.value}`;
      const hasLiveStock =
        liveStock && typeof liveStock[skuKey] === "number";

      if (hasLiveStock || activeSizeStock) {
        const rawStock = hasLiveStock
          ? liveStock[skuKey]
          : activeSizeStock[opt.value];
        const stock = typeof rawStock === "number" ? Math.max(0, rawStock) : 0;
        return {
          ...opt,
          available: styleAvailable && stock > 0,
          maxStock: stock,
        };
      }
      if (activePrintfulVariants) {
        const matched = activePrintfulVariants.find(
          (v) => String(v.size || "").toLowerCase() === opt.value
        );
        return {
          ...opt,
          available:
            styleAvailable &&
            (matched ? matched.availabilityStatus === "active" : true),
          maxStock: null,
        };
      }
      return { ...opt, available: styleAvailable, maxStock: null };
    });
  }, [
    activeSizes,
    activeSizeStock,
    activePrintfulVariants,
    activeStyleId,
    item.slug,
    liveStock,
    styleAvailable,
  ]);

  const [size, setSize] = useState(
    () => (sizeOptions.find((opt) => opt.available) || sizeOptions[0]).value
  );
  const activeSizeOption = useMemo(
    () =>
      sizeOptions.find((opt) => opt.value === size && opt.available) ||
      sizeOptions.find((opt) => opt.available) ||
      sizeOptions[0],
    [sizeOptions, size]
  );
  const activeSize = activeSizeOption.value;
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [justAdded, setJustAdded] = useState(false);

  const currentCartKey = activeStyle?.id
    ? `${item.slug}::${activeStyle.id}::${activeSize}`
    : `${item.slug}::${activeSize}`;
  const inCartQty =
    cartItems.find((entry) => entry.key === currentCartKey)?.quantity || 0;
  const isAtStockCap =
    typeof activeSizeOption.maxStock === "number" &&
    activeSizeOption.maxStock > 0 &&
    inCartQty >= activeSizeOption.maxStock;

  useEffect(() => registerInlineHost(), [registerInlineHost]);

  const desktopTrackRef = useRef(null);
  const imageRefs = useRef([]);
  const mobileTrackRef = useRef(null);
  const lightboxRef = useRef(null);
  const activeIndexRef = useRef(0);
  const addedTimerRef = useRef(null);

  // Smooth inertia scroll state for the desktop image column
  const scrollStateRef = useRef({
    currentY: 0,
    targetY: 0,
    rafId: null,
    lastTime: 0,
    running: false,
  });

  const resolvedPalette =
    palette || SHOP_PALETTES[itemIndex % SHOP_PALETTES.length];
  const isAvailable =
    styleAvailable && sizeOptions.some((opt) => opt.available);

  const dataSource = useMemo(
    () =>
      activeImages.map((img) => ({
        src: img.pswpSrc || img.href || img.src,
        msrc: img.shopSrc || img.src,
        width: img.width || 1536,
        height: img.height || 1536,
        alt: img.alt || item.title,
      })),
    [activeImages, item.title]
  );

  useEffect(() => {
    const lightbox = new PhotoSwipeLightbox({
      dataSource,
      pswpModule: () => import("photoswipe"),
      bgOpacity: 0.92,
    });
    lightbox.init();
    lightboxRef.current = lightbox;

    return () => {
      lightbox.destroy();
      lightboxRef.current = null;
    };
  }, [dataSource]);

  const openLightbox = useCallback((index) => {
    lightboxRef.current?.loadAndOpen(index);
  }, []);

  const syncActiveDesktopImage = useCallback(() => {
    const track = desktopTrackRef.current;
    if (!track) return;

    const viewportCenter = track.scrollTop + track.clientHeight / 2;
    let closestIdx = 0;
    let closestDist = Infinity;

    for (let i = 0; i < imageRefs.current.length; i++) {
      const el = imageRefs.current[i];
      if (!el) continue;
      const elCenter = el.offsetTop + el.offsetHeight / 2;
      const dist = Math.abs(elCenter - viewportCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }

    if (closestIdx !== activeIndexRef.current) {
      activeIndexRef.current = closestIdx;
      setActiveImageIndex(closestIdx);
    }
  }, []);

  const startInertiaLoop = useCallback(() => {
    const state = scrollStateRef.current;
    if (state.running) return;

    const track = desktopTrackRef.current;
    if (!track) return;

    state.running = true;
    state.lastTime = performance.now();

    const step = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - state.lastTime) / 1000));
      state.lastTime = now;

      const maxScroll = Math.max(0, track.scrollHeight - track.clientHeight);
      state.targetY = Math.max(0, Math.min(maxScroll, state.targetY));

      const factor = 1 - Math.exp(-SCROLL_DAMPING * dt);
      state.currentY += (state.targetY - state.currentY) * factor;

      if (Math.abs(state.targetY - state.currentY) < 0.35) {
        state.currentY = state.targetY;
        track.scrollTop = state.currentY;
        syncActiveDesktopImage();
        state.running = false;
        state.rafId = null;
        return;
      }

      track.scrollTop = state.currentY;
      syncActiveDesktopImage();
      state.rafId = requestAnimationFrame(step);
    };

    state.rafId = requestAnimationFrame(step);
  }, [syncActiveDesktopImage]);

  const scrollToDesktopImage = useCallback(
    (index) => {
      const track = desktopTrackRef.current;
      const el = imageRefs.current[index];
      if (!track || !el) return;

      const maxScroll = Math.max(0, track.scrollHeight - track.clientHeight);
      const centeredTop =
        el.offsetTop - (track.clientHeight - el.offsetHeight) / 2;

      const state = scrollStateRef.current;
      if (!state.running) {
        state.currentY = track.scrollTop;
      }
      state.targetY = Math.max(0, Math.min(maxScroll, centeredTop));
      startInertiaLoop();
    },
    [startInertiaLoop]
  );

  // Smooth inertia wheel scrolling scoped strictly to the desktop shirt image column
  useEffect(() => {
    const track = desktopTrackRef.current;
    if (!track || activeImages.length <= 1) return;

    const state = scrollStateRef.current;
    state.currentY = track.scrollTop;
    state.targetY = track.scrollTop;

    const handleWheel = (event) => {
      if (event.ctrlKey) return;
      event.preventDefault();

      let delta = event.deltaY;
      if (event.deltaMode === 1) {
        delta *= 32;
      } else if (event.deltaMode === 2) {
        delta *= track.clientHeight;
      }

      const maxScroll = Math.max(0, track.scrollHeight - track.clientHeight);
      if (!state.running) {
        state.currentY = track.scrollTop;
        state.targetY = track.scrollTop;
      }

      state.targetY = Math.max(
        0,
        Math.min(maxScroll, state.targetY + delta * WHEEL_MULTIPLIER)
      );
      startInertiaLoop();
    };

    const handleNativeScroll = () => {
      if (!state.running) {
        state.currentY = track.scrollTop;
        state.targetY = track.scrollTop;
        syncActiveDesktopImage();
      }
    };

    track.addEventListener("wheel", handleWheel, { passive: false });
    track.addEventListener("scroll", handleNativeScroll, { passive: true });

    return () => {
      track.removeEventListener("wheel", handleWheel);
      track.removeEventListener("scroll", handleNativeScroll);
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      state.running = false;
    };
  }, [activeImages.length, startInertiaLoop, syncActiveDesktopImage]);

  const handleSelectStyle = (nextStyleId) => {
    if (nextStyleId === activeStyle?.id) return;
    setSelectedStyleId(nextStyleId);
    activeIndexRef.current = 0;
    setActiveImageIndex(0);
    imageRefs.current = [];
    const state = scrollStateRef.current;
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.running = false;
    state.currentY = 0;
    state.targetY = 0;
    if (desktopTrackRef.current) {
      desktopTrackRef.current.scrollTop = 0;
    }
    if (mobileTrackRef.current) {
      mobileTrackRef.current.scrollLeft = 0;
    }
  };

  const scrollToMobileSlide = (index) => {
    const clamped = Math.max(0, Math.min(activeImages.length - 1, index));
    activeIndexRef.current = clamped;
    setActiveImageIndex(clamped);
    const track = mobileTrackRef.current;
    if (track) {
      track.scrollTo({
        left: clamped * track.clientWidth,
        behavior: "smooth",
      });
    }
  };

  const handleMobileScroll = () => {
    const track = mobileTrackRef.current;
    if (!track || !track.clientWidth) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    if (idx >= 0 && idx < activeImages.length && idx !== activeIndexRef.current) {
      activeIndexRef.current = idx;
      setActiveImageIndex(idx);
    }
  };

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const handleAddToCart = () => {
    if (!isAvailable || !activeSizeOption.available || isAtStockCap) return;
    const selectedOption = activeSizeOption;
    const matchedPrintfulVariant = activePrintfulVariants?.find(
      (v) => String(v.size || "").toLowerCase() === selectedOption.value
    );

    addItem({
      slug: item.slug,
      title: activeTitle,
      price: activePrice,
      style: activeStyle?.id || null,
      styleLabel: activeStyle?.label || null,
      size: selectedOption.value,
      sizeLabel: selectedOption.label,
      image: activeImages[0]?.shopSrc || activeImages[0]?.src || "",
      quantity: 1,
      maxQuantity: selectedOption.maxStock,
      priceId: activePriceMap?.[selectedOption.value] || null,
      printfulSyncVariantId: matchedPrintfulVariant?.syncVariantId || null,
    });

    setJustAdded(true);
    if (addedTimerRef.current) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setJustAdded(false);
    }, 1100);
  };

  const artCredit = useMemo(
    () => resolveArtCredit(item.artCredit),
    [item.artCredit]
  );

  const counterLabel = `${String(itemIndex + 1).padStart(2, "0")} / ${String(
    totalItems
  ).padStart(2, "0")}`;

  return (
    <div
      className={styles.page}
      style={{
        "--accent-color": resolvedPalette.ascii,
        "--wash-color": resolvedPalette.wash,
      }}
    >
      <StarryBackground
        className={styles.backgroundCanvas}
        ascii
        starCount={15000}
        starFactor={6.5}
        starRadius={80}
        starDepth={50}
        starFade={false}
        resolution={0.22}
      />

      {/* Ambient item color wash + subtle ASCII aura matching the main shop hover mood */}
      <div className={styles.ambientLayer} aria-hidden="true">
        <div className={styles.ambientColorWash} />
        <div className={styles.ambientAuraAnchor}>
          <AsciiAura
            active
            cols={58}
            rows={38}
            seed={itemIndex * 1.37}
            color={resolvedPalette.ascii}
            className={styles.ambientAura}
          />
        </div>
      </div>

      <SiteHeader fixed mobileGlass />

      <main className={styles.productDetail}>
        {/* Mobile swipeable gallery */}
        <div className={styles.mobileGallery}>
          <div
            ref={mobileTrackRef}
            className={styles.mobileTrack}
            onScroll={handleMobileScroll}
          >
            {activeImages.map((img, index) => (
              <div
                key={`mobile-${activeStyle?.id || "base"}-${img.src}-${index}`}
                className={styles.mobileSlide}
              >
                <button
                  type="button"
                  className={styles.imageTrigger}
                  onClick={() => openLightbox(index)}
                  aria-label={`Zoom ${img.alt || item.title}`}
                >
                  <Image
                    src={img.src}
                    alt={img.alt || item.title}
                    width={img.width || 1536}
                    height={img.height || 1536}
                    className={styles.mobileImage}
                  />
                </button>
              </div>
            ))}
          </div>

          {activeImages.length > 1 && (
            <>
              {activeImageIndex > 0 && (
                <button
                  type="button"
                  className={`${styles.mobileArrow} ${styles.mobileArrowPrev}`}
                  onClick={() => scrollToMobileSlide(activeImageIndex - 1)}
                  aria-label="Previous image"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="17"
                    height="30"
                    fill="none"
                    viewBox="0 0 17 30"
                  >
                    <path d="M14 3 2 15l12 12" />
                  </svg>
                </button>
              )}
              {activeImageIndex < activeImages.length - 1 && (
                <button
                  type="button"
                  className={`${styles.mobileArrow} ${styles.mobileArrowNext}`}
                  onClick={() => scrollToMobileSlide(activeImageIndex + 1)}
                  aria-label="Next image"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="17"
                    height="30"
                    fill="none"
                    viewBox="0 0 17 30"
                  >
                    <path d="m3 27 12-12L3 3" />
                  </svg>
                </button>
              )}

              <div className={styles.mobileDots} aria-label="Image views">
                {activeImages.map((img, index) => (
                  <button
                    key={`dot-${activeStyle?.id || "base"}-${img.src}-${index}`}
                    type="button"
                    className={`${styles.mobileDot} ${
                      activeImageIndex === index ? styles.mobileDotActive : ""
                    }`}
                    onClick={() => scrollToMobileSlide(index)}
                    aria-label={`View image ${index + 1}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Desktop independently smooth-scrollable shirt image stack */}
        <div className={styles.desktopGallery}>
          <div ref={desktopTrackRef} className={styles.images}>
            {activeImages.map((img, index) => (
              <div
                key={`desktop-${activeStyle?.id || "base"}-${img.src}-${index}`}
                ref={(el) => {
                  imageRefs.current[index] = el;
                }}
                data-image-index={index}
                className={styles.imageWrapper}
              >
                <button
                  type="button"
                  className={styles.imageTrigger}
                  onClick={() => openLightbox(index)}
                  aria-label={`Zoom ${img.alt || item.title}`}
                >
                  <Image
                    src={img.src}
                    alt={img.alt || item.title}
                    width={img.width || 1536}
                    height={img.height || 1536}
                    className={styles.productImage}
                  />
                </button>
              </div>
            ))}
          </div>

          {activeImages.length > 1 && (
            <div className={styles.thumbnails} aria-label="Product thumbnails">
              {activeImages.map((img, index) => (
                <button
                  key={`thumb-${activeStyle?.id || "base"}-${img.src}-${index}`}
                  type="button"
                  className={`${styles.thumbnailBtn} ${
                    activeImageIndex === index ? styles.thumbnailActive : ""
                  }`}
                  onClick={() => scrollToDesktopImage(index)}
                  aria-label={`Show image ${index + 1}`}
                  aria-current={activeImageIndex === index ? "true" : undefined}
                >
                  <Image
                    src={img.shopSrc || img.src}
                    alt={img.alt || item.title}
                    width={img.width || 768}
                    height={img.height || 768}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Static vertically centered Cav Empt-style info panel + inline cart overlay */}
        <div className={styles.infoPanelStage}>
          <aside className={styles.infoPanel}>
            <div className={styles.heading}>
              <h1 className={styles.title}>{activeTitle}</h1>
              <div className={styles.price}>{activePrice}</div>
            </div>

            <div className={styles.description}>
              {item.descriptionLink?.href && (
                <a
                  href={item.descriptionLink.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.descriptionLink}
                >
                  {item.descriptionLink.label || item.descriptionLink.href}
                </a>
              )}
              {item.description && (
                <p className={styles.descriptionText}>
                  {renderLinkedText(item.description, styles.descriptionLink)}
                </p>
              )}
              {(artCredit || activeSizingInfo) && (
                <div className={styles.itemMeta}>
                  {artCredit && (
                    <p className={styles.artCredit}>
                      {artCredit.prefix}
                      {artCredit.href && artCredit.linkText && (
                        <a
                          href={artCredit.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.artCreditLink}
                        >
                          {artCredit.linkText}
                        </a>
                      )}
                      {artCredit.suffix}
                    </p>
                  )}
                  {activeSizingInfo && (
                    <p className={styles.blankInfo}>{activeSizingInfo}</p>
                  )}
                </div>
              )}
            </div>

            <div className={styles.actions}>
              {styleOptions && (
                <div
                  className={`${styles.sizeGroup} ${styles.styleGroup}`}
                  role="radiogroup"
                  aria-label="Cut"
                >
                  {styleOptions.map((styleOpt) => {
                    const isSelected = styleOpt.id === activeStyle?.id;
                    return (
                      <button
                        key={styleOpt.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`${styles.sizeOption} ${
                          isSelected ? styles.sizeOptionActive : ""
                        }`}
                        onClick={() => handleSelectStyle(styleOpt.id)}
                      >
                        {styleOpt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className={`${styles.sizeGroup} ${
                  !isAvailable ? styles.sizeGroupDisabled : ""
                }`}
                role="radiogroup"
                aria-label="Size"
              >
                {sizeOptions.map((option) => {
                  const isSelected = activeSize === option.value && option.available;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={!option.available}
                      className={`${styles.sizeOption} ${
                        isSelected ? styles.sizeOptionActive : ""
                      } ${
                        !option.available ? styles.sizeOptionUnavailable : ""
                      }`}
                      onClick={() => setSize(option.value)}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={!isAvailable || !activeSizeOption.available || isAtStockCap}
                className={`${styles.atcButton} ${
                  !isAvailable ? styles.soldOut : ""
                } ${isAtStockCap ? styles.maxStock : ""} ${
                  justAdded ? styles.added : ""
                }`}
              >
                {!isAvailable
                  ? "SOLD OUT"
                  : isAtStockCap
                  ? "MAX IN CART"
                  : justAdded
                  ? "ADDED"
                  : "ADD TO CART"}
              </button>

              {prevItem && (
                <Link
                  href={`/shop/${prevItem.slug}`}
                  className={`${styles.paginationLink} ${styles.prev}`}
                  aria-label={`Previous product: ${prevItem.title}`}
                >
                  <span className={styles.navClimber} aria-hidden="true">
                    <pre className={`${styles.navClimberArt} ${styles.navClimberHold}`}>
                      {NAV_HOLD_PREV}
                    </pre>
                    <pre className={`${styles.navClimberArt} ${styles.navClimberRest}`}>
                      {NAV_CLIMBER_PREV_REST}
                    </pre>
                    <pre
                      className={`${styles.navClimberArt} ${styles.navClimberDyno} ${styles.navClimberDynoPrev}`}
                    >
                      {NAV_CLIMBER_PREV_DYNO}
                    </pre>
                  </span>
                </Link>
              )}

              {nextItem && (
                <Link
                  href={`/shop/${nextItem.slug}`}
                  className={`${styles.paginationLink} ${styles.next}`}
                  aria-label={`Next product: ${nextItem.title}`}
                >
                  <span className={styles.navClimber} aria-hidden="true">
                    <pre className={`${styles.navClimberArt} ${styles.navClimberHold}`}>
                      {NAV_HOLD_NEXT}
                    </pre>
                    <pre className={`${styles.navClimberArt} ${styles.navClimberRest}`}>
                      {NAV_CLIMBER_NEXT_REST}
                    </pre>
                    <pre
                      className={`${styles.navClimberArt} ${styles.navClimberDyno} ${styles.navClimberDynoNext}`}
                    >
                      {NAV_CLIMBER_NEXT_DYNO}
                    </pre>
                  </span>
                </Link>
              )}
            </div>

            <div className={styles.panelMeta}>
              <button
                type="button"
                className={`${styles.cartButton} ${
                  totalCount > 0 ? styles.cartButtonActive : ""
                }`}
                onClick={toggleCart}
                aria-expanded={isCartOpen}
              >
                CART ({totalCount})
              </button>
              <span className={styles.counter}>{counterLabel}</span>
            </div>
          </aside>

          <CartDrawer inline />
        </div>
      </main>
    </div>
  );
}
