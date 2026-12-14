"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { SHOP_PALETTES } from "@/config/shop";
import AsciiAura from "@/components/AsciiAura";
import SiteHeader from "@/components/SiteHeader";
import StarryBackground from "@/components/StarryBackground";
import { CLIMBING_HOLDS } from "@/app/shop/climberAscii";
import styles from "@/app/shop/page.module.css";

const GRID_COLS = 4;
const ITEMS_PER_ROW = 2;
const MIN_ROWS = 2;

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
  const holdCount = CLIMBING_HOLDS.length;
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
            d="M 120, 120 m -88, 0 a 88,88 0 1,1 176,0 a 88,88 0 1,1 -176,0"
          />
        </defs>
        <circle cx="120" cy="120" r="112" className={styles.outerRing} />
        <circle cx="120" cy="120" r="80" className={styles.innerRing} />
        <text className={styles.ringText}>
          <textPath href={`#${pathId}`} startOffset="25%" textAnchor="middle">
            {ringText}
          </textPath>
        </text>
      </svg>
    </div>
  );
}

export default function ShopGrid({ catalogItems = [] }) {
  const items = useMemo(
    () =>
      catalogItems.map((item, idx) => {
        const primaryImg = item.images[0];
        const hoverImg = item.images[1] || primaryImg;
        const palette = SHOP_PALETTES[idx % SHOP_PALETTES.length];

        return {
          id: item.slug,
          slug: item.slug,
          title: item.title,
          price: item.price,
          seed: idx * 1.37,
          hoverColor: palette.wash,
          blobColor: palette.ascii,
          ringText: item.title.toUpperCase(),
          primaryImg,
          hoverImg,
        };
      }),
    [catalogItems]
  );

  const rowCount = Math.max(MIN_ROWS, Math.ceil(items.length / ITEMS_PER_ROW));
  const slotCount = rowCount * GRID_COLS;

  const [holdIndices, setHoldIndices] = useState(() =>
    Array.from({ length: slotCount }, (_, idx) => idx % CLIMBING_HOLDS.length)
  );
  const [hoveredId, setHoveredId] = useState(null);
  const [lastHoveredId, setLastHoveredId] = useState(() => items[0]?.id || null);
  const [auraOrigin, setAuraOrigin] = useState({ x: "50vw", y: "50vh" });
  const [isMobile, setIsMobile] = useState(false);
  const [focusedId, setFocusedId] = useState(() => items[0]?.id || null);
  const carouselRef = useRef(null);
  const slideRefs = useRef([]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setHoldIndices(pickRandomHolds(slotCount));
    });
    return () => cancelAnimationFrame(rafId);
  }, [slotCount]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const rafId = requestAnimationFrame(() => {
      setIsMobile(mq.matches);
    });
    const handleChange = (e) => {
      setIsMobile(e.matches);
      if (!e.matches) {
        setHoveredId(null);
      }
    };
    mq.addEventListener("change", handleChange);
    return () => {
      cancelAnimationFrame(rafId);
      mq.removeEventListener("change", handleChange);
    };
  }, []);

  useEffect(() => {
    const container = carouselRef.current;
    if (!isMobile || !container) return;

    let rafId = null;
    const updateFocusedFromCenter = () => {
      rafId = null;
      const containerRect = container.getBoundingClientRect();
      const centerY = containerRect.top + containerRect.height / 2;

      let closestId = null;
      let closestDist = Infinity;

      for (const el of slideRefs.current) {
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const elCenterY = rect.top + rect.height / 2;
        const dist = Math.abs(elCenterY - centerY);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = el.getAttribute("data-item-id");
        }
      }

      if (closestId) {
        setFocusedId(closestId);
      }
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateFocusedFromCenter);
      }
    };

    handleScroll();
    container.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      container.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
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

  const activeEffectId = isMobile ? focusedId : hoveredId;
  const displayEffectId = isMobile ? focusedId : lastHoveredId;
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
  };

  const handleLeave = (id) => {
    if (isMobile) return;
    setHoveredId((prev) => (prev === id ? null : prev));
  };

  return (
    <div className={styles.page}>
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

      {/* Full-viewport softened color wash + expanding ASCII aura */}
      {activeItem && (
        <div
          className={styles.viewportOverlay}
          data-visible={activeEffectId !== null}
          style={{
            "--hover-color": activeItem.hoverColor,
            "--aura-x": isMobile ? "50vw" : auraOrigin.x,
            "--aura-y": isMobile ? "50vh" : auraOrigin.y,
          }}
          aria-hidden="true"
        >
          <div className={styles.viewportColorWash} />
          <div key={displayEffectId} className={styles.viewportAuraAnchor}>
            <AsciiAura
              active={activeEffectId !== null}
              cols={64}
              rows={40}
              seed={activeItem.seed}
              color={activeItem.blobColor}
              className={styles.viewportAura}
            />
          </div>
        </div>
      )}

      <SiteHeader showCart />

      {/* Desktop / Tablet 4-column alternating hold grid */}
      <main className={styles.grid}>
        {gridSlots.map((item, slotIdx) => {
          const holdAscii =
            CLIMBING_HOLDS[
              holdIndices[slotIdx] ?? slotIdx % CLIMBING_HOLDS.length
            ];

          if (!item) {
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
              <div className={styles.mediaBox} data-media-box="true">
                <pre
                  className={styles.itemHold}
                  style={isHovered ? { color: item.blobColor } : undefined}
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
                    className={styles.primaryImg}
                  />
                  <Image
                    src={item.hoverImg.shopSrc || item.hoverImg.src}
                    alt={item.hoverImg.alt || `${item.title} back view`}
                    width={item.hoverImg.width || 768}
                    height={item.hoverImg.height || 768}
                    className={styles.hoverImg}
                  />
                </div>

                <ItemRing
                  pathId={`ring-path-${item.id}`}
                  ringText={item.ringText}
                />
              </div>
            </Link>
          );
        })}
      </main>

      {/* Mobile vertical snap carousel (one item in focus at a time) */}
      <section className={styles.mobileCarouselWrap} aria-label="Shop items">
        <div ref={carouselRef} className={styles.mobileCarousel}>
          {items.map((item, idx) => {
            const isFocused = focusedId === item.id;
            const holdAscii =
              CLIMBING_HOLDS[holdIndices[idx] ?? idx % CLIMBING_HOLDS.length];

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
                      const containerRect = container.getBoundingClientRect();
                      const elRect = slideEl.getBoundingClientRect();
                      const targetTop =
                        container.scrollTop +
                        (elRect.top + elRect.height / 2) -
                        (containerRect.top + containerRect.height / 2);
                      container.scrollTo({ top: targetTop, behavior: "smooth" });
                    }
                  }}
                >
                  <div className={styles.mediaBox}>
                    <pre
                      className={styles.itemHold}
                      style={isFocused ? { color: item.blobColor } : undefined}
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
                        className={styles.primaryImg}
                      />
                      <Image
                        src={item.hoverImg.shopSrc || item.hoverImg.src}
                        alt={item.hoverImg.alt || `${item.title} back view`}
                        width={item.hoverImg.width || 768}
                        height={item.hoverImg.height || 768}
                        className={styles.hoverImg}
                      />
                    </div>

                    <ItemRing
                      pathId={`mobile-ring-path-${item.id}`}
                      ringText={item.ringText}
                    />
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
