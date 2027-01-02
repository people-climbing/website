"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { getShopItemPalette } from "@/config/shop";
import AsciiAura from "@/components/effects/AsciiAura";
import { usePageLoadingLock } from "@/components/layout/PageTransition";
import { useCartOpen } from "@/components/shop/CartProvider";
import ShopCardMedia from "@/components/shop/ShopCardMedia";
import ShopCarouselMonomo from "@/components/shop/ShopCarouselMonomo";
import ShopDesktopMonomo from "@/components/shop/ShopDesktopMonomo";
import ShopSplitOrbit from "@/components/shop/ShopSplitOrbit";
import SiteHeader from "@/components/layout/SiteHeader";
import spotStyles from "@/components/layout/SpotLabel.module.css";
import { useIsMounted, useMediaQuery } from "@/hooks/useBrowserState";
import useSelectSfx from "@/hooks/useSelectSfx";
import { CLIMBING_HOLD_COUNT, getClimbingHold } from "@/app/shop/climberAscii";
import styles from "@/app/shop/page.module.css";

const SPLIT_BACKDROP_HOLD_COUNT = 40; // 8 x 5 full-viewport MoonBoard grid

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

const SplitHoldCells = memo(function SplitHoldCells({ holdIndices }) {
  return Array.from({ length: SPLIT_BACKDROP_HOLD_COUNT }, (_, idx) => (
    <div key={`backdrop-hold-${idx}`} className={styles.splitHoldCell}>
      <pre className={styles.splitHoldArt}>
        {getClimbingHold(
          holdIndices[idx % holdIndices.length] ?? idx % CLIMBING_HOLD_COUNT
        )}
      </pre>
    </div>
  ));
});

const SplitHoldBackdrop = memo(function SplitHoldBackdrop({
  holdIndices,
  color,
}) {
  return (
    <div
      className={styles.splitHoldBackdrop}
      style={color ? { color } : undefined}
      aria-hidden="true"
    >
      <SplitHoldCells holdIndices={holdIndices} />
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

  const isCartOpen = useCartOpen();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const mounted = useIsMounted();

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

  usePageLoadingLock(!monomoReady, "shop-monomo", 10000);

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
  const mobileFocusedItem = mobileFocusedId
    ? items.find((item) => item.id === mobileFocusedId) || items[0] || null
    : items[0] || null;

  const activeEffectId = isMobile ? mobileFocusedId : desktopFocusedId;
  const activeItem =
    items.find((item) => item.id === activeEffectId) || items[0] || null;

  useSelectSfx(activeEffectId, isCartOpen || !monomoReady);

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
        <SplitHoldBackdrop
          holdIndices={holdIndices}
          color={desktopFocusedItem?.blobColor}
        />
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
                      primaryLoading={
                        mounted && isMobile && idx === 0 ? "eager" : "lazy"
                      }
                      hoverLoading={
                        mounted && isMobile && idx === 0 ? "eager" : "lazy"
                      }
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

          {mobileFocusedItem && (
            <div className={styles.mobileSpotAnchor} aria-live="polite">
              <span
                key={mobileFocusedItem.id}
                className={`${spotStyles.spotLabel} ${spotStyles.spotLabelWrap} ${spotStyles.spotLabelPassive} ${styles.shopSpotLabel}`}
                style={{ "--spot-accent": mobileFocusedItem.accentColor }}
              >
                {mobileFocusedItem.title}
              </span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
