"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Image from "next/image";
import Link from "next/link";
import "photoswipe/style.css";

import AsciiAura from "@/components/effects/AsciiAura";
import { usePageLoadingLock } from "@/components/layout/PageTransition";
import { useCart } from "@/components/shop/CartProvider";
import ShopItemMonomo from "@/components/shop/ShopItemMonomo";
import SiteHeader from "@/components/layout/SiteHeader";
import { getShopItemPalette } from "@/config/shop";
import { useMediaQuery } from "@/hooks/useBrowserState";
import { buildCartItemKey } from "@/lib/cartUtils";
import {
  renderLinkedText,
  resolveArtCredit,
  resolveSizeOptions,
} from "@/lib/shopItemUtils";
import styles from "./ShopItem.module.css";

// Spring physics constants for snapping between desktop shirt images
const SPRING_STIFFNESS = 150;
const SPRING_DAMPING = 22;
const WHEEL_STEP_THRESHOLD = 24;
const WHEEL_LOCK_MS = 280;

const emptySubscribe = () => () => {};

let photoSwipeLightboxPromise = null;
function loadPhotoSwipeLightbox() {
  if (!photoSwipeLightboxPromise) {
    photoSwipeLightboxPromise = import("photoswipe/lightbox").then(
      (mod) => mod.default
    );
  }
  return photoSwipeLightboxPromise;
}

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
  const styleAvailable = activeStyle
    ? activeStyle.available !== false
    : item.available !== false;

  const {
    items: cartItems,
    addItem,
    liveStock,
    preferredSize,
    setPreferredSize,
  } = useCart();

  const isMobile = useMediaQuery("(max-width: 850px)");
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const showMobileGallery = !mounted || isMobile;
  const showDesktopGallery = !mounted || !isMobile;

  const sizeOptions = useMemo(() => {
    const baseOptions = resolveSizeOptions(activeSizes);
    return baseOptions.map((opt) => {
      const skuKey = buildCartItemKey(item.slug, opt.value, activeStyleId);
      const hasLiveStock =
        liveStock && typeof liveStock[skuKey] === "number";
      const matched = activePrintfulVariants?.find(
        (v) => String(v.size || "").toLowerCase() === opt.value
      );
      const syncVariantId = matched?.syncVariantId || null;

      if (hasLiveStock || activeSizeStock) {
        const rawStock = hasLiveStock
          ? liveStock[skuKey]
          : activeSizeStock[opt.value];
        const stock = typeof rawStock === "number" ? Math.max(0, rawStock) : 0;
        return {
          ...opt,
          available: styleAvailable && stock > 0,
          maxStock: stock,
          syncVariantId,
        };
      }
      if (activePrintfulVariants) {
        return {
          ...opt,
          available:
            styleAvailable &&
            (matched ? matched.availabilityStatus === "active" : true),
          maxStock: null,
          syncVariantId,
        };
      }
      return {
        ...opt,
        available: styleAvailable,
        maxStock: null,
        syncVariantId: null,
      };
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

  const activeSizeOption = useMemo(
    () =>
      (preferredSize &&
        sizeOptions.find(
          (opt) => opt.value === preferredSize && opt.available
        )) ||
      sizeOptions.find((opt) => opt.available) ||
      sizeOptions[0],
    [sizeOptions, preferredSize]
  );
  const activeSize = activeSizeOption.value;
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [justAdded, setJustAdded] = useState(false);
  const [monomoReady, setMonomoReady] = useState(false);

  const handleMonomoReady = useCallback(() => {
    setMonomoReady(true);
  }, []);

  useEffect(() => {
    if (monomoReady) return;
    const fallback = window.setTimeout(() => setMonomoReady(true), 10000);
    return () => window.clearTimeout(fallback);
  }, [monomoReady]);

  usePageLoadingLock(!monomoReady, "shop-item-monomo");

  const currentCartKey = buildCartItemKey(item.slug, activeSize, activeStyleId);
  const inCartQty =
    cartItems.find((entry) => entry.key === currentCartKey)?.quantity || 0;
  const isAtStockCap =
    typeof activeSizeOption.maxStock === "number" &&
    activeSizeOption.maxStock > 0 &&
    inCartQty >= activeSizeOption.maxStock;

  const desktopTrackRef = useRef(null);
  const infoPanelRef = useRef(null);
  const descriptionSlotRef = useRef(null);
  const descriptionContentRef = useRef(null);
  const imageRefs = useRef([]);
  const mobileTrackRef = useRef(null);
  const lightboxRef = useRef(null);
  const lightboxDataSourceRef = useRef(null);
  const isMountedRef = useRef(true);
  const activeIndexRef = useRef(0);
  const addedTimerRef = useRef(null);
  const desktopMetricsRef = useRef({
    centers: [],
    centeredTops: [],
    clientHeight: 0,
    maxScroll: 0,
  });

  // Spring scroll state for the desktop image column
  const scrollStateRef = useRef({
    currentY: 0,
    targetY: 0,
    velocity: 0,
    targetIndex: 0,
    rafId: null,
    lastTime: 0,
    running: false,
  });

  // Wheel gesture state to treat each discrete wheel click or trackpad swipe as one image step
  const wheelStateRef = useRef({
    accum: 0,
    lastDir: 0,
    lastEventTime: 0,
    lastAbsDelta: 0,
    lockedUntil: 0,
  });

  const resolvedPalette =
    palette || getShopItemPalette(item, itemIndex);
  const isAvailable =
    styleAvailable && sizeOptions.some((opt) => opt.available);

  const dataSource = useMemo(
    () =>
      activeImages.map((img) => ({
        src: img.href || img.src,
        msrc: img.shopSrc || img.src,
        width: img.width || 1536,
        height: img.height || 1536,
        alt: img.alt || item.title,
      })),
    [activeImages, item.title]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      lightboxRef.current?.destroy();
      lightboxRef.current = null;
      lightboxDataSourceRef.current = null;
    };
  }, [dataSource]);

  const openLightbox = useCallback(
    async (index) => {
      if (
        lightboxRef.current &&
        lightboxDataSourceRef.current === dataSource
      ) {
        lightboxRef.current.loadAndOpen(index);
        return;
      }
      const PhotoSwipeLightbox = await loadPhotoSwipeLightbox();
      if (!isMountedRef.current) return;
      if (lightboxRef.current) {
        lightboxRef.current.destroy();
      }
      const lightbox = new PhotoSwipeLightbox({
        dataSource,
        pswpModule: () => import("photoswipe"),
        bgOpacity: 0.92,
      });
      lightbox.init();
      lightboxRef.current = lightbox;
      lightboxDataSourceRef.current = dataSource;
      lightbox.loadAndOpen(index);
    },
    [dataSource]
  );

  const measureDesktopGallery = useCallback(() => {
    const track = desktopTrackRef.current;
    if (!track) return;

    const clientHeight = track.clientHeight;
    const maxScroll = Math.max(0, track.scrollHeight - clientHeight);
    const centers = [];
    const centeredTops = [];

    for (let i = 0; i < imageRefs.current.length; i++) {
      const el = imageRefs.current[i];
      if (!el) continue;
      const top = el.offsetTop;
      const height = el.offsetHeight;
      centers.push({ index: i, center: top + height / 2 });
      centeredTops[i] = Math.max(
        0,
        Math.min(maxScroll, top - (clientHeight - height) / 2)
      );
    }

    desktopMetricsRef.current = {
      centers,
      centeredTops,
      clientHeight,
      maxScroll,
    };
  }, []);

  const syncActiveDesktopImage = useCallback(
    (scrollTopOverride) => {
      const track = desktopTrackRef.current;
      if (!track) return;

      let metrics = desktopMetricsRef.current;
      if (metrics.centers.length === 0) {
        measureDesktopGallery();
        metrics = desktopMetricsRef.current;
      }

      const scrollTop =
        typeof scrollTopOverride === "number"
          ? scrollTopOverride
          : track.scrollTop;
      const viewportCenter = scrollTop + metrics.clientHeight / 2;
      let closestIdx = 0;
      let closestDist = Infinity;

      for (let i = 0; i < metrics.centers.length; i++) {
        const entry = metrics.centers[i];
        const dist = Math.abs(entry.center - viewportCenter);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = entry.index;
        }
      }

      if (closestIdx !== activeIndexRef.current) {
        activeIndexRef.current = closestIdx;
        setActiveImageIndex(closestIdx);
      }
    },
    [measureDesktopGallery]
  );

  const startInertiaLoop = useCallback(() => {
    const state = scrollStateRef.current;
    if (state.running) return;

    const track = desktopTrackRef.current;
    if (!track) return;

    if (desktopMetricsRef.current.centers.length === 0) {
      measureDesktopGallery();
    }

    state.running = true;
    state.lastTime = performance.now();

    const step = (now) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - state.lastTime) / 1000));
      state.lastTime = now;

      const { maxScroll } = desktopMetricsRef.current;
      state.targetY = Math.max(0, Math.min(maxScroll, state.targetY));

      const displacement = state.targetY - state.currentY;
      const accel =
        displacement * SPRING_STIFFNESS - state.velocity * SPRING_DAMPING;
      state.velocity += accel * dt;
      state.currentY += state.velocity * dt;

      if (state.currentY < 0) {
        state.currentY = 0;
        if (state.velocity < 0) state.velocity = 0;
      } else if (state.currentY > maxScroll) {
        state.currentY = maxScroll;
        if (state.velocity > 0) state.velocity = 0;
      }

      if (
        Math.abs(state.targetY - state.currentY) < 0.4 &&
        Math.abs(state.velocity) < 4
      ) {
        state.currentY = state.targetY;
        state.velocity = 0;
        track.scrollTop = state.currentY;
        syncActiveDesktopImage(state.currentY);
        state.running = false;
        state.rafId = null;
        return;
      }

      track.scrollTop = state.currentY;
      syncActiveDesktopImage(state.currentY);
      state.rafId = requestAnimationFrame(step);
    };

    state.rafId = requestAnimationFrame(step);
  }, [measureDesktopGallery, syncActiveDesktopImage]);

  const scrollToDesktopImage = useCallback(
    (index) => {
      const track = desktopTrackRef.current;
      if (!track || !imageRefs.current[index]) return;

      let metrics = desktopMetricsRef.current;
      if (metrics.centeredTops[index] === undefined) {
        measureDesktopGallery();
        metrics = desktopMetricsRef.current;
      }

      const centeredTop = metrics.centeredTops[index] ?? 0;

      const state = scrollStateRef.current;
      if (!state.running) {
        state.currentY = track.scrollTop;
        state.velocity = 0;
      }
      state.targetIndex = index;
      state.targetY = Math.max(0, Math.min(metrics.maxScroll, centeredTop));
      startInertiaLoop();
    },
    [measureDesktopGallery, startInertiaLoop]
  );

  // Per-click / per-swipe spring-animated image snapping on the desktop shirt column
  useEffect(() => {
    if (!mounted || isMobile) return;
    const track = desktopTrackRef.current;
    if (!track) return;

    measureDesktopGallery();
    const handleResize = () => {
      measureDesktopGallery();
    };
    window.addEventListener("resize", handleResize);

    if (activeImages.length <= 1) {
      return () => {
        window.removeEventListener("resize", handleResize);
      };
    }

    const state = scrollStateRef.current;
    state.currentY = track.scrollTop;
    state.targetY = track.scrollTop;
    state.velocity = 0;

    const handleWheel = (event) => {
      if (event.ctrlKey) return;
      event.preventDefault();

      let delta = event.deltaY;
      if (event.deltaMode === 1) {
        delta *= 32;
      } else if (event.deltaMode === 2) {
        delta *= desktopMetricsRef.current.clientHeight || track.clientHeight;
      }
      if (delta === 0) return;

      const now = performance.now();
      const dir = delta > 0 ? 1 : -1;
      const absDelta = Math.abs(delta);
      const wheel = wheelStateRef.current;
      const gap = now - wheel.lastEventTime;

      // Immediately unlock when reversing direction
      if (dir !== wheel.lastDir) {
        wheel.accum = 0;
        wheel.lockedUntil = 0;
      }

      // Allow rapid discrete mouse-wheel clicks while still absorbing trackpad inertia tails
      const isFreshDiscreteClick =
        absDelta >= 48 &&
        gap >= 80 &&
        (gap >= 140 || absDelta >= wheel.lastAbsDelta * 0.9);

      wheel.lastEventTime = now;
      wheel.lastDir = dir;
      wheel.lastAbsDelta = absDelta;

      if (now < wheel.lockedUntil && !isFreshDiscreteClick) {
        return;
      }

      if (gap > 140) {
        wheel.accum = 0;
      }
      wheel.accum += delta;

      if (Math.abs(wheel.accum) < WHEEL_STEP_THRESHOLD) {
        return;
      }

      wheel.accum = 0;
      wheel.lockedUntil = now + WHEEL_LOCK_MS;

      const baseIndex = state.running
        ? state.targetIndex
        : activeIndexRef.current;
      const nextIndex = Math.max(
        0,
        Math.min(activeImages.length - 1, baseIndex + dir)
      );
      if (nextIndex !== baseIndex || !state.running) {
        scrollToDesktopImage(nextIndex);
      }
    };

    const handleNativeScroll = () => {
      if (!state.running) {
        const scrollTop = track.scrollTop;
        state.currentY = scrollTop;
        state.targetY = scrollTop;
        state.velocity = 0;
        syncActiveDesktopImage(scrollTop);
        state.targetIndex = activeIndexRef.current;
      }
    };

    track.addEventListener("wheel", handleWheel, { passive: false });
    track.addEventListener("scroll", handleNativeScroll, { passive: true });

    return () => {
      window.removeEventListener("resize", handleResize);
      track.removeEventListener("wheel", handleWheel);
      track.removeEventListener("scroll", handleNativeScroll);
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      state.running = false;
      state.velocity = 0;
    };
  }, [
    mounted,
    isMobile,
    activeStyleId,
    activeImages.length,
    measureDesktopGallery,
    scrollToDesktopImage,
    syncActiveDesktopImage,
  ]);

  const handleSelectStyle = (nextStyleId) => {
    if (nextStyleId === activeStyleId) return;
    setSelectedStyleId(nextStyleId);
    activeIndexRef.current = 0;
    setActiveImageIndex(0);
    imageRefs.current = [];
    desktopMetricsRef.current = {
      centers: [],
      centeredTops: [],
      clientHeight: 0,
      maxScroll: 0,
    };
    const state = scrollStateRef.current;
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    state.running = false;
    state.currentY = 0;
    state.targetY = 0;
    state.velocity = 0;
    state.targetIndex = 0;
    wheelStateRef.current.accum = 0;
    wheelStateRef.current.lockedUntil = 0;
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

  // Scale all text & spacing inside the info panel up or down to fill the box
  // cleanly without clipping or scrolling on both mobile and desktop viewports.
  useLayoutEffect(() => {
    const panel = infoPanelRef.current;
    const descSlot = descriptionSlotRef.current;
    if (!panel || !descSlot) return;

    const fitPanel = () => {
      if (panel.clientWidth <= 0 || panel.clientHeight <= 0) return;

      const descContent = descriptionContentRef.current;
      const nowrapEls = panel.querySelectorAll('[data-fit-nowrap="true"]');
      const minDescPad = Math.max(8, Math.round(panel.clientHeight * 0.024));

      const overflows = () => {
        if (
          panel.scrollHeight > panel.clientHeight + 1 ||
          panel.scrollWidth > panel.clientWidth + 1
        ) {
          return true;
        }
        if (descContent) {
          if (
            descContent.offsetHeight > descSlot.clientHeight - minDescPad ||
            descContent.scrollWidth > descSlot.clientWidth + 1
          ) {
            return true;
          }
        }
        for (let i = 0; i < nowrapEls.length; i++) {
          const el = nowrapEls[i];
          if (el.scrollWidth > el.clientWidth + 1) {
            return true;
          }
        }
        return false;
      };

      // Pass 1: maximize unified scale across every element in the panel
      panel.style.setProperty("--desc-boost", "1");
      let lo = 0.55;
      let hi = 1.48;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) * 0.5;
        panel.style.setProperty("--fit", mid.toFixed(4));
        if (overflows()) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      panel.style.setProperty("--fit", lo.toFixed(4));

      // Pass 2: if buttons/heading capped Pass 1 horizontally while vertical space
      // still remains around the description, gently boost the description text
      if (descContent && descContent.offsetHeight < descSlot.clientHeight - minDescPad - 6) {
        let dLo = 1;
        let dHi = 1.28;
        for (let i = 0; i < 8; i++) {
          const mid = (dLo + dHi) * 0.5;
          panel.style.setProperty("--desc-boost", mid.toFixed(4));
          if (overflows()) {
            dHi = mid;
          } else {
            dLo = mid;
          }
        }
        panel.style.setProperty("--desc-boost", dLo.toFixed(4));
      }
    };

    fitPanel();

    const ro = new ResizeObserver(fitPanel);
    ro.observe(panel);

    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) fitPanel();
    });

    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [
    activeTitle,
    activePrice,
    activeSizingInfo,
    activeStyleId,
    item.description,
    item.descriptionLink?.href,
    item.descriptionLink?.label,
    item.artCredit,
    styleOptions,
    sizeOptions.length,
  ]);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const handleAddToCart = () => {
    if (!isAvailable || !activeSizeOption.available || isAtStockCap) return;

    addItem({
      slug: item.slug,
      title: activeTitle,
      price: activePrice,
      style: activeStyleId,
      styleLabel: activeStyle?.label || null,
      size: activeSizeOption.value,
      sizeLabel: activeSizeOption.label,
      image: activeImages[0]?.shopSrc || activeImages[0]?.src || "",
      quantity: 1,
      maxQuantity: activeSizeOption.maxStock,
      printfulSyncVariantId: activeSizeOption.syncVariantId || null,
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

  const linkedDescription = useMemo(
    () =>
      item.description
        ? renderLinkedText(item.description, styles.descriptionLink)
        : null,
    [item.description]
  );

  const counterLabel = `${String(itemIndex + 1).padStart(2, "0")} / ${String(
    totalItems
  ).padStart(2, "0")}`;

  return (
    <div
      className={styles.page}
      style={{
        "--accent-color": resolvedPalette.accent || resolvedPalette.ascii,
        "--wash-color": resolvedPalette.wash,
      }}
    >
      {/* Ambient item color wash + subtle ASCII aura matching the main shop hover mood */}
      <div className={styles.ambientLayer} aria-hidden="true">
        <div className={styles.ambientColorWash} />
        <div className={styles.ambientAuraAnchor}>
          <AsciiAura
            active
            cols={isMobile ? 40 : 58}
            rows={isMobile ? 28 : 38}
            seed={itemIndex * 1.37}
            color={resolvedPalette.ascii}
            className={styles.ambientAura}
          />
        </div>
      </div>

      <SiteHeader fixed mobileGlass showCart />

      <main className={styles.productDetail}>
        {/* Mobile swipeable gallery (unmounted on desktop after hydration) */}
        {showMobileGallery && (
          <div className={styles.mobileGallery}>
            <div
              ref={mobileTrackRef}
              className={styles.mobileTrack}
              onScroll={handleMobileScroll}
            >
              {activeImages.map((img, index) => (
                <div
                  key={`mobile-${activeStyleId || "base"}-${img.src}-${index}`}
                  className={styles.mobileSlide}
                >
                  <button
                    type="button"
                    className={styles.imageTrigger}
                    onClick={() => openLightbox(index)}
                    aria-label={`Zoom ${img.alt || item.title}`}
                  >
                    <Image
                      src={img.shopSrc || img.src}
                      alt={img.alt || item.title}
                      width={img.width || 768}
                      height={img.height || 768}
                      loading={index === 0 ? "eager" : undefined}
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
                      key={`dot-${activeStyleId || "base"}-${img.src}-${index}`}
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
        )}

        {/* Desktop independently smooth-scrollable shirt image stack (unmounted on mobile after hydration) */}
        {showDesktopGallery && (
          <div className={styles.desktopGallery}>
            <div ref={desktopTrackRef} className={styles.images}>
              {activeImages.map((img, index) => (
                <div
                  key={`desktop-${activeStyleId || "base"}-${img.src}-${index}`}
                  ref={(el) => {
                    imageRefs.current[index] = el;
                  }}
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
                      loading={index === 0 ? "eager" : undefined}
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
                    key={`thumb-${activeStyleId || "base"}-${img.src}-${index}`}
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
        )}

        {/* Static vertically centered Cav Empt-style info panel */}
        <div className={styles.infoPanelStage}>
          {mounted && (
            <ShopItemMonomo
              accentColor={resolvedPalette.accent || resolvedPalette.ascii}
              onReady={handleMonomoReady}
            />
          )}
          <aside ref={infoPanelRef} className={styles.infoPanel}>
            <div className={styles.heading}>
              <h1 className={styles.title}>{activeTitle}</h1>
              <span className={styles.price}>{activePrice}</span>
            </div>

            <div
              ref={descriptionSlotRef}
              className={styles.descriptionSlot}
            >
              {(item.descriptionLink?.href || linkedDescription) && (
                <div
                  ref={descriptionContentRef}
                  className={styles.description}
                >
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
                  {linkedDescription && (
                    <p className={styles.descriptionText}>{linkedDescription}</p>
                  )}
                </div>
              )}
            </div>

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

            <div className={styles.actions}>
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
                      data-fit-nowrap="true"
                      onClick={() => setPreferredSize(option.value)}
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
                data-fit-nowrap="true"
                className={`${styles.actionButton} ${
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
                  className={styles.actionButton}
                  data-fit-nowrap="true"
                  aria-label={`Previous product: ${prevItem.title}`}
                >
                  PREVIOUS
                </Link>
              )}

              {nextItem && (
                <Link
                  href={`/shop/${nextItem.slug}`}
                  className={styles.actionButton}
                  data-fit-nowrap="true"
                  aria-label={`Next product: ${nextItem.title}`}
                >
                  NEXT
                </Link>
              )}
            </div>

            <div className={styles.panelMeta}>
              {styleOptions && (
                <div
                  className={styles.styleGroup}
                  role="radiogroup"
                  aria-label="Cut"
                >
                  {styleOptions.map((styleOpt) => {
                    const isSelected = styleOpt.id === activeStyleId;
                    return (
                      <button
                        key={styleOpt.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        data-fit-nowrap="true"
                        className={`${styles.styleOption} ${
                          isSelected ? styles.styleOptionActive : ""
                        }`}
                        onClick={() => handleSelectStyle(styleOpt.id)}
                      >
                        {styleOpt.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <span className={styles.counter}>{counterLabel}</span>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
