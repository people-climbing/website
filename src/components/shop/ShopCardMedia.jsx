"use client";

import { memo } from "react";
import Image from "next/image";
import styles from "@/app/shop/page.module.css";

const ShopCardMedia = memo(function ShopCardMedia({
  item,
  holdAscii,
  isHighlighted,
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
    </div>
  );
});

export default ShopCardMedia;
