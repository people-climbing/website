"use client";

import { memo } from "react";
import Image from "next/image";
import styles from "@/app/shop/page.module.css";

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
  imageClassName = "",
  primaryLoading,
  hoverLoading,
}) {
  const primaryClass = imageClassName
    ? `${styles.primaryImg} ${imageClassName}`
    : styles.primaryImg;
  const hoverClass = imageClassName
    ? `${styles.hoverImg} ${imageClassName}`
    : styles.hoverImg;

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
          loading={primaryLoading}
          className={primaryClass}
        />
        <Image
          src={item.hoverImg.shopSrc || item.hoverImg.src}
          alt={item.hoverImg.alt || `${item.title} back view`}
          width={item.hoverImg.width || 768}
          height={item.hoverImg.height || 768}
          loading={hoverLoading}
          className={hoverClass}
        />
      </div>

      <ItemRing pathId={pathId} ringText={item.ringText} />
    </div>
  );
});

export default ShopCardMedia;
