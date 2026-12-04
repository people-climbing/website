"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { shopItems } from "@/config/shop";
import AsciiAura from "@/components/AsciiAura";
import StarryBackground from "@/components/StarryBackground";
import { CLIMBING_HOLDS } from "./climberAscii";
import styles from "./page.module.css";

const HOVER_COLORS = [
  { wash: "rgba(215, 90, 80, 0.22)", ascii: "#d9928b" },
  { wash: "rgba(85, 175, 200, 0.22)", ascii: "#8ec5d6" },
  { wash: "rgba(105, 185, 115, 0.20)", ascii: "#97cf9d" },
  { wash: "rgba(195, 100, 165, 0.22)", ascii: "#cfa0c1" },
  { wash: "rgba(205, 180, 90, 0.20)", ascii: "#d4c385" },
  { wash: "rgba(110, 125, 210, 0.22)", ascii: "#9da8de" },
  { wash: "rgba(210, 125, 80, 0.22)", ascii: "#d6a082" },
  { wash: "rgba(90, 185, 165, 0.20)", ascii: "#8ecdc0" },
];

function pickRandomHolds(count) {
  const pool = CLIMBING_HOLDS.map((_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: count }, (_, i) => pool[i % pool.length]);
}

export default function ShopPage() {
  const items = useMemo(
    () =>
      shopItems.map((item, idx) => {
        const primaryImg = item.images[0];
        const hoverImg = item.images[1] || primaryImg;
        const palette = HOVER_COLORS[idx % HOVER_COLORS.length];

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
    []
  );

  const [holdIndices, setHoldIndices] = useState(() =>
    CLIMBING_HOLDS.map((_, idx) => idx)
  );
  const [hoveredId, setHoveredId] = useState(null);
  const [lastHoveredId, setLastHoveredId] = useState(() => items[0]?.id || null);
  const [auraOrigin, setAuraOrigin] = useState({ x: "50vw", y: "50vh" });

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setHoldIndices(pickRandomHolds(CLIMBING_HOLDS.length));
    });
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Place up to 3 shirts on the 3x3 diagonal (top-left: 0, center: 4, bottom-right: 8)
  const gridSlots = useMemo(() => {
    const total = CLIMBING_HOLDS.length;
    const slots = new Array(total).fill(null);
    const diagonalSlots = items.length === 2 ? [0, 8] : [0, 4, 8];

    items.forEach((item, idx) => {
      if (idx < diagonalSlots.length) {
        slots[diagonalSlots[idx]] = item;
      } else {
        const nextOpen = slots.findIndex((s) => s === null);
        if (nextOpen !== -1) slots[nextOpen] = item;
      }
    });
    return slots;
  }, [items]);

  const activeItem =
    items.find((item) => item.id === (hoveredId || lastHoveredId)) || items[0];

  const handleEnter = (id, event) => {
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

      {/* Full-viewport softened color wash + expanding ASCII-filtered animated climber */}
      {activeItem && (
        <div
          className={styles.viewportOverlay}
          data-visible={hoveredId !== null}
          style={{
            "--hover-color": activeItem.hoverColor,
            "--aura-x": auraOrigin.x,
            "--aura-y": auraOrigin.y,
          }}
          aria-hidden="true"
        >
          <div className={styles.viewportColorWash} />
          <div key={lastHoveredId} className={styles.viewportAuraAnchor}>
            <AsciiAura
              active={hoveredId !== null}
              cols={64}
              rows={40}
              seed={activeItem.seed}
              color={activeItem.blobColor}
              className={styles.viewportAura}
            />
          </div>
        </div>
      )}

      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          PPL
        </Link>
        <nav className={styles.nav} aria-label="Primary">
          {/* <Link href="/about">ABOUT</Link> */}
          <Link href="/videos">VIDEOS</Link>
          {/* <Link href="/blog">BLOG</Link> */}
        </nav>
      </header>

      <main className={styles.grid}>
        {gridSlots.map((item, slotIdx) => {
          const holdAscii = CLIMBING_HOLDS[holdIndices[slotIdx] ?? slotIdx];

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
          const pathId = `ring-path-${item.id}`;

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
                  <img
                    src={item.primaryImg.src}
                    alt={item.primaryImg.alt || item.title}
                    className={styles.primaryImg}
                  />
                  <img
                    src={item.hoverImg.src}
                    alt={item.hoverImg.alt || `${item.title} back view`}
                    className={styles.hoverImg}
                  />
                </div>

                {/* Rotating circular item-name ring centered over the hovered image */}
                <div className={styles.cardRingOverlay} aria-hidden="true">
                  <svg className={styles.cardRingSvg} viewBox="0 0 240 240">
                    <defs>
                      <path
                        id={pathId}
                        d="M 120, 120 m -88, 0 a 88,88 0 1,1 176,0 a 88,88 0 1,1 -176,0"
                      />
                    </defs>
                    <circle
                      cx="120"
                      cy="120"
                      r="112"
                      className={styles.outerRing}
                    />
                    <circle
                      cx="120"
                      cy="120"
                      r="80"
                      className={styles.innerRing}
                    />
                    <text className={styles.ringText}>
                      <textPath
                        href={`#${pathId}`}
                        startOffset="25%"
                        textAnchor="middle"
                      >
                        {item.ringText}
                      </textPath>
                    </text>
                  </svg>
                </div>
              </div>
            </Link>
          );
        })}
      </main>

      <footer className={styles.footer}>
        <Link href="/">&lt;- HOME</Link>
      </footer>
    </div>
  );
}
