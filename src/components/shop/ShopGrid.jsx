"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { getShopItemPalette } from "@/config/shop";
import AsciiAura from "@/components/effects/AsciiAura";
import { usePageLoadingLock } from "@/components/layout/PageTransition";
import { useCart } from "@/components/shop/CartProvider";
import ShopCarouselMonomo from "@/components/shop/ShopCarouselMonomo";
import ShopDesktopMonomo from "@/components/shop/ShopDesktopMonomo";
import ShopSplitOrbit from "@/components/shop/ShopSplitOrbit";
import SiteHeader from "@/components/layout/SiteHeader";
import { useMediaQuery } from "@/hooks/useBrowserState";
import { CLIMBING_HOLD_COUNT, getClimbingHold } from "@/app/shop/climberAscii";
import styles from "@/app/shop/page.module.css";

const GRID_COLS = 4;
const ITEMS_PER_ROW = 2;
const MIN_ROWS = 2;
const SPLIT_BACKDROP_HOLD_COUNT = 40; // 8 x 5 full-viewport MoonBoard grid
const PREFERRED_MONOMO_SLOTS = [6, 1, 5, 2];
const emptySubscribe = () => () => {};

function shuffleIndices(length) {
  const pool = Array.from({ length }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

/**
 * Pick randomized hold indices from the MoonBoard hold set, recycling fresh
 * shuffled batches when the grid grows past the base hold count.
 */
function pickRandomHolds(count) {
  const holdCount = CLIMBING_HOLD_COUNT;
  const result = [];
  while (result.length < count) {
    const batch = shuffleIndices(holdCount);
    if (
      result.length > 0 &&
      batch[0] === result[result.length - 1] &&
      batch.length > 1
    ) {
      [batch[0], batch[1]] = [batch[1], batch[0]];
    }
    for (const idx of batch) {
      if (result.length >= count) break;
      result.push(idx);
    }
  }
  return result;
}

function ItemRing({ pathId, ringText }) {
  return (
    <div className={styles.cardRingOverlay} aria-hidden="true">
      <svg className={styles.cardRingSvg} viewBox="0 0 240 240">
        <defs>
          <path
            id={pathId}
            d="M 120, 120 m -94, 0 a 94,94 0 1,1 188,0 a 94,94 0 1,1 -188,0"
          />
        </defs>
        <circle cx="120" cy="120" r="114" className={styles.outerRing} />
        <circle cx="120" cy="120" r="86" className={styles.innerRing} />
        <text className={styles.ringText}>
          <textPath href={`#${pathId}`} startOffset="25%" textAnchor="middle">
            {ringText}
          </textPath>
        </text>
      </svg>
    </div>
  );
}

const ShopCardMedia = memo(function ShopCardMedia({
  item,
  holdAscii,
  isHighlighted,
  pathId,
  dataMediaBox = false,
  eagerPrimary = false,
  eagerHover = false,
}) {
  return (
    <div
      className={styles.mediaBox}
      data-media-box={dataMediaBox ? "true" : undefined}
    >
      <pre
        className={styles.itemHold}
        style={isHighlighted ? { color: item.blobColor } : undefined}
        aria-hidden="true"
      >
        {holdAscii}
      </pre>

      <div className={styles.imageFrame}>
        <Image
          src={item.primaryImg.shopSrc || item.primaryImg.src}
          alt={item.primaryImg.alt || item.title}
          width={item.primaryImg.width || 768}
          height={item.primaryImg.height || 768}
          loading={eagerPrimary ? "eager" : undefined}
          className={styles.primaryImg}
        />
        <Image
          src={item.hoverImg.shopSrc || item.hoverImg.src}
          alt={item.hoverImg.alt || `${item.title} back view`}
          width={item.hoverImg.width || 768}
          height={item.hoverImg.height || 768}
          loading={eagerHover ? "eager" : undefined}
          className={styles.hoverImg}
        />
      </div>

      <ItemRing pathId={pathId} ringText={item.ringText} />
    </div>
  );
});

export default function ShopGrid({ catalogItems = [] }) {
  const items = useMemo(
    () =>
      catalogItems.map((item, idx) => {
        const primaryImg = item.images[0];
        const hoverImg = item.images[1] || primaryImg;
        const palette = getShopItemPalette(item, idx);

        return {
          id: item.slug,
          slug: item.slug,
          title: item.title,
          price: item.price,
          seed: idx * 1.37,
          hoverColor: palette.wash,
          blobColor: palette.ascii,
          accentColor: palette.accent,
          ringText: item.title.toUpperCase(),
          primaryImg,
          hoverImg,
        };
      }),
    [catalogItems]
  );

  const rowCount = Math.max(MIN_ROWS, Math.ceil(items.length / ITEMS_PER_ROW));
  const slotCount = rowCount * GRID_COLS;
  const totalHoldCount = Math.max(slotCount, SPLIT_BACKDROP_HOLD_COUNT);

  const [holdIndices, setHoldIndices] = useState(() =>
    Array.from({ length: totalHoldCount }, (_, idx) => idx % CLIMBING_HOLD_COUNT)
  );
  const [hoveredId, setHoveredId] = useState(null);
  const [lastHoveredId, setLastHoveredId] = useState(() => items[0]?.id || null);
  const [tryOnId, setTryOnId] = useState(null);
  const [desktopLayout, setDesktopLayout] = useState("grid"); // "grid" | "split"
  const [splitFocusedId, setSplitFocusedId] = useState(() => items[0]?.id || null);
  const [auraOrigin, setAuraOrigin] = useState({ x: "50vw", y: "50vh" });
  const { isOpen: isCartOpen } = useCart();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [focusedId, setFocusedId] = useState(() => items[0]?.id || null);
  const [monomoReady, setMonomoReady] = useState(false);
  const focusedIdRef = useRef(items[0]?.id || null);
  const carouselRef = useRef(null);
  const slideRefs = useRef([]);
  const splitLayoutRef = useRef(null);

  const handleSplitFocusChange = useCallback((nextId) => {
    setSplitFocusedId(nextId);
    setTryOnId(nextId);
  }, []);

  const handleMonomoReady = useCallback(() => {
    setMonomoReady(true);
  }, []);

  // Safety fallback so the loading overlay never hangs if WebGL is unavailable
  useEffect(() => {
    if (monomoReady) return;
    const fallback = window.setTimeout(() => setMonomoReady(true), 10000);
    return () => window.clearTimeout(fallback);
  }, [monomoReady]);

  usePageLoadingLock(!monomoReady, "shop-monomo");

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setHoldIndices(pickRandomHolds(totalHoldCount));
    });
    return () => cancelAnimationFrame(rafId);
  }, [totalHoldCount]);

  useEffect(() => {
    const container = carouselRef.current;
    if (!isMobile || !container) return;

    let rafId = null;
    let slideCenters = [];
    let containerHalfH = container.clientHeight * 0.5;

    const measureSlides = () => {
      containerHalfH = container.clientHeight * 0.5;
      slideCenters = [];
      for (const el of slideRefs.current) {
        if (!el) continue;
        const id = el.getAttribute("data-item-id");
        if (!id) continue;
        slideCenters.push({
          id,
          centerY: el.offsetTop + el.offsetHeight * 0.5,
        });
      }
    };

    const updateFocusedFromCenter = () => {
      rafId = null;
      if (slideCenters.length === 0) {
        measureSlides();
      }
      const centerY = container.scrollTop + containerHalfH;

      let closestId = null;
      let closestDist = Infinity;

      for (let i = 0; i < slideCenters.length; i++) {
        const slide = slideCenters[i];
        const dist = Math.abs(slide.centerY - centerY);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = slide.id;
        }
      }

      if (closestId && closestId !== focusedIdRef.current) {
        focusedIdRef.current = closestId;
        setFocusedId(closestId);
      }
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateFocusedFromCenter);
      }
    };

    const handleResize = () => {
      measureSlides();
      handleScroll();
    };

    measureSlides();
    handleScroll();
    container.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleResize);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      container.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
    };
  }, [isMobile, items.length]);

  // Dynamic alternating checkerboard across 4-column rows (2 items per row):
  // even rows -> cols 0 & 2; odd rows -> cols 1 & 3
  const gridSlots = useMemo(() => {
    const slots = new Array(slotCount).fill(null);

    if (items.length === 2) {
      slots[0] = items[0];
      slots[5] = items[1];
      return slots;
    }

    items.forEach((item, idx) => {
      const row = Math.floor(idx / ITEMS_PER_ROW);
      const posInRow = idx % ITEMS_PER_ROW;
      const col = row % 2 === 0 ? posInRow * 2 : posInRow * 2 + 1;
      slots[row * GRID_COLS + col] = item;
    });

    return slots;
  }, [items, slotCount]);

  // Place desktop Monomo in the interior empty checkerboard cell closest to center
  let monomoSlotIdx = -1;
  for (const idx of PREFERRED_MONOMO_SLOTS) {
    if (idx < gridSlots.length && gridSlots[idx] === null) {
      monomoSlotIdx = idx;
      break;
    }
  }
  if (monomoSlotIdx < 0) {
    monomoSlotIdx = gridSlots.findIndex((slot) => slot === null);
  }

  // If desktop somehow has no empty cell for Monomo, release the loading lock immediately
  useEffect(() => {
    if (mounted && !isMobile && desktopLayout === "grid" && monomoSlotIdx < 0) {
      const rafId = requestAnimationFrame(() => setMonomoReady(true));
      return () => cancelAnimationFrame(rafId);
    }
  }, [mounted, isMobile, desktopLayout, monomoSlotIdx]);

  const splitHoldAsciiByIdx = useMemo(
    () =>
      items.map((_, idx) =>
        getClimbingHold(
          holdIndices[idx % holdIndices.length] ?? idx % CLIMBING_HOLD_COUNT
        )
      ),
    [items, holdIndices]
  );

  const isSplitDesktop = !isMobile && desktopLayout === "split";
  const hoveredItem = hoveredId
    ? items.find((item) => item.id === hoveredId) || null
    : null;
  const splitFocusedItem = splitFocusedId
    ? items.find((item) => item.id === splitFocusedId) || null
    : items[0] || null;
  const activeDesktopTryOnId = isSplitDesktop ? splitFocusedId : tryOnId;
  const tryOnItem = activeDesktopTryOnId
    ? items.find((item) => item.id === activeDesktopTryOnId) || null
    : null;

  const desktopLookTarget = useMemo(() => {
    if (isCartOpen) {
      return { dx: 1.35, dy: -1.35 };
    }

    if (isSplitDesktop) {
      return { dx: -1.15, dy: 0 };
    }

    if (!hoveredId || monomoSlotIdx < 0) return null;
    const hoveredSlotIdx = gridSlots.findIndex((slot) => slot?.id === hoveredId);
    if (hoveredSlotIdx < 0) return null;
    return {
      dx: (hoveredSlotIdx % GRID_COLS) - (monomoSlotIdx % GRID_COLS),
      dy: Math.floor(hoveredSlotIdx / GRID_COLS) - Math.floor(monomoSlotIdx / GRID_COLS),
    };
  }, [isCartOpen, isSplitDesktop, gridSlots, hoveredId, monomoSlotIdx]);

  const activeEffectId = isMobile
    ? focusedId
    : isSplitDesktop
      ? splitFocusedId
      : hoveredId;
  const displayEffectId = isMobile
    ? focusedId
    : isSplitDesktop
      ? splitFocusedId
      : lastHoveredId;
  const activeItem =
    items.find((item) => item.id === (activeEffectId || displayEffectId)) ||
    items[0];

  const handleEnter = (id, event) => {
    if (isMobile) return;
    const mediaBox = event.currentTarget.querySelector("[data-media-box]");
    if (mediaBox) {
      const rect = mediaBox.getBoundingClientRect();
      setAuraOrigin({
        x: `${Math.round(rect.left + rect.width / 2)}px`,
        y: `${Math.round(rect.top + rect.height / 2)}px`,
      });
    }
    setHoveredId(id);
    setLastHoveredId(id);
    setTryOnId(id);
  };

  const handleLeave = (id) => {
    if (isMobile) return;
    setHoveredId((prev) => (prev === id ? null : prev));
  };

  return (
    <div
      className={`${styles.page} ${isSplitDesktop ? styles.pageSplit : ""}`}
    >
      {/* Full-viewport softened color wash + expanding ASCII aura */}
      {activeItem && (
        <div
          className={styles.viewportOverlay}
          data-visible={activeEffectId !== null}
          style={{
            "--hover-color": activeItem.hoverColor,
            "--aura-x": isMobile
              ? "50vw"
              : isSplitDesktop
                ? "29vw"
                : auraOrigin.x,
            "--aura-y": isMobile
              ? "50vh"
              : isSplitDesktop
                ? "56vh"
                : auraOrigin.y,
          }}
          aria-hidden="true"
        >
          <div className={styles.viewportColorWash} />
          <div className={styles.viewportAuraAnchor}>
            <AsciiAura
              active={activeEffectId !== null}
              cols={isMobile ? 40 : 64}
              rows={isMobile ? 28 : 40}
              seed={activeItem.seed}
              color={activeItem.blobColor}
              className={styles.viewportAura}
            />
          </div>
        </div>
      )}

      {/* Full-viewport evenly-spaced MoonBoard ASCII hold grid behind the orbital split view */}
      {isSplitDesktop && (
        <div
          className={styles.splitHoldBackdrop}
          style={
            splitFocusedItem
              ? { color: splitFocusedItem.blobColor }
              : undefined
          }
          aria-hidden="true"
        >
          {Array.from({ length: SPLIT_BACKDROP_HOLD_COUNT }, (_, idx) => (
            <div
              key={`backdrop-hold-${idx}`}
              className={styles.splitHoldCell}
            >
              <pre className={styles.splitHoldArt}>
                {getClimbingHold(
                  holdIndices[idx % holdIndices.length] ??
                    idx % CLIMBING_HOLD_COUNT
                )}
              </pre>
            </div>
          ))}
        </div>
      )}

      <SiteHeader fixed={isSplitDesktop} showCart />

      {/* Desktop / Tablet views (unmounted on mobile after hydration) */}
      {!isMobile && desktopLayout === "grid" && (
        <main className={styles.grid}>
          {gridSlots.map((item, slotIdx) => {
            const holdAscii = getClimbingHold(
              holdIndices[slotIdx] ?? slotIdx % CLIMBING_HOLD_COUNT
            );

            if (!item) {
              if (slotIdx === monomoSlotIdx) {
                return (
                  <div key={`monomo-${slotIdx}`} className={styles.monomoCell}>
                    <div className={styles.mediaBox}>
                      <pre
                        className={styles.itemHold}
                        style={
                          hoveredItem
                            ? { color: hoveredItem.blobColor, opacity: 0.55 }
                            : undefined
                        }
                        aria-hidden="true"
                      >
                        {holdAscii}
                      </pre>
                      {mounted && !isMobile && (
                        <ShopDesktopMonomo
                          lookTarget={desktopLookTarget}
                          tryOnItem={tryOnItem}
                          accentColor={
                            hoveredItem?.blobColor ||
                            tryOnItem?.blobColor ||
                            "#9cc8ff"
                          }
                          isCartOpen={isCartOpen}
                          onReady={handleMonomoReady}
                        />
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={`hold-${slotIdx}`} className={styles.emptyCell}>
                  <div className={styles.mediaBox}>
                    <pre className={styles.itemHold} aria-hidden="true">
                      {holdAscii}
                    </pre>
                  </div>
                </div>
              );
            }

            const isHovered = hoveredId === item.id;

            return (
              <Link
                key={item.id}
                href={`/shop/${item.slug}`}
                className={styles.card}
                aria-label={`${item.title} ${item.price}`}
                data-hovered={isHovered}
                onMouseEnter={(e) => handleEnter(item.id, e)}
                onMouseLeave={() => handleLeave(item.id)}
                onFocus={(e) => handleEnter(item.id, e)}
                onBlur={() => handleLeave(item.id)}
              >
                <ShopCardMedia
                  item={item}
                  holdAscii={holdAscii}
                  isHighlighted={isHovered}
                  pathId={`ring-path-${item.id}`}
                  dataMediaBox
                  eagerPrimary
                />
              </Link>
            );
          })}
        </main>
      )}

      {/* Alternate Desktop Split View: 3D orbital ring of shirts on left, MoonBoard hold backdrop + draggable Monomo on right */}
      {!isMobile && desktopLayout === "split" && (
        <main ref={splitLayoutRef} className={styles.splitLayout}>
          <ShopSplitOrbit
            items={items}
            holdAsciiByIdx={splitHoldAsciiByIdx}
            focusedId={splitFocusedId}
            onFocusChange={handleSplitFocusChange}
            wheelContainerRef={splitLayoutRef}
          />

          <div className={styles.splitMonomoPane}>
            <div className={styles.splitMonomoStage}>
              {mounted && !isMobile && (
                <ShopDesktopMonomo
                  lookTarget={desktopLookTarget}
                  tryOnItem={tryOnItem}
                  accentColor={
                    splitFocusedItem?.blobColor ||
                    tryOnItem?.blobColor ||
                    "#9cc8ff"
                  }
                  isCartOpen={isCartOpen}
                  interactiveRotate
                  onReady={handleMonomoReady}
                />
              )}
            </div>
          </div>
        </main>
      )}

      {/* Desktop layout toggle button (bottom-right corner) */}
      {mounted && !isMobile && (
        <button
          type="button"
          className={styles.layoutToggle}
          onClick={() => {
            setHoveredId(null);
            setDesktopLayout((prev) => {
              const next = prev === "grid" ? "split" : "grid";
              if (next === "split") {
                const startId = tryOnId || items[0]?.id || null;
                setSplitFocusedId(startId);
                if (startId) setTryOnId(startId);
              }
              return next;
            });
          }}
          aria-label={
            desktopLayout === "grid"
              ? "Switch to orbital split view with Monomo on the right"
              : "Switch to full grid view"
          }
          title={
            desktopLayout === "grid"
              ? "Orbit split view"
              : "Full grid view"
          }
        >
          {desktopLayout === "grid" ? (
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <ellipse cx="6.25" cy="9.5" rx="4.25" ry="5.5" opacity="0.55" />
              <circle cx="6.25" cy="14.5" r="1.75" fill="currentColor" />
              <rect x="12.5" y="3" width="5" height="14" />
            </svg>
          ) : (
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="2.25" y="4.5" width="3.2" height="4.5" />
              <rect x="6.5" y="4.5" width="3.2" height="4.5" />
              <rect x="10.75" y="4.5" width="3.2" height="4.5" />
              <rect x="15" y="4.5" width="2.75" height="4.5" />
              <rect x="2.25" y="11" width="3.2" height="4.5" />
              <rect x="6.5" y="11" width="3.2" height="4.5" />
              <rect x="10.75" y="11" width="3.2" height="4.5" />
              <rect x="15" y="11" width="2.75" height="4.5" />
            </svg>
          )}
        </button>
      )}

      {/* Mobile vertical snap carousel (unmounted on desktop after hydration) */}
      {(!mounted || isMobile) && (
        <section className={styles.mobileCarouselWrap} aria-label="Shop items">
          <div ref={carouselRef} className={styles.mobileCarousel}>
            <div
              className={`${styles.mobileBookend} ${styles.mobileBookendTop}`}
              aria-hidden="true"
            >
              {mounted && isMobile && (
                <ShopCarouselMonomo
                  direction="down"
                  accentColor={activeItem?.blobColor}
                  paused={isCartOpen}
                  onReady={handleMonomoReady}
                />
              )}
            </div>

            {items.map((item, idx) => {
              const isFocused = focusedId === item.id;
              const holdAscii = getClimbingHold(
                holdIndices[idx] ?? idx % CLIMBING_HOLD_COUNT
              );

              return (
                <div
                  key={`mobile-${item.id}`}
                  ref={(el) => {
                    slideRefs.current[idx] = el;
                  }}
                  data-item-id={item.id}
                  className={styles.mobileSlide}
                >
                  <Link
                    href={`/shop/${item.slug}`}
                    className={styles.mobileCard}
                    aria-label={
                      isFocused
                        ? `${item.title} ${item.price}`
                        : `Focus ${item.title}`
                    }
                    data-focused={isFocused}
                    onClick={(e) => {
                      if (isFocused) return;
                      e.preventDefault();
                      const container = carouselRef.current;
                      const slideEl = slideRefs.current[idx];
                      if (container && slideEl) {
                        const targetTop =
                          slideEl.offsetTop +
                          slideEl.offsetHeight * 0.5 -
                          container.clientHeight * 0.5;
                        container.scrollTo({ top: targetTop, behavior: "smooth" });
                      }
                    }}
                  >
                    <ShopCardMedia
                      item={item}
                      holdAscii={holdAscii}
                      isHighlighted={isFocused}
                      pathId={`mobile-ring-path-${item.id}`}
                      eagerPrimary={idx === 0}
                      eagerHover={idx === 0}
                    />
                  </Link>
                </div>
              );
            })}

            <div
              className={`${styles.mobileBookend} ${styles.mobileBookendBottom}`}
              aria-hidden="true"
            >
              {mounted && isMobile && (
                <ShopCarouselMonomo
                  direction="up"
                  accentColor={activeItem?.blobColor}
                  paused={isCartOpen}
                />
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
