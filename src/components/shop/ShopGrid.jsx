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

const SPLIT_BACKDROP_HOLD_COUNT = 40; // 8 x 5 full-viewport MoonBoard grid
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
  eagerPrimary = false,
  eagerHover = false,
}) {
  return (
    <div className={styles.mediaBox}>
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

  const [holdIndices, setHoldIndices] = useState(() =>
    Array.from(
      { length: SPLIT_BACKDROP_HOLD_COUNT },
      (_, idx) => idx % CLIMBING_HOLD_COUNT
    )
  );
  const [desktopFocusedId, setDesktopFocusedId] = useState(
    () => items[0]?.id || null
  );
  const [mobileFocusedId, setMobileFocusedId] = useState(
    () => items[0]?.id || null
  );
  const [monomoReady, setMonomoReady] = useState(false);

  const { isOpen: isCartOpen } = useCart();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const mobileFocusedIdRef = useRef(items[0]?.id || null);
  const carouselRef = useRef(null);
  const slideRefs = useRef([]);
  const splitLayoutRef = useRef(null);

  const handleDesktopFocusChange = useCallback((nextId) => {
    setDesktopFocusedId(nextId);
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
      setHoldIndices(pickRandomHolds(SPLIT_BACKDROP_HOLD_COUNT));
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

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

      if (closestId && closestId !== mobileFocusedIdRef.current) {
        mobileFocusedIdRef.current = closestId;
        setMobileFocusedId(closestId);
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

  const splitHoldAsciiByIdx = useMemo(
    () =>
      items.map((_, idx) =>
        getClimbingHold(
          holdIndices[idx % holdIndices.length] ?? idx % CLIMBING_HOLD_COUNT
        )
      ),
    [items, holdIndices]
  );

  const isDesktop = !isMobile;
  const desktopFocusedItem = desktopFocusedId
    ? items.find((item) => item.id === desktopFocusedId) || items[0] || null
    : items[0] || null;

  const activeEffectId = isMobile ? mobileFocusedId : desktopFocusedId;
  const activeItem =
    items.find((item) => item.id === activeEffectId) || items[0] || null;

  return (
    <div className={`${styles.page} ${isDesktop ? styles.pageSplit : ""}`}>
      {/* Full-viewport softened color wash + expanding ASCII aura */}
      {activeItem && (
        <div
          className={styles.viewportOverlay}
          data-visible={activeEffectId !== null}
          style={{
            "--hover-color": activeItem.hoverColor,
            "--aura-x": isMobile ? "50vw" : "29vw",
            "--aura-y": isMobile ? "50vh" : "56vh",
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

      {/* Full-viewport evenly-spaced MoonBoard ASCII hold grid behind the desktop view */}
      {isDesktop && (
        <div
          className={styles.splitHoldBackdrop}
          style={
            desktopFocusedItem
              ? { color: desktopFocusedItem.blobColor }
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

      <SiteHeader fixed={isDesktop} showCart />

      {/* Desktop View: 3D orbital ring of shirts on left, cursor-tracking draggable Monomo on right */}
      {isDesktop && (
        <main ref={splitLayoutRef} className={styles.splitLayout}>
          <ShopSplitOrbit
            items={items}
            holdAsciiByIdx={splitHoldAsciiByIdx}
            focusedId={desktopFocusedId}
            onFocusChange={handleDesktopFocusChange}
            wheelContainerRef={splitLayoutRef}
          />

          <div className={styles.splitMonomoPane}>
            <div className={styles.splitMonomoStage}>
              {mounted && isDesktop && (
                <ShopDesktopMonomo
                  tryOnItem={desktopFocusedItem}
                  accentColor={desktopFocusedItem?.blobColor || "#9cc8ff"}
                  isCartOpen={isCartOpen}
                  onReady={handleMonomoReady}
                />
              )}
            </div>
          </div>
        </main>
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
              const isFocused = mobileFocusedId === item.id;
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
